import { NextResponse } from 'next/server';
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
import { getAppSettings } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getServerSessionUser();
    const isDev = Boolean(user && isAdminEmail(user.email));
    const configured = isSupabaseConfigured();

    const [settings, plansRes, subsRes] = await Promise.all([
      getAppSettings(),
      configured
        ? supabaseAdminFetch(
            '/rest/v1/acervo_planos?select=*&active=eq.true&order=sort_order.asc',
            { method: 'GET' }
          ).catch(() => null)
        : Promise.resolve(null),
      configured && user?.id
        ? supabaseAdminFetch(
            `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&user_id=eq.${encodeURIComponent(
              user.id
            )}&order=updated_at.desc&limit=5`,
            { method: 'GET' }
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    let plans: AcervoPlanoRow[] = DEFAULT_ACERVO_PLANS_FALLBACK;
    if (plansRes && plansRes.ok) {
      const dbPlans = (await plansRes.json()) as AcervoPlanoRow[];
      if (Array.isArray(dbPlans) && dbPlans.length > 0) {
        plans = dbPlans;
      }
    }

    let userSubs: AssinaturaAcervoWithPlan[] = [];
    if (subsRes && subsRes.ok) {
      const parsed = (await subsRes.json()) as AssinaturaAcervoWithPlan[];
      if (Array.isArray(parsed)) {
        userSubs = parsed;
      }
    }

    const nowMs = Date.now();
    const entitledSub =
      userSubs.find((row) => isAcervoSubscriptionEntitled(row, nowMs)) || null;
    const displaySub = entitledSub || userSubs[0] || null;

    // SEGURANÇA: somente consulta e resolve pastas de acervo_pastas quando há assinatura válida
    let authorizedFolders: AuthorizedAcervoFolder[] = [];
    if (configured && entitledSub) {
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
      user,
      isDev,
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
      { error: 'Falha ao carregar dados do Acervo Rubsax.' },
      { status: 500 }
    );
  }
}
