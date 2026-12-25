import { NextRequest, NextResponse } from 'next/server';
import {
  type AssinaturaAcervoRow,
  evaluateCooldown,
  isAcervoSubscriptionEntitled,
  validateAndNormalizeGoogleDriveEmail,
} from '@/lib/acervo';
import { triggerAppsScriptSyncBestEffort } from '@/lib/acervo-server';
import { getAppSettings } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Você precisa estar autenticado para atualizar seu e-mail Google.' },
      { status: 401 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase não configurado no servidor.' },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      googleDriveEmail?: string;
    };

    const validation = validateAndNormalizeGoogleDriveEmail(body.googleDriveEmail);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || 'E-mail Google inválido.' },
        { status: 400 }
      );
    }

    const [settings, subsRes] = await Promise.all([
      getAppSettings(),
      supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?select=*&user_id=eq.${encodeURIComponent(
          user.id
        )}&status=in.(active,past_due,canceled)&order=updated_at.desc&limit=5`,
        { method: 'GET' }
      ),
    ]);

    if (!subsRes.ok) {
      return NextResponse.json(
        { error: 'Erro ao consultar sua assinatura do Acervo.' },
        { status: 500 }
      );
    }

    const rows = (await subsRes.json()) as AssinaturaAcervoRow[];
    const nowMs = Date.now();
    const activeSub = Array.isArray(rows)
      ? rows.find((r) => isAcervoSubscriptionEntitled(r, nowMs))
      : undefined;

    if (!activeSub) {
      return NextResponse.json(
        { error: 'Nenhuma assinatura ativa do Acervo foi encontrada para esta conta.' },
        { status: 403 }
      );
    }

    if ((activeSub.google_drive_email || '').trim().toLowerCase() === validation.email) {
      return NextResponse.json(
        { error: 'Este já é o e-mail Google vinculado atualmente à sua assinatura.' },
        { status: 400 }
      );
    }

    const cooldown = evaluateCooldown(
      activeSub.google_email_changed_at,
      settings.acervo_config.email_change_cooldown_days,
      nowMs
    );

    if (!cooldown.allowed) {
      const availableStr = cooldown.availableAt
        ? new Date(cooldown.availableAt).toLocaleDateString('pt-BR')
        : '';
      return NextResponse.json(
        {
          error: `Você já alterou o e-mail Google recentemente. Nova alteração liberada em ${availableStr} (aguarde ${cooldown.remainingDays} dia(s)).`,
          cooldown,
        },
        { status: 429 }
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    const patchRes = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(activeSub.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          previous_google_drive_email: activeSub.google_drive_email,
          google_drive_email: validation.email,
          google_email_changed_at: nowIso,
          drive_sync_status: 'pending',
          drive_sync_error: null,
          updated_at: nowIso,
        }),
      }
    );

    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => '');
      return NextResponse.json(
        { error: errText || 'Erro ao atualizar e-mail Google do Drive.' },
        { status: 500 }
      );
    }

    const updatedRows = (await patchRes.json()) as AssinaturaAcervoRow[];
    const updatedSub = updatedRows[0] || null;

    void triggerAppsScriptSyncBestEffort('update_email');

    return NextResponse.json({
      ok: true,
      message:
        'E-mail Google atualizado! Sua sincronização de acesso no Google Drive foi colocada na fila.',
      subscription: updatedSub,
      cooldown: evaluateCooldown(
        nowIso,
        settings.acervo_config.email_change_cooldown_days,
        nowMs
      ),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro interno ao atualizar e-mail Google.',
      },
      { status: 500 }
    );
  }
}
