import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoPlanSlug,
  type AssinaturaAcervoWithPlan,
  evaluateCooldown,
  isAcervoSubscriptionEntitled,
  isValidPlanSlug,
  normalizeSelectionForPlan,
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
      { error: 'Você precisa estar autenticado para alterar pacote ou afinação.' },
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
      selectedPack?: string;
      selectedTuning?: string;
    };

    const [settings, subsRes] = await Promise.all([
      getAppSettings(),
      supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&user_id=eq.${encodeURIComponent(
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

    const rows = (await subsRes.json()) as AssinaturaAcervoWithPlan[];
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

    const planSlug: AcervoPlanSlug = isValidPlanSlug(activeSub.plan?.slug)
      ? activeSub.plan.slug
      : activeSub.selected_pack === 'master'
      ? 'master'
      : activeSub.selected_tuning === 'completo'
      ? 'completo'
      : 'essencial';

    if (planSlug === 'master') {
      return NextResponse.json(
        { error: 'O plano Master já inclui todos os pacotes e todas as afinações.' },
        { status: 400 }
      );
    }

    const normalized = normalizeSelectionForPlan(
      planSlug,
      body.selectedPack,
      body.selectedTuning
    );

    if (!normalized.valid) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    if (
      normalized.selectedPack === activeSub.selected_pack &&
      normalized.selectedTuning === activeSub.selected_tuning
    ) {
      return NextResponse.json(
        { error: 'Essa já é a seleção de pacote/afinação ativa no momento.' },
        { status: 400 }
      );
    }

    const cooldown = evaluateCooldown(
      activeSub.selection_changed_at,
      settings.acervo_config.selection_change_cooldown_days,
      nowMs
    );

    if (!cooldown.allowed) {
      const availableStr = cooldown.availableAt
        ? new Date(cooldown.availableAt).toLocaleDateString('pt-BR')
        : '';
      return NextResponse.json(
        {
          error: `Você já alterou seu pacote/afinação recentemente. Nova troca liberada em ${availableStr} (aguarde ${cooldown.remainingDays} dia(s)).`,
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
          previous_pack: activeSub.selected_pack,
          previous_tuning: activeSub.selected_tuning,
          selected_pack: normalized.selectedPack,
          selected_tuning: normalized.selectedTuning,
          selection_changed_at: nowIso,
          drive_sync_status: 'pending',
          drive_sync_error: null,
          updated_at: nowIso,
        }),
      }
    );

    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => '');
      return NextResponse.json(
        { error: errText || 'Erro ao atualizar pacote/afinação.' },
        { status: 500 }
      );
    }

    const updatedRows = (await patchRes.json()) as AssinaturaAcervoWithPlan[];

    void triggerAppsScriptSyncBestEffort('update_selection');

    return NextResponse.json({
      ok: true,
      message:
        'Seleção atualizada! As pastas do Google Drive serão sincronizadas automaticamente.',
      subscription: updatedRows[0] || null,
      cooldown: evaluateCooldown(
        nowIso,
        settings.acervo_config.selection_change_cooldown_days,
        nowMs
      ),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro interno ao atualizar pacote/afinação.',
      },
      { status: 500 }
    );
  }
}
