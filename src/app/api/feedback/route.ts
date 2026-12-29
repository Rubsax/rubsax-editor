import { NextRequest, NextResponse } from 'next/server';
import { resolveUserAccessSnapshot } from '@/lib/access';
import {
  type PlatformFeedbackRow,
  isFeedbackTableMissingError,
} from '@/lib/feedbacks';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Faça login para visualizar sua avaliação.' },
      { status: 401 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ feedback: null, tableMissing: true });
  }

  try {
    const res = await supabaseAdminFetch(
      `/rest/v1/platform_feedbacks?select=*&user_id=eq.${encodeURIComponent(
        user.id
      )}&limit=1`,
      { method: 'GET' }
    );

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isFeedbackTableMissingError(res.status, txt)) {
        return NextResponse.json({ feedback: null, tableMissing: true });
      }
      return NextResponse.json(
        { error: 'Não foi possível carregar sua avaliação.' },
        { status: 500 }
      );
    }

    const rows = (await res.json()) as PlatformFeedbackRow[];
    return NextResponse.json({
      feedback: Array.isArray(rows) && rows[0] ? rows[0] : null,
      tableMissing: false,
    });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao consultar avaliação.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Faça login para enviar sua avaliação.' },
      { status: 401 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Banco de dados ainda não configurado.' },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      rating?: number;
      comment?: string;
      instrument?: string;
      allow_public?: boolean;
      display_anonymous?: boolean;
    };

    const rating = Math.round(Number(body.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: 'Escolha uma nota de 1 a 5 estrelas.' },
        { status: 400 }
      );
    }

    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (comment.length < 5) {
      return NextResponse.json(
        { error: 'Escreva um comentário com pelo menos 5 caracteres.' },
        { status: 400 }
      );
    }
    if (comment.length > 600) {
      return NextResponse.json(
        { error: 'O comentário deve ter no máximo 600 caracteres.' },
        { status: 400 }
      );
    }

    const rawInstrument =
      typeof body.instrument === 'string' ? body.instrument.trim() : '';
    const instrument = rawInstrument ? rawInstrument.slice(0, 60) : null;

    // Regra de proteção: apenas notas 3, 4 ou 5 estrelas podem ser exibidas publicamente
    const isEligiblePublic = rating >= 3;
    const allowPublic = isEligiblePublic ? Boolean(body.allow_public) : false;
    const displayAnonymous =
      allowPublic && Boolean(body.display_anonymous);

    const [accessSnap, existingRes] = await Promise.all([
      resolveUserAccessSnapshot(user),
      supabaseAdminFetch(
        `/rest/v1/platform_feedbacks?select=id,is_approved_for_home&user_id=eq.${encodeURIComponent(
          user.id
        )}&limit=1`,
        { method: 'GET' }
      ),
    ]);

    if (!existingRes.ok) {
      const txt = await existingRes.text().catch(() => '');
      if (isFeedbackTableMissingError(existingRes.status, txt)) {
        return NextResponse.json(
          {
            error:
              'O recurso de avaliações está sendo ativado no banco de dados. Tente novamente em instantes.',
            tableMissing: true,
          },
          { status: 503 }
        );
      }
    }

    const existingRows = existingRes.ok
      ? ((await existingRes.json()) as Array<{
          id: string;
          is_approved_for_home: boolean;
        }>)
      : [];
    const existing = Array.isArray(existingRows) ? existingRows[0] : undefined;

    // Se o usuário revogou permissão ou baixou a nota para < 3, retira imediatamente da Home
    const isApprovedForHome = allowPublic
      ? Boolean(existing?.is_approved_for_home)
      : false;

    const isVerifiedSubscriber = Boolean(
      accessSnap.activeAcervoSubscription || accessSnap.activeSubscription
    );
    const authorName =
      (user.full_name || '').trim() ||
      (user.email || '').split('@')[0] ||
      'Músico Rubsax';

    const nowIso = new Date().toISOString();
    const payload = {
      user_id: user.id,
      user_email: user.email,
      author_name: authorName,
      instrument,
      rating,
      comment,
      allow_public: allowPublic,
      display_anonymous: displayAnonymous,
      is_approved_for_home: isApprovedForHome,
      is_verified_subscriber: isVerifiedSubscriber,
      updated_at: nowIso,
    };

    const upsertRes = await supabaseAdminFetch(
      '/rest/v1/platform_feedbacks?on_conflict=user_id',
      {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!upsertRes.ok) {
      const txt = await upsertRes.text().catch(() => '');
      if (isFeedbackTableMissingError(upsertRes.status, txt)) {
        return NextResponse.json(
          {
            error:
              'O recurso de avaliações está sendo ativado no banco de dados. Tente novamente em instantes.',
            tableMissing: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: txt || 'Erro ao salvar sua avaliação.' },
        { status: 500 }
      );
    }

    const savedRows = (await upsertRes.json()) as PlatformFeedbackRow[];
    return NextResponse.json({
      ok: true,
      feedback: Array.isArray(savedRows) && savedRows[0] ? savedRows[0] : payload,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro inesperado ao salvar avaliação.',
      },
      { status: 500 }
    );
  }
}
