import { NextRequest, NextResponse } from 'next/server';
import {
  type PlatformFeedbackRow,
  isFeedbackTableMissingError,
} from '@/lib/feedbacks';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getServerSessionUser();
  if (!user || !isAdminEmail(user.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ feedbacks: [], tableMissing: true });
  }

  try {
    const res = await supabaseAdminFetch(
      '/rest/v1/platform_feedbacks?select=*&order=updated_at.desc&limit=500',
      { method: 'GET' }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      if (isFeedbackTableMissingError(res.status, txt)) {
        return NextResponse.json({ feedbacks: [], tableMissing: true });
      }
      return NextResponse.json(
        { error: txt || 'Erro ao carregar avaliações.' },
        { status: 500 }
      );
    }
    const rows = (await res.json()) as PlatformFeedbackRow[];
    return NextResponse.json({
      feedbacks: Array.isArray(rows) ? rows : [],
      tableMissing: false,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Erro interno ao listar avaliações.',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getServerSessionUser();
  if (!user || !isAdminEmail(user.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      id?: string;
      is_approved_for_home?: boolean;
    };

    const id = (body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID da avaliação obrigatório.' }, { status: 400 });
    }

    const approve = Boolean(body.is_approved_for_home);

    const lookupRes = await supabaseAdminFetch(
      `/rest/v1/platform_feedbacks?select=id,rating,allow_public&id=eq.${encodeURIComponent(
        id
      )}&limit=1`,
      { method: 'GET' }
    );
    if (!lookupRes.ok) {
      return NextResponse.json(
        { error: 'Não foi possível consultar a avaliação.' },
        { status: 500 }
      );
    }
    const found = (await lookupRes.json()) as Array<{
      id: string;
      rating: number;
      allow_public: boolean;
    }>;
    const row = Array.isArray(found) ? found[0] : undefined;
    if (!row) {
      return NextResponse.json({ error: 'Avaliação não encontrada.' }, { status: 404 });
    }

    if (approve && (!row.allow_public || row.rating < 3)) {
      return NextResponse.json(
        {
          error:
            'Esta avaliação não pode ser publicada na página inicial (exige nota 3★+ e permissão expressa do usuário).',
        },
        { status: 400 }
      );
    }

    const patchRes = await supabaseAdminFetch(
      `/rest/v1/platform_feedbacks?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          is_approved_for_home: approve,
          updated_at: new Date().toISOString(),
        }),
      }
    );

    if (!patchRes.ok) {
      const txt = await patchRes.text().catch(() => '');
      return NextResponse.json(
        { error: txt || 'Falha ao atualizar status de exibição.' },
        { status: 500 }
      );
    }

    const updated = (await patchRes.json()) as PlatformFeedbackRow[];
    return NextResponse.json({
      ok: true,
      feedback: Array.isArray(updated) && updated[0] ? updated[0] : null,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Erro ao moderar avaliação.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getServerSessionUser();
  if (!user || !isAdminEmail(user.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  let id = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!id) {
    const body = (await req.json().catch(() => ({}))) as { id?: string };
    id = (body.id || '').trim();
  }

  if (!id) {
    return NextResponse.json({ error: 'ID da avaliação obrigatório.' }, { status: 400 });
  }

  const delRes = await supabaseAdminFetch(
    `/rest/v1/platform_feedbacks?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  if (!delRes.ok) {
    const txt = await delRes.text().catch(() => '');
    return NextResponse.json(
      { error: txt || 'Falha ao excluir avaliação.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
