import { NextRequest, NextResponse } from 'next/server';
import { getBillingCycleFromNotes } from '@/lib/acervo';
import { sendAcervoWelcomeOrRenewalEmail } from '@/lib/acervo-emails';
import {
  fetchAcervoSubscriptionById,
  getPlanNameForSub,
  resolveAuthorizedFoldersForSubscriptionServer,
  resolveNotificationRecipientsForUser,
} from '@/lib/acervo-server';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      subscriptionId?: string;
    };
    const subscriptionId = (body.subscriptionId || '').trim();

    if (!UUID_REGEX.test(subscriptionId)) {
      return NextResponse.json(
        { error: 'ID de assinatura inválido.' },
        { status: 400 }
      );
    }

    const sub = await fetchAcervoSubscriptionById(subscriptionId);
    if (!sub) {
      return NextResponse.json(
        { error: 'Assinatura não encontrada.' },
        { status: 404 }
      );
    }

    if (
      sub.status !== 'active' &&
      sub.status !== 'past_due' &&
      sub.status !== 'canceled'
    ) {
      return NextResponse.json(
        {
          error:
            'Só é possível reenviar o e-mail de boas-vindas para assinaturas ativas, em tolerância (past_due) ou canceladas ainda vigentes.',
        },
        { status: 400 }
      );
    }

    const [{ emails, fullName }, authorizedFolders] = await Promise.all([
      resolveNotificationRecipientsForUser(sub.user_id, sub.google_drive_email),
      resolveAuthorizedFoldersForSubscriptionServer(sub),
    ]);

    const result = await sendAcervoWelcomeOrRenewalEmail({
      toEmails: emails,
      userName: fullName,
      planName: getPlanNameForSub(sub),
      selectedPack: sub.selected_pack,
      selectedTuning: sub.selected_tuning,
      googleDriveEmail: sub.google_drive_email,
      validUntilIso: sub.current_period_end,
      authorizedFolders,
      isRenewal: false,
      billingCycle: getBillingCycleFromNotes(sub.notes),
    });

    if (result.sent) {
      return NextResponse.json({
        ok: true,
        sentTo: emails,
        message: `E-mail de boas-vindas reenviado para ${emails.join(', ')}!`,
      });
    }

    if (result.skipped) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'RESEND_API_KEY não configurada no servidor ou nenhum e-mail válido encontrado.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: result.error || 'Falha ao enviar e-mail pela Resend.',
      },
      { status: 502 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao reenviar e-mail de boas-vindas.',
      },
      { status: 500 }
    );
  }
}
