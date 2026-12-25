import { NextResponse } from 'next/server';
import {
  type AssinaturaAcervoRow,
  isAcervoSubscriptionEntitled,
} from '@/lib/acervo';
import { cancelPreapproval } from '@/lib/mercadopago';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const user = await getServerSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Faça login para cancelar sua assinatura.' },
        { status: 401 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: 'Banco de dados não configurado no servidor.' },
        { status: 503 }
      );
    }

    const res = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?select=*&user_id=eq.${encodeURIComponent(
        user.id
      )}&status=in.(active,past_due)&order=updated_at.desc&limit=5`,
      { method: 'GET' }
    );

    const rows = res.ok ? ((await res.json()) as AssinaturaAcervoRow[]) : [];
    const nowMs = Date.now();
    const activeSub = Array.isArray(rows)
      ? rows.find((r) => isAcervoSubscriptionEntitled(r, nowMs))
      : undefined;

    if (!activeSub) {
      return NextResponse.json(
        { error: 'Nenhuma assinatura ativa do Acervo foi encontrada para cancelar.' },
        { status: 404 }
      );
    }

    if (
      activeSub.payment_method === 'card_recurring' &&
      activeSub.mp_preapproval_id
    ) {
      await cancelPreapproval(activeSub.mp_preapproval_id);
    }

    const nowIso = new Date().toISOString();
    const patchRes = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(activeSub.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'canceled',
          canceled_at: nowIso,
          updated_at: nowIso,
        }),
      }
    );

    if (!patchRes.ok) {
      const errTxt = await patchRes.text().catch(() => '');
      return NextResponse.json(
        { error: errTxt || 'Erro ao registrar cancelamento no banco.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: 'canceled',
      accessUntil: activeSub.current_period_end,
    });
  } catch (err: unknown) {
    console.error('[Acervo Cancel] Erro:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao cancelar assinatura do Acervo no Mercado Pago.',
      },
      { status: 500 }
    );
  }
}
