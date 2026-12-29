import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoPastaRow,
  type AcervoPlanoRow,
  type AssinaturaAcervoWithPlan,
  type AuthorizedAcervoFolder,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  evaluateCooldown,
  isAcervoSubscriptionEntitled,
  isValidPlanSlug,
  resolveAuthorizedFolders,
} from '@/lib/acervo';
import { getMasterPastaConfig } from '@/lib/acervo-server';
import type { PlatformFeedbackRow } from '@/lib/feedbacks';
import { getAppSettings } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const userId = (req.nextUrl.searchParams.get('userId') || '').trim();
  if (!UUID_REGEX.test(userId)) {
    return NextResponse.json(
      { error: 'ID de usuário inválido.' },
      { status: 400 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase não configurado.' },
      { status: 503 }
    );
  }

  try {
    const [settings, plansRes, profileRes, subsRes, feedbackRes] = await Promise.all([
      getAppSettings(),
      supabaseAdminFetch(
        '/rest/v1/acervo_planos?select=*&active=eq.true&order=sort_order.asc',
        { method: 'GET' }
      ).catch(() => null),
      supabaseAdminFetch(
        `/rest/v1/profiles?select=id,email,full_name,avatar_url&id=eq.${encodeURIComponent(
          userId
        )}&limit=1`,
        { method: 'GET' }
      ).catch(() => null),
      supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&user_id=eq.${encodeURIComponent(
          userId
        )}&order=updated_at.desc&limit=5`,
        { method: 'GET' }
      ).catch(() => null),
      supabaseAdminFetch(
        `/rest/v1/platform_feedbacks?select=*&user_id=eq.${encodeURIComponent(
          userId
        )}&limit=1`,
        { method: 'GET' }
      ).catch(() => null),
    ]);

    const feedbackRows =
      feedbackRes && feedbackRes.ok
        ? ((await feedbackRes.json()) as PlatformFeedbackRow[])
        : [];
    const targetFeedback =
      Array.isArray(feedbackRows) && feedbackRows[0] ? feedbackRows[0] : null;

    const profileRows =
      profileRes && profileRes.ok
        ? ((await profileRes.json()) as Array<{
            id: string;
            email: string | null;
            full_name: string | null;
            avatar_url: string | null;
          }>)
        : [];
    const targetProfile = profileRows[0];
    if (!targetProfile) {
      return NextResponse.json(
        { error: 'Usuário não encontrado.' },
        { status: 404 }
      );
    }

    let plans: AcervoPlanoRow[] = DEFAULT_ACERVO_PLANS_FALLBACK;
    if (plansRes && plansRes.ok) {
      const dbPlans = (await plansRes.json()) as AcervoPlanoRow[];
      if (Array.isArray(dbPlans) && dbPlans.length > 0) {
        plans = dbPlans;
      }
    }

    const userSubs =
      subsRes && subsRes.ok
        ? ((await subsRes.json()) as AssinaturaAcervoWithPlan[])
        : [];

    const nowMs = Date.now();
    const entitledSub =
      userSubs.find((row) => isAcervoSubscriptionEntitled(row, nowMs)) || null;
    const displaySub = entitledSub || userSubs[0] || null;

    let authorizedFolders: AuthorizedAcervoFolder[] = [];
    if (entitledSub) {
      const [pastasRes, masterPasta] = await Promise.all([
        supabaseAdminFetch(
          '/rest/v1/acervo_pastas?select=id,pack_slug,tuning_slug,label,drive_folder_id,drive_folder_url,active&active=eq.true',
          { method: 'GET' }
        ).catch(() => null),
        getMasterPastaConfig(),
      ]);

      const pastasRows =
        pastasRes && pastasRes.ok ? ((await pastasRes.json()) as AcervoPastaRow[]) : [];

      const planSlug = isValidPlanSlug(entitledSub.plan?.slug)
        ? entitledSub.plan.slug
        : entitledSub.selected_pack === 'master'
        ? 'master'
        : entitledSub.selected_tuning === 'completo'
        ? 'completo'
        : 'essencial';

      authorizedFolders = resolveAuthorizedFolders(
        planSlug,
        entitledSub.selected_pack,
        entitledSub.selected_tuning,
        Array.isArray(pastasRows) ? pastasRows : [],
        masterPasta
      );
    }

    const cooldowns = {
      email: evaluateCooldown(
        entitledSub?.google_email_changed_at,
        settings.acervo_config.email_change_cooldown_days,
        nowMs
      ),
      selection: evaluateCooldown(
        entitledSub?.selection_changed_at,
        settings.acervo_config.selection_change_cooldown_days,
        nowMs
      ),
    };

    return NextResponse.json({
      user: {
        id: targetProfile.id,
        email: targetProfile.email || '',
        full_name: targetProfile.full_name || null,
        avatar_url: targetProfile.avatar_url || null,
      },
      previewTarget: {
        id: targetProfile.id,
        email: targetProfile.email || '',
        full_name: targetProfile.full_name || null,
      },
      previewFeedback: targetFeedback,
      isDev: false,
      plans,
      acervoConfig: settings.acervo_config,
      supportLinks: settings.support_links,
      subscription: displaySub,
      isEntitled: Boolean(entitledSub),
      authorizedFolders,
      cooldowns,
    });
  } catch {
    return NextResponse.json(
      { error: 'Falha ao carregar visualização do cliente.' },
      { status: 500 }
    );
  }
}
