import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoAnnualPricesCents,
  type AcervoPlanSlug,
  type AcervoPlanoRow,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  isValidPlanSlug,
} from '@/lib/acervo';
import { getAppSettings, saveAcervoConfig } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function fetchAllPlans(): Promise<AcervoPlanoRow[]> {
  if (!isSupabaseConfigured()) return DEFAULT_ACERVO_PLANS_FALLBACK;
  try {
    const res = await supabaseAdminFetch(
      '/rest/v1/acervo_planos?select=*&order=sort_order.asc',
      { method: 'GET' }
    );
    if (!res.ok) return DEFAULT_ACERVO_PLANS_FALLBACK;
    const rows = (await res.json()) as AcervoPlanoRow[];
    return Array.isArray(rows) && rows.length > 0
      ? rows
      : DEFAULT_ACERVO_PLANS_FALLBACK;
  } catch {
    return DEFAULT_ACERVO_PLANS_FALLBACK;
  }
}

export async function GET() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const [plans, settings] = await Promise.all([
    fetchAllPlans(),
    getAppSettings(),
  ]);

  return NextResponse.json({
    ok: true,
    plans,
    acervoConfig: settings.acervo_config,
  });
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
      plans?: Array<{ slug?: string; price_cents?: number }>;
      annual_enabled?: boolean;
      annual_prices_cents?: Partial<AcervoAnnualPricesCents>;
    };

    const nowIso = new Date().toISOString();

    if (Array.isArray(body.plans)) {
      for (const item of body.plans) {
        const slug = String(item.slug || '').trim().toLowerCase();
        if (!isValidPlanSlug(slug)) {
          return NextResponse.json(
            { error: `Plano inválido: ${slug}` },
            { status: 400 }
          );
        }
        const cents = Math.round(Number(item.price_cents));
        if (!Number.isFinite(cents) || cents < 100 || cents > 10000000) {
          return NextResponse.json(
            {
              error: `Valor mensal inválido para o plano ${slug}. Use entre R$ 1,00 e R$ 100.000,00.`,
            },
            { status: 400 }
          );
        }

        const patchRes = await supabaseAdminFetch(
          `/rest/v1/acervo_planos?slug=eq.${encodeURIComponent(slug)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              price_cents: cents,
              updated_at: nowIso,
            }),
          }
        );
        if (!patchRes.ok) {
          const errTxt = await patchRes.text().catch(() => '');
          return NextResponse.json(
            {
              error: `Erro ao atualizar preço do plano ${slug}: ${
                errTxt || patchRes.status
              }`,
            },
            { status: 500 }
          );
        }
      }
    }

    let updatedConfig = (await getAppSettings()).acervo_config;
    if (
      typeof body.annual_enabled === 'boolean' ||
      (body.annual_prices_cents && typeof body.annual_prices_cents === 'object')
    ) {
      const nextAnnualPrices: AcervoAnnualPricesCents = {
        ...updatedConfig.annual_prices_cents,
      };
      if (body.annual_prices_cents && typeof body.annual_prices_cents === 'object') {
        const slugs: AcervoPlanSlug[] = ['essencial', 'completo', 'master'];
        for (const s of slugs) {
          if (body.annual_prices_cents[s] !== undefined) {
            const cents = Math.round(Number(body.annual_prices_cents[s]));
            if (!Number.isFinite(cents) || cents < 100 || cents > 10000000) {
              return NextResponse.json(
                {
                  error: `Valor anual inválido para o plano ${s}. Use entre R$ 1,00 e R$ 100.000,00.`,
                },
                { status: 400 }
              );
            }
            nextAnnualPrices[s] = cents;
          }
        }
      }

      updatedConfig = await saveAcervoConfig(
        {
          annual_enabled:
            typeof body.annual_enabled === 'boolean'
              ? body.annual_enabled
              : updatedConfig.annual_enabled,
          annual_prices_cents: nextAnnualPrices,
        },
        adminUser.email
      );
    }

    const updatedPlans = await fetchAllPlans();
    return NextResponse.json({
      ok: true,
      plans: updatedPlans,
      acervoConfig: updatedConfig,
      message:
        'Preços dos planos e modo anual salvos com sucesso! Todo o site já reflete os novos valores.',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao salvar preços dos planos.',
      },
      { status: 500 }
    );
  }
}
