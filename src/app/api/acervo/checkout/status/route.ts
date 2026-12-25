import { NextRequest, NextResponse } from 'next/server';
import {
  type AssinaturaAcervoWithPlan,
  isAcervoSubscriptionEntitled,
} from '@/lib/acervo';
import {
  buildAcervoCardExternalRef,
  reconcileAcervoPixOrder,
  reconcileAcervoPreapproval,
} from '@/lib/acervo-server';
import { getOrderById, getPreapprovalById } from '@/lib/mercadopago';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getServerSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ status: 'pending_payment', activated: false });
    }

    const assinaturaId = (req.nextUrl.searchParams.get('assinaturaId') || '').trim();
    const preapprovalIdQuery = (req.nextUrl.searchParams.get('preapprovalId') || '').trim();

    if (!assinaturaId) {
      return NextResponse.json(
        { error: 'Informe assinaturaId para consultar o status.' },
        { status: 400 }
      );
    }

    const subRes = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&id=eq.${encodeURIComponent(
        assinaturaId
      )}&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
      { method: 'GET' }
    );

    const rows = subRes.ok ? ((await subRes.json()) as AssinaturaAcervoWithPlan[]) : [];
    const sub = rows[0];
    if (!sub) {
      return NextResponse.json(
        { error: 'Assinatura não encontrada para esta conta.' },
        { status: 404 }
      );
    }

    if (isAcervoSubscriptionEntitled(sub)) {
      return NextResponse.json({
        status: sub.status,
        activated: true,
        subscription: sub,
      });
    }

    if (sub.status === 'pending_payment') {
      if (sub.payment_method === 'pix_30d' && sub.mp_last_order_id) {
        try {
          const order = await getOrderById(sub.mp_last_order_id);
          const reconciled = await reconcileAcervoPixOrder(order, {
            knownSub: sub,
          });
          return NextResponse.json(reconciled);
        } catch {
          return NextResponse.json({
            status: 'pending_payment',
            activated: false,
          });
        }
      }

      if (sub.payment_method === 'card_recurring') {
        const targetPreapprovalId = preapprovalIdQuery || sub.mp_preapproval_id || '';
        if (targetPreapprovalId) {
          try {
            const pre = await getPreapprovalById(targetPreapprovalId);
            if (
              !sub.mp_preapproval_id &&
              (pre.external_reference || '').trim() ===
                buildAcervoCardExternalRef(sub.id)
            ) {
              await supabaseAdminFetch(
                `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(sub.id)}`,
                {
                  method: 'PATCH',
                  headers: { Prefer: 'return=minimal' },
                  body: JSON.stringify({
                    mp_preapproval_id: String(pre.id),
                    updated_at: new Date().toISOString(),
                  }),
                }
              );
            }
            const reconciled = await reconcileAcervoPreapproval(pre, {
              knownSub: sub,
            });
            return NextResponse.json(reconciled);
          } catch {
            return NextResponse.json({
              status: 'pending_payment',
              activated: false,
            });
          }
        }
      }
    }

    return NextResponse.json({
      status: sub.status,
      activated: false,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao consultar status da assinatura do Acervo.',
      },
      { status: 500 }
    );
  }
}
