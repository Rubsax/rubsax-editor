import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoDriveSyncLogRow,
  type AcervoPlanoRow,
  type AcervoSubscriptionStatus,
  type AssinaturaAcervoWithPlan,
  isValidPlanSlug,
  normalizeSelectionForPlan,
  validateAndNormalizeGoogleDriveEmail,
} from '@/lib/acervo';
import {
  getAppsScriptEnvStatus,
  triggerAppsScriptSyncBestEffort,
} from '@/lib/acervo-server';
import { getAppSettings } from '@/lib/settings';
import {
  type ProfileRow,
  ensureUserProfile,
  isSupabaseConfigured,
  supabaseAdminFetch,
} from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STATUS_FILTERS = new Set([
  'all',
  'pending_payment',
  'active',
  'past_due',
  'canceled',
  'expired',
  'revoked',
]);

async function resolveUserIdByEmail(
  email: string,
  adminUser: { id: string; email: string }
): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  if (normalized === adminUser.email.trim().toLowerCase()) {
    return adminUser.id;
  }

  // 1. Tenta localizar na tabela profiles
  const profileRes = await supabaseAdminFetch(
    `/rest/v1/profiles?select=id,email&email=ilike.${encodeURIComponent(
      normalized
    )}&deleted_at=is.null&limit=1`,
    { method: 'GET' }
  ).catch(() => null);

  if (profileRes && profileRes.ok) {
    const profiles = (await profileRes.json()) as Array<{ id: string; email: string }>;
    if (Array.isArray(profiles) && profiles[0]?.id) {
      return profiles[0].id;
    }
  }

  // 2. Fallback na Auth Admin API
  const authRes = await supabaseAdminFetch('/auth/v1/admin/users?page=1&per_page=100', {
    method: 'GET',
  }).catch(() => null);

  if (authRes && authRes.ok) {
    const authPayload = (await authRes.json()) as
      | { users?: Array<{ id?: string; email?: string }> }
      | Array<{ id?: string; email?: string }>;
    const usersList = Array.isArray(authPayload)
      ? authPayload
      : Array.isArray(authPayload.users)
      ? authPayload.users
      : [];
    const found = usersList.find(
      (u) => (u.email || '').trim().toLowerCase() === normalized && u.id
    );
    if (found?.id) {
      return found.id;
    }
  }

  return null;
}

export async function GET(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ subscriptions: [], plans: [], logs: [] });
  }

  try {
    const rawStatus = (req.nextUrl.searchParams.get('status') || 'all').trim().toLowerCase();
    const statusFilter = VALID_STATUS_FILTERS.has(rawStatus) ? rawStatus : 'all';
    const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();

    const statusQuery =
      statusFilter !== 'all' ? `&status=eq.${encodeURIComponent(statusFilter)}` : '';

    const [subsRes, plansRes, logsRes] = await Promise.all([
      supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(id,slug,name,price_cents,includes_all_packs,includes_all_tunings,includes_transposer_pro,sort_order,active)${statusQuery}&order=updated_at.desc&limit=100`,
        { method: 'GET' }
      ),
      supabaseAdminFetch('/rest/v1/acervo_planos?select=*&order=sort_order.asc', {
        method: 'GET',
      }),
      supabaseAdminFetch(
        '/rest/v1/acervo_drive_sync_logs?select=*&order=created_at.desc&limit=50',
        { method: 'GET' }
      ),
    ]);

    const subs = subsRes.ok
      ? ((await subsRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const plans = plansRes.ok ? ((await plansRes.json()) as AcervoPlanoRow[]) : [];
    const logs = logsRes.ok
      ? ((await logsRes.json()) as AcervoDriveSyncLogRow[])
      : [];

    const userIds = Array.from(
      new Set((Array.isArray(subs) ? subs : []).map((s) => s.user_id).filter(Boolean))
    );

    const profileMap = new Map<string, ProfileRow>();
    if (userIds.length > 0) {
      const idFilter = userIds.map((id) => `"${id}"`).join(',');
      const profilesRes = await supabaseAdminFetch(
        `/rest/v1/profiles?select=id,email,full_name&id=in.(${encodeURIComponent(idFilter)})`,
        { method: 'GET' }
      ).catch(() => null);
      if (profilesRes && profilesRes.ok) {
        const profiles = (await profilesRes.json()) as ProfileRow[];
        for (const p of profiles) {
          profileMap.set(p.id, p);
        }
      }
    }

    let enriched = (Array.isArray(subs) ? subs : []).map((sub) => {
      const profile = profileMap.get(sub.user_id);
      return {
        ...sub,
        user_email: profile?.email || '',
        user_name: profile?.full_name || '',
      };
    });

    if (q) {
      enriched = enriched.filter(
        (item) =>
          (item.google_drive_email || '').toLowerCase().includes(q) ||
          (item.user_email || '').toLowerCase().includes(q) ||
          (item.user_name || '').toLowerCase().includes(q)
      );
    }

    return NextResponse.json({
      subscriptions: enriched,
      plans: Array.isArray(plans) ? plans : [],
      logs: Array.isArray(logs) ? logs : [],
      syncEnvStatus: getAppsScriptEnvStatus(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao carregar assinaturas do Acervo.',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase não configurado no servidor.' },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'grant_manual' | 'update_status';
      selfOnly?: boolean;
      targetEmail?: string;
      planSlug?: string;
      selectedPack?: string;
      selectedTuning?: string;
      googleDriveEmail?: string;
      days?: number;
      notes?: string;
      subscriptionId?: string;
      status?: AcervoSubscriptionStatus;
    };

    const now = new Date();
    const nowIso = now.toISOString();

    if (body.action === 'grant_manual') {
      const planSlug = (body.planSlug || '').trim().toLowerCase();
      if (!isValidPlanSlug(planSlug)) {
        return NextResponse.json(
          { error: 'Plano inválido. Escolha essencial, completo ou master.' },
          { status: 400 }
        );
      }

      const selection = normalizeSelectionForPlan(
        planSlug,
        body.selectedPack,
        body.selectedTuning
      );
      if (!selection.valid) {
        return NextResponse.json({ error: selection.error }, { status: 400 });
      }

      const emailValidation = validateAndNormalizeGoogleDriveEmail(
        body.googleDriveEmail
      );
      if (!emailValidation.valid) {
        return NextResponse.json(
          { error: emailValidation.error || 'E-mail Google inválido.' },
          { status: 400 }
        );
      }

      let targetUserId: string | null = null;
      if (body.selfOnly) {
        await ensureUserProfile(adminUser);
        targetUserId = adminUser.id;
      } else {
        const targetEmail = (body.targetEmail || '').trim().toLowerCase();
        if (!targetEmail) {
          return NextResponse.json(
            { error: 'Informe o e-mail da conta do usuário.' },
            { status: 400 }
          );
        }
        targetUserId = await resolveUserIdByEmail(targetEmail, adminUser);
        if (!targetUserId) {
          return NextResponse.json(
            {
              error: `Nenhuma conta cadastrada encontrada para ${targetEmail}. Peça para o usuário criar conta no app antes.`,
            },
            { status: 404 }
          );
        }
      }

      const planRes = await supabaseAdminFetch(
        `/rest/v1/acervo_planos?select=id,slug,name&slug=eq.${encodeURIComponent(
          planSlug
        )}&limit=1`,
        { method: 'GET' }
      );
      if (!planRes.ok) {
        return NextResponse.json(
          { error: 'Erro ao consultar catálogo de planos do Acervo.' },
          { status: 500 }
        );
      }
      const planRows = (await planRes.json()) as Array<{
        id: string;
        slug: string;
        name: string;
      }>;
      const plan = planRows[0];
      if (!plan) {
        return NextResponse.json(
          { error: `Plano "${planSlug}" não encontrado em acervo_planos.` },
          { status: 404 }
        );
      }

      const days = Math.max(1, Math.min(3650, Number(body.days) || 30));
      const periodEndIso = new Date(
        now.getTime() + days * 24 * 60 * 60 * 1000
      ).toISOString();

      // Encerra assinaturas ativas/past_due anteriores do usuário para evitar conflito
      await supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?user_id=eq.${encodeURIComponent(
          targetUserId
        )}&status=in.(active,past_due)`,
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

      const insertRes = await supabaseAdminFetch('/rest/v1/assinaturas_acervo', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          user_id: targetUserId,
          plan_id: plan.id,
          selected_pack: selection.selectedPack,
          selected_tuning: selection.selectedTuning,
          google_drive_email: emailValidation.email,
          payment_method: 'pix_30d',
          status: 'active',
          current_period_start: nowIso,
          current_period_end: periodEndIso,
          grace_until: null,
          canceled_at: null,
          drive_sync_status: 'pending',
          drive_sync_error: null,
          notes:
            body.notes?.trim() ||
            (body.selfOnly
              ? 'Simulação de teste Admin (/acervo)'
              : 'Concessão manual via /admin'),
          updated_at: nowIso,
        }),
      });

      if (!insertRes.ok) {
        const errText = await insertRes.text().catch(() => '');
        return NextResponse.json(
          { error: errText || 'Erro ao criar assinatura do Acervo.' },
          { status: 500 }
        );
      }

      const createdRows = (await insertRes.json()) as AssinaturaAcervoWithPlan[];

      void triggerAppsScriptSyncBestEffort('admin_grant_manual');

      return NextResponse.json({
        ok: true,
        message: `Assinatura ${plan.name} ativada por ${days} dias!`,
        subscription: createdRows[0] || null,
      });
    }

    if (body.action === 'update_status') {
      if (!body.subscriptionId || !body.status) {
        return NextResponse.json(
          { error: 'subscriptionId e status são obrigatórios.' },
          { status: 400 }
        );
      }

      const allowedStatuses: AcervoSubscriptionStatus[] = [
        'active',
        'past_due',
        'canceled',
        'expired',
        'revoked',
      ];
      if (!allowedStatuses.includes(body.status)) {
        return NextResponse.json({ error: 'Status inválido.' }, { status: 400 });
      }

      const patchPayload: Record<string, unknown> = {
        status: body.status,
        drive_sync_status: 'pending',
        updated_at: nowIso,
      };

      if (body.status === 'expired' || body.status === 'revoked') {
        patchPayload.drive_sync_error = null;
      } else if (body.status === 'canceled') {
        patchPayload.canceled_at = nowIso;
      } else if (body.status === 'past_due') {
        const settings = await getAppSettings();
        const graceDays = Math.max(1, settings.acervo_config.grace_days || 3);
        patchPayload.grace_until = new Date(
          now.getTime() + graceDays * 24 * 60 * 60 * 1000
        ).toISOString();
      } else if (body.status === 'active') {
        patchPayload.current_period_end = new Date(
          now.getTime() + 30 * 24 * 60 * 60 * 1000
        ).toISOString();
        patchPayload.grace_until = null;
        patchPayload.canceled_at = null;
        patchPayload.drive_sync_error = null;
      }

      const patchRes = await supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(body.subscriptionId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(patchPayload),
        }
      );

      if (!patchRes.ok) {
        const errText = await patchRes.text().catch(() => '');
        return NextResponse.json(
          { error: errText || 'Erro ao atualizar status da assinatura.' },
          { status: 500 }
        );
      }

      const updatedRows = (await patchRes.json()) as AssinaturaAcervoWithPlan[];

      void triggerAppsScriptSyncBestEffort(`admin_status_${body.status}`);

      return NextResponse.json({
        ok: true,
        message: `Status atualizado para "${body.status}".`,
        subscription: updatedRows[0] || null,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao gerenciar assinaturas do Acervo.',
      },
      { status: 500 }
    );
  }
}
