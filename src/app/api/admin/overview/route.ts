import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoPlanSlug,
  type AssinaturaAcervoWithPlan,
  getAnnualPriceCents,
  getBillingCycleFromNotes,
  isAcervoSubscriptionEntitled,
  isValidPlanSlug,
} from '@/lib/acervo';
import { getMuseScoreQueueStats } from '@/lib/mscore-queue';
import { getAppSettings } from '@/lib/settings';
import {
  PaymentRow,
  ProfileRow,
  SingleUnlockRow,
  SubscriptionRow,
  UsageLogRow,
  isSupabaseConfigured,
  supabaseAdminFetch,
} from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PIX_EXPIRE_MS = 35 * 60 * 1000;
const CARD_EXPIRE_MS = 24 * 60 * 60 * 1000;
const RENEWAL_EVENT_MIN_AGE_MS = 15 * 24 * 60 * 60 * 1000;

interface AcervoPaymentEventRow {
  id: string;
  assinatura_id: string | null;
  event_type: string;
  provider: string;
  status: string;
  processed_at: string;
  mp_resource_id: string | null;
  mp_fee_brl?: number | null;
  net_amount_brl?: number | null;
}

interface UnifiedTransaction {
  id: string;
  user_id: string;
  user_email: string;
  mp_payment_id?: string | null;
  source: 'acervo' | 'transposer';
  kind: string;
  kind_label: string;
  payment_method: 'pix' | 'card';
  amount_brl: number;
  fee_brl: number;
  net_amount_brl: number;
  fee_source: 'mp_api' | 'estimated';
  status: string;
  paid_at: string | null;
  created_at: string;
}

function toSpDateKey(input: string | number | Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(input));
  } catch {
    return new Date(input).toISOString().slice(0, 10);
  }
}

function formatDayLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

function resolvePlanSlug(sub: AssinaturaAcervoWithPlan): AcervoPlanSlug {
  if (isValidPlanSlug(sub.plan?.slug)) return sub.plan.slug;
  if (sub.selected_pack === 'master') return 'master';
  if (sub.selected_tuning === 'completo') return 'completo';
  return 'essencial';
}

function resolveTransposerKindLabel(kind: string): string {
  if (kind === 'single_24h') return 'Transposer Avulso 24h (Pix)';
  if (kind === 'monthly_pix') return 'Transposer Mensal (Pix)';
  if (kind === 'monthly_card') return 'Transposer Mensal (Cartão)';
  return `Transposer (${kind})`;
}

export async function GET(req: NextRequest) {
  const user = await getServerSessionUser();
  if (!user || !isAdminEmail(user.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const daysParam = (req.nextUrl.searchParams.get('days') || '30').trim();
  const period =
    daysParam === '7' || daysParam === '30' || daysParam === '90' || daysParam === 'all'
      ? daysParam
      : '30';

  const queue = await getMuseScoreQueueStats();

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      period,
      expiredConstraintPending: false,
      metrics: {
        revenueToday: 0,
        revenueMonth: 0,
        revenueTotal: 0,
        netRevenueToday: 0,
        netRevenueMonth: 0,
        netRevenueTotal: 0,
        feesToday: 0,
        feesMonth: 0,
        feesTotal: 0,
        transposerRevenueToday: 0,
        transposerRevenueMonth: 0,
        transposerRevenueTotal: 0,
        transposerNetRevenueMonth: 0,
        transposerNetRevenueTotal: 0,
        acervoRevenueToday: 0,
        acervoRevenueMonth: 0,
        acervoRevenueTotal: 0,
        acervoNetRevenueMonth: 0,
        acervoNetRevenueTotal: 0,
        acervoPaidCount: 0,
        singleRevenue: 0,
        monthlyRevenue: 0,
        transposerMonthlyRevenue: 0,
        singleCount: 0,
        monthlyCount: 0,
        transposerMonthlyCount: 0,
        totalAccounts: 0,
        activeSubscribers: 0,
        activeTransposerSubscribers: 0,
        activeAcervoSubscribers: 0,
        activeSingleUnlocks24h: 0,
        pdfsToday: 0,
        pdfsMonth: 0,
        previewsToday: 0,
        uniquePreviewScoresToday: 0,
        fullRendersToday: 0,
      },
      paymentFees: { pix_fee_percent: 0.99, card_fee_percent: 4.98 },
      feeColumnsPending: false,
      txCounts: {
        approved: 0,
        pending: 0,
        expired: 0,
        rejected: 0,
        pixApproved: 0,
        cardApproved: 0,
      },
      dailySeries: [],
      recentTransactions: [],
      allPeriodTransactions: [],
      recentUsage: [],
      allPeriodUsage: [],
      queue,
    });
  }

  const now = new Date();
  const nowMs = now.getTime();
  const todayKey = toSpDateKey(nowMs);
  const monthPrefix = todayKey.slice(0, 7);
  const periodDaysNum =
    period === '7' ? 7 : period === '30' ? 30 : period === '90' ? 90 : null;
  const periodCutoffMs = periodDaysNum ? nowMs - periodDaysNum * 24 * 60 * 60 * 1000 : 0;

  try {
    let feeColumnsPending = false;
    let [
      paymentsRes,
      profilesRes,
      subsRes,
      unlocksRes,
      usageRes,
      acervoSubsRes,
      acervoEventsRes,
      appSettings,
    ] = await Promise.all([
      supabaseAdminFetch(
        '/rest/v1/payments?select=id,user_id,mp_payment_id,kind,amount_brl,mp_fee_brl,net_amount_brl,status,paid_at,created_at&order=created_at.desc&limit=2000'
      ),
      supabaseAdminFetch(
        '/rest/v1/profiles?select=id,email,full_name,created_at,deleted_at&limit=2000'
      ),
      supabaseAdminFetch(
        '/rest/v1/subscriptions?select=id,user_id,plan_type,status,current_period_end&status=eq.active'
      ),
      supabaseAdminFetch(
        '/rest/v1/single_unlocks?select=id,user_id,file_name,amount_brl,status,expires_at,created_at&status=eq.approved'
      ),
      supabaseAdminFetch(
        '/rest/v1/usage_logs?select=id,user_id,action,file_hash,is_dev_mode,created_at&is_dev_mode=eq.false&order=created_at.desc&limit=2000'
      ),
      supabaseAdminFetch(
        '/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&order=created_at.desc&limit=1000'
      ),
      supabaseAdminFetch(
        '/rest/v1/eventos_pagamento_acervo?select=id,assinatura_id,event_type,provider,status,processed_at,mp_resource_id,mp_fee_brl,net_amount_brl&provider=eq.mercadopago&status=eq.processed&order=processed_at.desc&limit=1000'
      ),
      getAppSettings(),
    ]);

    if (!paymentsRes.ok) {
      feeColumnsPending = true;
      paymentsRes = await supabaseAdminFetch(
        '/rest/v1/payments?select=id,user_id,mp_payment_id,kind,amount_brl,status,paid_at,created_at&order=created_at.desc&limit=2000'
      );
    }
    if (!acervoEventsRes.ok) {
      feeColumnsPending = true;
      acervoEventsRes = await supabaseAdminFetch(
        '/rest/v1/eventos_pagamento_acervo?select=id,assinatura_id,event_type,provider,status,processed_at,mp_resource_id&provider=eq.mercadopago&status=eq.processed&order=processed_at.desc&limit=1000'
      );
    }

    const paymentFees = appSettings.payment_fees || {
      pix_fee_percent: 0.99,
      card_fee_percent: 4.98,
    };

    const computeFeeBreakdown = (
      grossBrl: number,
      paymentMethod: 'pix' | 'card',
      storedFee?: number | null,
      storedNet?: number | null
    ): { fee_brl: number; net_amount_brl: number; fee_source: 'mp_api' | 'estimated' } => {
      const safeGross = Number.isFinite(grossBrl) ? grossBrl : 0;
      const numNet = storedNet === null || storedNet === undefined ? NaN : Number(storedNet);
      if (Number.isFinite(numNet) && numNet >= 0) {
        const numFee =
          storedFee === null || storedFee === undefined ? NaN : Number(storedFee);
        const feeBrl =
          Number.isFinite(numFee) && numFee >= 0
            ? Number(numFee.toFixed(2))
            : Number(Math.max(0, safeGross - numNet).toFixed(2));
        return {
          fee_brl: feeBrl,
          net_amount_brl: Number(numNet.toFixed(2)),
          fee_source: 'mp_api',
        };
      }
      const rate =
        paymentMethod === 'card'
          ? paymentFees.card_fee_percent
          : paymentFees.pix_fee_percent;
      const feeBrl = Number(((safeGross * rate) / 100).toFixed(2));
      const netBrl = Number(Math.max(0, safeGross - feeBrl).toFixed(2));
      return {
        fee_brl: feeBrl,
        net_amount_brl: netBrl,
        fee_source: 'estimated',
      };
    };

    const payments = paymentsRes.ok ? ((await paymentsRes.json()) as PaymentRow[]) : [];
    const profiles = profilesRes.ok ? ((await profilesRes.json()) as ProfileRow[]) : [];
    const subs = subsRes.ok ? ((await subsRes.json()) as SubscriptionRow[]) : [];
    const unlocks = unlocksRes.ok ? ((await unlocksRes.json()) as SingleUnlockRow[]) : [];
    const usage = usageRes.ok ? ((await usageRes.json()) as UsageLogRow[]) : [];
    const acervoSubs = acervoSubsRes.ok
      ? ((await acervoSubsRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const acervoEvents = acervoEventsRes.ok
      ? ((await acervoEventsRes.json()) as AcervoPaymentEventRow[])
      : [];

    const emailById = new Map<string, string>();
    for (const p of profiles) {
      if (p.id && p.email) emailById.set(p.id, p.email);
    }

    // Identificar e expirar automaticamente transações pending vencidas (Pix 35 min / Cartão 24h)
    const stalePendingIds: string[] = [];
    const transposerTransactions: UnifiedTransaction[] = payments.map((pay) => {
      let effectiveStatus = pay.status;
      if (pay.status === 'pending') {
        const ageMs = nowMs - new Date(pay.created_at).getTime();
        const limitMs = pay.kind === 'monthly_card' ? CARD_EXPIRE_MS : PIX_EXPIRE_MS;
        if (ageMs > limitMs) {
          effectiveStatus = 'expired';
          stalePendingIds.push(pay.id);
        }
      }
      const payMethod: 'pix' | 'card' = pay.kind === 'monthly_card' ? 'card' : 'pix';
      const amountBrl = Number(pay.amount_brl || 0);
      const breakdown = computeFeeBreakdown(
        amountBrl,
        payMethod,
        pay.mp_fee_brl,
        pay.net_amount_brl
      );
      return {
        id: pay.id,
        user_id: pay.user_id,
        user_email: emailById.get(pay.user_id) || pay.user_id,
        mp_payment_id: pay.mp_payment_id,
        source: 'transposer',
        kind: pay.kind,
        kind_label: resolveTransposerKindLabel(pay.kind),
        payment_method: payMethod,
        amount_brl: amountBrl,
        fee_brl: breakdown.fee_brl,
        net_amount_brl: breakdown.net_amount_brl,
        fee_source: breakdown.fee_source,
        status: effectiveStatus,
        paid_at: pay.paid_at,
        created_at: pay.created_at,
      };
    });

    let expiredConstraintPending = false;
    if (stalePendingIds.length > 0) {
      for (let i = 0; i < stalePendingIds.length; i += 80) {
        const chunk = stalePendingIds.slice(i, i + 80);
        try {
          const patchRes = await supabaseAdminFetch(
            `/rest/v1/payments?id=in.(${chunk.join(',')})&status=eq.pending`,
            {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ status: 'expired' }),
            }
          );
          if (!patchRes.ok) {
            expiredConstraintPending = true;
            break;
          }
        } catch {
          expiredConstraintPending = true;
          break;
        }
      }
    }

    // Construir transações reais do Acervo (exclui ativações manuais/testes sem MP ID
    // e nunca duplica os 2 webhooks iniciais disparados em paralelo pelo Mercado Pago)
    const eventsBySubId = new Map<string, AcervoPaymentEventRow[]>();
    for (const ev of acervoEvents) {
      if (!ev.assinatura_id) continue;
      const list = eventsBySubId.get(ev.assinatura_id) || [];
      list.push(ev);
      eventsBySubId.set(ev.assinatura_id, list);
    }

    const acervoTransactions: UnifiedTransaction[] = [];
    for (const sub of acervoSubs) {
      const hasMpOrigin = Boolean(sub.mp_preapproval_id || sub.mp_last_order_id);
      if (!hasMpOrigin) continue;

      const planSlug = resolvePlanSlug(sub);
      const planName =
        sub.plan?.name ||
        (planSlug === 'master'
          ? 'Master'
          : planSlug === 'completo'
          ? 'Completo'
          : 'Essencial');
      const billingCycle = getBillingCycleFromNotes(sub.notes);
      const isAnnual = billingCycle === 'annual';
      const isPix = sub.payment_method === 'pix_30d';
      const amountBrl = Number(
        (
          (isAnnual
            ? getAnnualPriceCents(planSlug, appSettings.acervo_config)
            : sub.plan?.price_cents || 0) / 100
        ).toFixed(2)
      );
      const kindLabel = `Acervo ${planName} (${
        isPix ? (isAnnual ? 'Pix Anual' : 'Pix 30d') : isAnnual ? 'Cartão Anual' : 'Cartão'
      })`;
      const userEmail = emailById.get(sub.user_id) || sub.google_drive_email || sub.user_id;
      const mpId = isPix ? sub.mp_last_order_id : sub.mp_preapproval_id;

      if (sub.status === 'pending_payment') {
        const ageMs = nowMs - new Date(sub.created_at).getTime();
        const limitMs = isPix ? PIX_EXPIRE_MS : CARD_EXPIRE_MS;
        const payMethod: 'pix' | 'card' = isPix ? 'pix' : 'card';
        const breakdown = computeFeeBreakdown(amountBrl, payMethod);
        acervoTransactions.push({
          id: `acervo:${sub.id}`,
          user_id: sub.user_id,
          user_email: userEmail,
          mp_payment_id: mpId,
          source: 'acervo',
          kind: isPix ? 'acervo_pix' : 'acervo_card',
          kind_label: kindLabel,
          payment_method: payMethod,
          amount_brl: amountBrl,
          fee_brl: breakdown.fee_brl,
          net_amount_brl: breakdown.net_amount_brl,
          fee_source: breakdown.fee_source,
          status: ageMs > limitMs ? 'expired' : 'pending',
          paid_at: null,
          created_at: sub.created_at,
        });
        continue;
      }

      if (sub.current_period_start) {
        const payMethod: 'pix' | 'card' = isPix ? 'pix' : 'card';
        const subWithFees = sub as AssinaturaAcervoWithPlan & {
          mp_fee_brl?: number | null;
          net_amount_brl?: number | null;
        };
        const initialBreakdown = computeFeeBreakdown(
          amountBrl,
          payMethod,
          subWithFees.mp_fee_brl,
          subWithFees.net_amount_brl
        );
        acervoTransactions.push({
          id: `acervo:${sub.id}:initial`,
          user_id: sub.user_id,
          user_email: userEmail,
          mp_payment_id: mpId,
          source: 'acervo',
          kind: isPix ? 'acervo_pix' : 'acervo_card',
          kind_label: kindLabel,
          payment_method: payMethod,
          amount_brl: amountBrl,
          fee_brl: initialBreakdown.fee_brl,
          net_amount_brl: initialBreakdown.net_amount_brl,
          fee_source: initialBreakdown.fee_source,
          status: 'approved',
          paid_at: sub.current_period_start,
          created_at: sub.created_at,
        });

        // Renovações futuras de cartão recorrente (>15 dias após criação, deduplicadas por mês)
        const subCreatedMs = new Date(sub.created_at).getTime();
        const subEvents = eventsBySubId.get(sub.id) || [];
        const seenRenewalMonths = new Set<string>();

        for (const ev of subEvents) {
          if (ev.event_type !== 'subscription_authorized_payment.paid') continue;
          const evMs = new Date(ev.processed_at).getTime();
          if (!Number.isFinite(evMs) || evMs - subCreatedMs <= RENEWAL_EVENT_MIN_AGE_MS) {
            continue;
          }
          const monthKey = toSpDateKey(evMs).slice(0, 7);
          if (seenRenewalMonths.has(monthKey)) continue;
          seenRenewalMonths.add(monthKey);

          const renewalBreakdown = computeFeeBreakdown(
            amountBrl,
            'card',
            ev.mp_fee_brl,
            ev.net_amount_brl
          );
          acervoTransactions.push({
            id: `acervo:${sub.id}:renewal:${monthKey}`,
            user_id: sub.user_id,
            user_email: userEmail,
            mp_payment_id: ev.mp_resource_id || mpId,
            source: 'acervo',
            kind: 'acervo_card_renewal',
            kind_label: `Renovação ${kindLabel}`,
            payment_method: 'card',
            amount_brl: amountBrl,
            fee_brl: renewalBreakdown.fee_brl,
            net_amount_brl: renewalBreakdown.net_amount_brl,
            fee_source: renewalBreakdown.fee_source,
            status: 'approved',
            paid_at: ev.processed_at,
            created_at: ev.processed_at,
          });
        }
      }
    }

    const allUnifiedTransactions = [...transposerTransactions, ...acervoTransactions].sort(
      (a, b) =>
        new Date(b.paid_at || b.created_at).getTime() -
        new Date(a.paid_at || a.created_at).getTime()
    );

    let transposerRevenueToday = 0;
    let transposerRevenueMonth = 0;
    let transposerRevenueTotal = 0;
    let transposerNetRevenueToday = 0;
    let transposerNetRevenueMonth = 0;
    let transposerNetRevenueTotal = 0;
    let transposerFeesToday = 0;
    let transposerFeesMonth = 0;
    let transposerFeesTotal = 0;
    let singleRevenue = 0;
    let transposerMonthlyRevenue = 0;
    let singleCount = 0;
    let transposerMonthlyCount = 0;

    let acervoRevenueToday = 0;
    let acervoRevenueMonth = 0;
    let acervoRevenueTotal = 0;
    let acervoNetRevenueToday = 0;
    let acervoNetRevenueMonth = 0;
    let acervoNetRevenueTotal = 0;
    let acervoFeesToday = 0;
    let acervoFeesMonth = 0;
    let acervoFeesTotal = 0;
    let acervoPaidCount = 0;

    for (const tx of allUnifiedTransactions) {
      if (tx.status !== 'approved') continue;
      const amount = Number(tx.amount_brl || 0);
      const fee = Number(tx.fee_brl || 0);
      const net = Number(tx.net_amount_brl || 0);
      const refDateKey = toSpDateKey(tx.paid_at || tx.created_at);

      if (tx.source === 'acervo') {
        acervoRevenueTotal += amount;
        acervoNetRevenueTotal += net;
        acervoFeesTotal += fee;
        acervoPaidCount += 1;
        if (refDateKey.startsWith(monthPrefix)) {
          acervoRevenueMonth += amount;
          acervoNetRevenueMonth += net;
          acervoFeesMonth += fee;
        }
        if (refDateKey === todayKey) {
          acervoRevenueToday += amount;
          acervoNetRevenueToday += net;
          acervoFeesToday += fee;
        }
      } else {
        transposerRevenueTotal += amount;
        transposerNetRevenueTotal += net;
        transposerFeesTotal += fee;
        if (refDateKey.startsWith(monthPrefix)) {
          transposerRevenueMonth += amount;
          transposerNetRevenueMonth += net;
          transposerFeesMonth += fee;
        }
        if (refDateKey === todayKey) {
          transposerRevenueToday += amount;
          transposerNetRevenueToday += net;
          transposerFeesToday += fee;
        }

        if (tx.kind === 'single_24h') {
          singleRevenue += amount;
          singleCount += 1;
        } else {
          transposerMonthlyRevenue += amount;
          transposerMonthlyCount += 1;
        }
      }
    }

    const round2 = (v: number) => Number(v.toFixed(2));
    const revenueToday = round2(transposerRevenueToday + acervoRevenueToday);
    const revenueMonth = round2(transposerRevenueMonth + acervoRevenueMonth);
    const revenueTotal = round2(transposerRevenueTotal + acervoRevenueTotal);
    const netRevenueToday = round2(transposerNetRevenueToday + acervoNetRevenueToday);
    const netRevenueMonth = round2(transposerNetRevenueMonth + acervoNetRevenueMonth);
    const netRevenueTotal = round2(transposerNetRevenueTotal + acervoNetRevenueTotal);
    const feesToday = round2(transposerFeesToday + acervoFeesToday);
    const feesMonth = round2(transposerFeesMonth + acervoFeesMonth);
    const feesTotal = round2(transposerFeesTotal + acervoFeesTotal);
    const monthlyRevenue = round2(transposerMonthlyRevenue + acervoRevenueTotal);
    const monthlyCount = transposerMonthlyCount + acervoPaidCount;

    const totalAccounts = profiles.filter((p) => !p.deleted_at).length;
    const activeTransposerSubsList = subs.filter(
      (s) =>
        s.status === 'active' &&
        s.current_period_end &&
        new Date(s.current_period_end).getTime() > nowMs
    );
    const activeAcervoSubsList = acervoSubs.filter((s) =>
      isAcervoSubscriptionEntitled(s, nowMs)
    );
    const uniqueActiveUserIds = new Set<string>([
      ...activeTransposerSubsList.map((s) => s.user_id),
      ...activeAcervoSubsList.map((s) => s.user_id),
    ]);
    const activeTransposerSubscribers = activeTransposerSubsList.length;
    const activeAcervoSubscribers = new Set(activeAcervoSubsList.map((s) => s.user_id)).size;
    const activeSubscribers = uniqueActiveUserIds.size;

    const activeSingleUnlocks24h = unlocks.filter(
      (u) => u.status === 'approved' && u.expires_at && new Date(u.expires_at).getTime() > nowMs
    ).length;

    let pdfsToday = 0;
    let pdfsMonth = 0;
    let previewsToday = 0;
    let fullRendersToday = 0;
    const uniquePreviewHashesToday = new Set<string>();

    for (const log of usage) {
      if (log.is_dev_mode) continue;
      const dateKey = toSpDateKey(log.created_at);
      if (log.action === 'export_pdf') {
        if (dateKey.startsWith(monthPrefix)) pdfsMonth += 1;
        if (dateKey === todayKey) pdfsToday += 1;
      } else if (log.action === 'render_preview' && dateKey === todayKey) {
        previewsToday += 1;
        if (log.file_hash) uniquePreviewHashesToday.add(log.file_hash);
      } else if (log.action === 'render_full' && dateKey === todayKey) {
        fullRendersToday += 1;
      }
    }

    // Filtrar transações e logs para o período selecionado
    const periodTransactions = allUnifiedTransactions.filter((tx) => {
      if (!periodCutoffMs) return true;
      return new Date(tx.paid_at || tx.created_at).getTime() >= periodCutoffMs;
    });

    const periodUsage = usage
      .filter((log) => {
        if (log.is_dev_mode) return false;
        if (!periodCutoffMs) return true;
        return new Date(log.created_at).getTime() >= periodCutoffMs;
      })
      .map((u) => ({
        ...u,
        user_email: u.user_id ? emailById.get(u.user_id) || u.user_id : 'Visitante (Anônimo)',
      }));

    const txCounts = {
      approved: 0,
      pending: 0,
      expired: 0,
      rejected: 0,
      pixApproved: 0,
      cardApproved: 0,
    };

    for (const tx of periodTransactions) {
      if (tx.status === 'approved') {
        txCounts.approved += 1;
        if (tx.payment_method === 'card') txCounts.cardApproved += 1;
        else txCounts.pixApproved += 1;
      } else if (tx.status === 'pending') {
        txCounts.pending += 1;
      } else if (tx.status === 'expired') {
        txCounts.expired += 1;
      } else {
        txCounts.rejected += 1;
      }
    }

    // Construir série diária para gráficos SVG (7d, 30d ou 90d; 'all' exibe últimos 30d)
    const chartWindowDays = period === '7' ? 7 : period === '90' ? 90 : 30;
    const dayBucketMap = new Map<
      string,
      {
        date: string;
        label: string;
        singleRevenue: number;
        monthlyRevenue: number;
        totalRevenue: number;
        approvedCount: number;
        uniqueHashes: Set<string>;
        totalPreviews: number;
        fullRenders: number;
        pdfs: number;
      }
    >();

    for (let i = chartWindowDays - 1; i >= 0; i--) {
      const key = toSpDateKey(nowMs - i * 24 * 60 * 60 * 1000);
      dayBucketMap.set(key, {
        date: key,
        label: formatDayLabel(key),
        singleRevenue: 0,
        monthlyRevenue: 0,
        totalRevenue: 0,
        approvedCount: 0,
        uniqueHashes: new Set<string>(),
        totalPreviews: 0,
        fullRenders: 0,
        pdfs: 0,
      });
    }

    for (const tx of allUnifiedTransactions) {
      if (tx.status !== 'approved') continue;
      const key = toSpDateKey(tx.paid_at || tx.created_at);
      const bucket = dayBucketMap.get(key);
      if (!bucket) continue;
      const amount = Number(tx.amount_brl || 0);
      bucket.totalRevenue += amount;
      bucket.approvedCount += 1;
      if (tx.source === 'transposer' && tx.kind === 'single_24h') {
        bucket.singleRevenue += amount;
      } else {
        bucket.monthlyRevenue += amount;
      }
    }

    for (const log of usage) {
      if (log.is_dev_mode) continue;
      const key = toSpDateKey(log.created_at);
      const bucket = dayBucketMap.get(key);
      if (!bucket) continue;
      if (log.action === 'render_preview') {
        bucket.totalPreviews += 1;
        if (log.file_hash) bucket.uniqueHashes.add(log.file_hash);
      } else if (log.action === 'render_full') {
        bucket.fullRenders += 1;
      } else if (log.action === 'export_pdf') {
        bucket.pdfs += 1;
      }
    }

    const dailySeries = Array.from(dayBucketMap.values()).map((b) => ({
      date: b.date,
      label: b.label,
      singleRevenue: Number(b.singleRevenue.toFixed(2)),
      monthlyRevenue: Number(b.monthlyRevenue.toFixed(2)),
      totalRevenue: Number(b.totalRevenue.toFixed(2)),
      approvedCount: b.approvedCount,
      uniquePreviews: b.uniqueHashes.size,
      totalPreviews: b.totalPreviews,
      fullRenders: b.fullRenders,
      pdfs: b.pdfs,
    }));

    return NextResponse.json({
      configured: true,
      period,
      expiredConstraintPending,
      feeColumnsPending,
      paymentFees,
      metrics: {
        revenueToday,
        revenueMonth,
        revenueTotal,
        netRevenueToday,
        netRevenueMonth,
        netRevenueTotal,
        feesToday,
        feesMonth,
        feesTotal,
        transposerRevenueToday: round2(transposerRevenueToday),
        transposerRevenueMonth: round2(transposerRevenueMonth),
        transposerRevenueTotal: round2(transposerRevenueTotal),
        transposerNetRevenueMonth: round2(transposerNetRevenueMonth),
        transposerNetRevenueTotal: round2(transposerNetRevenueTotal),
        acervoRevenueToday: round2(acervoRevenueToday),
        acervoRevenueMonth: round2(acervoRevenueMonth),
        acervoRevenueTotal: round2(acervoRevenueTotal),
        acervoNetRevenueMonth: round2(acervoNetRevenueMonth),
        acervoNetRevenueTotal: round2(acervoNetRevenueTotal),
        acervoPaidCount,
        singleRevenue: round2(singleRevenue),
        monthlyRevenue,
        transposerMonthlyRevenue: round2(transposerMonthlyRevenue),
        singleCount,
        monthlyCount,
        transposerMonthlyCount,
        totalAccounts,
        activeSubscribers,
        activeTransposerSubscribers,
        activeAcervoSubscribers,
        activeSingleUnlocks24h,
        pdfsToday,
        pdfsMonth,
        previewsToday,
        uniquePreviewScoresToday: uniquePreviewHashesToday.size,
        fullRendersToday,
      },
      txCounts,
      dailySeries,
      recentTransactions: periodTransactions.slice(0, 200),
      allPeriodTransactions: periodTransactions,
      recentUsage: periodUsage.slice(0, 60),
      allPeriodUsage: periodUsage,
      queue,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Falha ao carregar métricas do painel administrativo.',
      },
      { status: 500 }
    );
  }
}
