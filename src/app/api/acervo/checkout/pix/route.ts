import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoBillingCycle,
  type AcervoPlanoRow,
  type AssinaturaAcervoRow,
  encodeBillingCycleNote,
  getAnnualPriceCents,
  isValidPlanSlug,
  normalizeSelectionForPlan,
  validateAndNormalizeGoogleDriveEmail,
} from '@/lib/acervo';
import { buildAcervoPixExternalRef } from '@/lib/acervo-server';
import { createPixOrder } from '@/lib/mercadopago';
import { getAppSettings } from '@/lib/settings';
import {
  ensureUserProfile,
  isSupabaseConfigured,
  logLegalConsent,
  supabaseAdminFetch,
} from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await getServerSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Faça login antes de gerar o Pix.' },
        { status: 401 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: 'Banco de dados não configurado no servidor.' },
        { status: 503 }
      );
    }

    const settings = await getAppSettings();
    const isAdmin = isAdminEmail(user.email);
    if (!settings.acervo_config.enabled && !isAdmin) {
      return NextResponse.json(
        { error: 'A assinatura do Acervo está temporariamente indisponível.' },
        { status: 403 }
      );
    }

    if (!settings.acervo_config.pix_30d_enabled) {
      return NextResponse.json(
        { error: 'O pagamento via Pix (30 dias) está temporariamente desativado.' },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      planSlug?: string;
      plan_slug?: string;
      selectedPack?: string;
      selected_pack?: string;
      selectedTuning?: string;
      selected_tuning?: string;
      googleDriveEmail?: string;
      google_drive_email?: string;
      billingCycle?: string;
      billing_cycle?: string;
    };

    const rawCycle = String(body.billingCycle || body.billing_cycle || 'monthly')
      .trim()
      .toLowerCase();
    const billingCycle: AcervoBillingCycle =
      rawCycle === 'annual' ? 'annual' : 'monthly';

    if (billingCycle === 'annual' && !settings.acervo_config.annual_enabled && !isAdmin) {
      return NextResponse.json(
        { error: 'O plano anual ainda não está disponível no momento.' },
        { status: 400 }
      );
    }

    const rawPlanSlug = (body.planSlug || body.plan_slug || '').trim().toLowerCase();
    if (!isValidPlanSlug(rawPlanSlug)) {
      return NextResponse.json(
        { error: 'Plano inválido. Escolha Essencial, Completo ou Master.' },
        { status: 400 }
      );
    }

    const selection = normalizeSelectionForPlan(
      rawPlanSlug,
      body.selectedPack ?? body.selected_pack,
      body.selectedTuning ?? body.selected_tuning
    );
    if (!selection.valid) {
      return NextResponse.json({ error: selection.error }, { status: 400 });
    }

    const emailValidation = validateAndNormalizeGoogleDriveEmail(
      body.googleDriveEmail ?? body.google_drive_email
    );
    if (!emailValidation.valid) {
      return NextResponse.json(
        { error: emailValidation.error || 'E-mail Google inválido.' },
        { status: 400 }
      );
    }

    // Buscar valor real exclusivamente no servidor (acervo_planos.price_cents)
    const planRes = await supabaseAdminFetch(
      `/rest/v1/acervo_planos?select=*&slug=eq.${encodeURIComponent(
        rawPlanSlug
      )}&active=eq.true&limit=1`,
      { method: 'GET' }
    );
    const planRows = planRes.ok ? ((await planRes.json()) as AcervoPlanoRow[]) : [];
    const plan = planRows[0];
    if (!plan || !Number.isFinite(plan.price_cents) || plan.price_cents <= 0) {
      return NextResponse.json(
        { error: 'Plano não encontrado ou inativo no momento.' },
        { status: 404 }
      );
    }

    await Promise.all([
      ensureUserProfile(user),
      logLegalConsent({
        userId: user.id,
        consentType: 'checkout_purchase',
        termsVersion: 'v2.0',
        fileHash: null,
      }),
    ]);

    const nowIso = new Date().toISOString();
    const chargeCents =
      billingCycle === 'annual'
        ? getAnnualPriceCents(rawPlanSlug, settings.acervo_config)
        : plan.price_cents;

    const createRes = await supabaseAdminFetch('/rest/v1/assinaturas_acervo', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        user_id: user.id,
        plan_id: plan.id,
        selected_pack: selection.selectedPack,
        selected_tuning: selection.selectedTuning,
        google_drive_email: emailValidation.email,
        payment_method: 'pix_30d',
        status: 'pending_payment',
        drive_sync_status: 'pending',
        notes: encodeBillingCycleNote(billingCycle),
        updated_at: nowIso,
      }),
    });

    if (!createRes.ok) {
      const errTxt = await createRes.text().catch(() => '');
      return NextResponse.json(
        { error: `Erro ao criar assinatura pendente: ${errTxt || createRes.status}` },
        { status: 500 }
      );
    }

    const createdRows = (await createRes.json()) as AssinaturaAcervoRow[];
    const createdSub = createdRows[0];
    if (!createdSub?.id) {
      return NextResponse.json(
        { error: 'Não foi possível registrar a assinatura.' },
        { status: 500 }
      );
    }

    const amountBrl = Number((chargeCents / 100).toFixed(2));
    const order = await createPixOrder({
      amountBrl,
      externalReference: buildAcervoPixExternalRef(createdSub.id),
      payerEmail: user.email,
      expirationMinutes: 30,
    });

    await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(createdSub.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          mp_last_order_id: order.orderId,
          updated_at: new Date().toISOString(),
        }),
      }
    );

    return NextResponse.json({
      assinaturaId: createdSub.id,
      orderId: order.orderId,
      amountBrl,
      planName: plan.name,
      billingCycle,
      qrCode: order.qrCode,
      qrCodeBase64: order.qrCodeBase64,
      ticketUrl: order.ticketUrl,
      expiresAt: order.expiresAt,
    });
  } catch (err: unknown) {
    console.error('[Acervo Checkout Pix] Erro:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao gerar cobrança Pix no Mercado Pago.',
      },
      { status: 500 }
    );
  }
}
