import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  findAcervoSubscriptionByOrderId,
  hasAcervoSubscriptionByPreapprovalId,
  isAcervoCardExternalRef,
  isAcervoPixExternalRef,
  reconcileAcervoPixOrder,
  reconcileAcervoPreapproval,
} from '@/lib/acervo-server';
import {
  getAuthorizedPaymentById,
  getOrderById,
  getPreapprovalById,
  reconcileMpOrder,
  reconcileMpPreapproval,
  verifyWebhookSignature,
} from '@/lib/mercadopago';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      type?: string;
      topic?: string;
      action?: string;
      data?: { id?: string | number };
      id?: string | number;
    };
    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex');

    const queryDataId =
      req.nextUrl.searchParams.get('data.id') ||
      req.nextUrl.searchParams.get('id') ||
      '';
    const bodyDataId = body.data?.id ? String(body.data.id) : body.id ? String(body.id) : '';
    const dataId = queryDataId || bodyDataId;

    const eventType = (
      body.type ||
      req.nextUrl.searchParams.get('type') ||
      body.topic ||
      req.nextUrl.searchParams.get('topic') ||
      ''
    ).toLowerCase();
    const action = (body.action || '').toLowerCase();

    if (!dataId) {
      console.warn('[MP Webhook] Notificação recebida sem data.id:', body);
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const sigCheck = verifyWebhookSignature(req.headers, dataId);
    if (!sigCheck.valid) {
      console.error('[MP Webhook] Assinatura x-signature inválida para data.id:', dataId);
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }

    // 1. Eventos da API de Orders (Acervo Pix 30d + Transposer Avulso/Mensal Pix v1.4)
    if (eventType === 'order' || eventType === 'orders' || action.startsWith('order.')) {
      const order = await getOrderById(dataId);
      const extRef = (order.external_reference || '').trim();
      const acervoSubByOrder = isAcervoPixExternalRef(extRef)
        ? null
        : await findAcervoSubscriptionByOrderId(String(order.id));

      if (isAcervoPixExternalRef(extRef) || acervoSubByOrder) {
        const acervoRes = await reconcileAcervoPixOrder(order, {
          payloadHash,
          knownSub: acervoSubByOrder,
        });
        console.log(
          `[MP Webhook][Acervo] Order ${order.id} (ext=${extRef || '-'}) -> status=${acervoRes.status}, activated=${acervoRes.activated}, dup=${Boolean(acervoRes.duplicate)}`
        );
        return NextResponse.json({ received: true, scope: 'acervo', ...acervoRes }, { status: 200 });
      }

      const res = await reconcileMpOrder(order);
      console.log(
        `[MP Webhook] Order ${order.id} (ext=${order.external_reference || '-'}, mp_status=${order.status || '-'}, event=${action || eventType}) -> status=${res.status}, unlocked=${res.unlocked}`
      );
      return NextResponse.json({ received: true, ...res }, { status: 200 });
    }

    // 2. Eventos de Assinatura Recorrente no Cartão (Preapproval: Acervo + Transposer v1.4)
    if (
      eventType === 'subscription_preapproval' ||
      eventType === 'preapproval' ||
      action.includes('preapproval')
    ) {
      const preapproval = await getPreapprovalById(dataId);
      const extRef = (preapproval.external_reference || '').trim();
      const isAcervoPreapproval =
        isAcervoCardExternalRef(extRef) ||
        (await hasAcervoSubscriptionByPreapprovalId(String(preapproval.id)));

      if (isAcervoPreapproval) {
        const acervoRes = await reconcileAcervoPreapproval(preapproval, {
          payloadHash,
        });
        console.log(
          `[MP Webhook][Acervo] Preapproval ${dataId} -> status=${acervoRes.status}, activated=${acervoRes.activated}, dup=${Boolean(acervoRes.duplicate)}`
        );
        return NextResponse.json({ received: true, scope: 'acervo', ...acervoRes }, { status: 200 });
      }

      const res = await reconcileMpPreapproval(preapproval);
      console.log(
        `[MP Webhook] Preapproval ${dataId} -> status=${res.status}, unlocked=${res.unlocked}`
      );
      return NextResponse.json({ received: true, ...res }, { status: 200 });
    }

    // 3. Eventos de cobrança recorrente autorizada (renovações mensais do cartão: Acervo + Transposer v1.4)
    if (eventType === 'subscription_authorized_payment') {
      const authPayment = await getAuthorizedPaymentById(dataId);
      const authPayStatus = authPayment.paymentStatus || authPayment.status;
      if (authPayment.preapproval_id) {
        const preapproval = await getPreapprovalById(authPayment.preapproval_id);
        const extRef = (preapproval.external_reference || '').trim();
        const isAcervoPreapproval =
          isAcervoCardExternalRef(extRef) ||
          (await hasAcervoSubscriptionByPreapprovalId(String(preapproval.id)));

        if (isAcervoPreapproval) {
          const acervoRes = await reconcileAcervoPreapproval(preapproval, {
            authorizedPaymentId: authPayment.id,
            authorizedPaymentStatus: authPayStatus,
            mpRealPaymentId: authPayment.paymentId,
            payloadHash,
          });
          console.log(
            `[MP Webhook][Acervo] AuthorizedPayment ${dataId} (preapproval=${authPayment.preapproval_id}, mp_pay_status=${authPayStatus || '-'}) -> status=${acervoRes.status}, activated=${acervoRes.activated}`
          );
          return NextResponse.json({ received: true, scope: 'acervo', ...acervoRes }, { status: 200 });
        }

        const res = await reconcileMpPreapproval(
          preapproval,
          authPayment.id,
          authPayStatus,
          authPayment.paymentId
        );
        console.log(
          `[MP Webhook] AuthorizedPayment ${dataId} (preapproval=${authPayment.preapproval_id}, mp_pay_status=${authPayStatus || '-'}) -> status=${res.status}, unlocked=${res.unlocked}`
        );
      }
      return NextResponse.json({ received: true }, { status: 200 });
    }

    console.log(`[MP Webhook] Evento ignorado com sucesso: type=${eventType}, action=${action}, id=${dataId}`);
    return NextResponse.json({ received: true }, { status: 200 });
  } catch (err: unknown) {
    console.error('[MP Webhook] Erro ao processar notificação:', err);
    // Retorna 500 apenas se falhar consulta autoritativa para o MP retentar com backoff
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed' },
      { status: 500 }
    );
  }
}
