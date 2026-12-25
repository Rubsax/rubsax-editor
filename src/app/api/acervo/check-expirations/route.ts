import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { AssinaturaAcervoWithPlan } from '@/lib/acervo';
import {
  sendAcervoExpiredEmail,
  sendAcervoPixReminderEmail,
} from '@/lib/acervo-emails';
import {
  claimAcervoPaymentEvent,
  getPlanNameForSub,
  resolveNotificationRecipientsForUser,
  triggerAppsScriptSyncBestEffort,
} from '@/lib/acervo-server';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

function isValidSyncSecret(provided: string | null): boolean {
  const configured = (process.env.APPS_SCRIPT_SECRET || '').trim();
  if (!configured || !provided) return false;
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

export async function POST(req: NextRequest) {
  const syncSecretHeader = req.headers.get('x-sync-secret');
  const secretAuthorized = isValidSyncSecret(syncSecretHeader);

  if (!secretAuthorized) {
    const user = await getServerSessionUser();
    if (!user || !isAdminEmail(user.email)) {
      return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
    }
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase não configurado no servidor.' },
      { status: 503 }
    );
  }

  try {
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const todaySpKey = toSpDateKey(nowMs);
    const inThreeDaysIso = new Date(nowMs + 3.5 * DAY_MS).toISOString();

    const [expiredCanceledOrPixRes, expiredPastDueRes, pixUpcomingRes] =
      await Promise.all([
        supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&or=(and(status.eq.canceled,current_period_end.lt.${encodeURIComponent(
            nowIso
          )}),and(status.eq.active,payment_method.eq.pix_30d,current_period_end.lt.${encodeURIComponent(
            nowIso
          )}))&limit=200`,
          { method: 'GET' }
        ),
        supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&status=eq.past_due&grace_until=lt.${encodeURIComponent(
            nowIso
          )}&limit=200`,
          { method: 'GET' }
        ),
        supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&status=eq.active&payment_method.eq.pix_30d&current_period_end=gte.${encodeURIComponent(
            nowIso
          )}&current_period_end=lte.${encodeURIComponent(inThreeDaysIso)}&limit=200`,
          { method: 'GET' }
        ),
      ]);

    const expiredCanceledOrPixList = expiredCanceledOrPixRes.ok
      ? ((await expiredCanceledOrPixRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const expiredPastDueList = expiredPastDueRes.ok
      ? ((await expiredPastDueRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const pixUpcomingList = pixUpcomingRes.ok
      ? ((await pixUpcomingRes.json()) as AssinaturaAcervoWithPlan[])
      : [];

    let expiredCanceledOrPixCount = 0;
    let expiredPastDueCount = 0;
    let pixReminders3d = 0;
    let pixReminders0d = 0;

    // 1. Expirar canceled vencidas ou pix_30d vencidas
    for (const sub of expiredCanceledOrPixList) {
      const patchRes = await supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(
          sub.id
        )}&status=in.(active,canceled)`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            status: 'expired',
            drive_sync_status: 'pending',
            updated_at: nowIso,
          }),
        }
      );
      if (patchRes.ok) {
        expiredCanceledOrPixCount += 1;
        void (async () => {
          const { emails, fullName } = await resolveNotificationRecipientsForUser(
            sub.user_id,
            sub.google_drive_email
          );
          await sendAcervoExpiredEmail({
            toEmails: emails,
            userName: fullName,
            planName: getPlanNameForSub(sub),
          });
        })().catch(() => {});
      }
    }

    // 2. Expirar past_due com grace_until vencido
    for (const sub of expiredPastDueList) {
      const patchRes = await supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(
          sub.id
        )}&status=eq.past_due`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            status: 'expired',
            drive_sync_status: 'pending',
            updated_at: nowIso,
          }),
        }
      );
      if (patchRes.ok) {
        expiredPastDueCount += 1;
        void (async () => {
          const { emails, fullName } = await resolveNotificationRecipientsForUser(
            sub.user_id,
            sub.google_drive_email
          );
          await sendAcervoExpiredEmail({
            toEmails: emails,
            userName: fullName,
            planName: getPlanNameForSub(sub),
          });
        })().catch(() => {});
      }
    }

    // 3. Lembretes Pix idempotentes (<= 3 dias e no dia do vencimento)
    for (const sub of pixUpcomingList) {
      if (!sub.current_period_end) continue;
      const dueSpKey = toSpDateKey(sub.current_period_end);
      const isDueToday = dueSpKey === todaySpKey;
      const diffMs = new Date(sub.current_period_end).getTime() - nowMs;

      if (!isDueToday && diffMs > 3 * DAY_MS) continue;

      const kind: '0d' | '3d' = isDueToday ? '0d' : '3d';
      const externalEventId = `pix_reminder_${kind}:${sub.id}:${dueSpKey}`;

      const event = await claimAcervoPaymentEvent({
        provider: 'internal_reminder',
        externalEventId,
        eventType: `pix_reminder.${kind}`,
        mpResourceId: sub.id,
        assinaturaId: sub.id,
        status: 'processed',
      });

      if (!event.claimed || event.duplicate) continue;

      const { emails, fullName } = await resolveNotificationRecipientsForUser(
        sub.user_id,
        sub.google_drive_email
      );
      await sendAcervoPixReminderEmail({
        toEmails: emails,
        userName: fullName,
        planName: getPlanNameForSub(sub),
        dueDateIso: sub.current_period_end,
        kind,
      });

      if (kind === '0d') pixReminders0d += 1;
      else pixReminders3d += 1;
    }

    if (expiredCanceledOrPixCount > 0 || expiredPastDueCount > 0) {
      void triggerAppsScriptSyncBestEffort('check_expirations');
    }

    return NextResponse.json({
      ok: true,
      expiredCanceledOrPix: expiredCanceledOrPixCount,
      expiredPastDue: expiredPastDueCount,
      pixReminders3d,
      pixReminders0d,
    });
  } catch (err: unknown) {
    console.error('[Acervo Check Expirations] Erro:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao executar verificação de vencimentos.',
      },
      { status: 500 }
    );
  }
}
