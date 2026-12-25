import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoMasterPastaConfig,
  type AcervoPastaRow,
  extractDriveFolderId,
  isDriveFolderIdFilled,
  sortAcervoPastas,
} from '@/lib/acervo';
import {
  getMasterPastaConfig,
  saveMasterPastaConfig,
} from '@/lib/acervo-server';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ pastas: [], masterPasta: null });
  }

  try {
    const [res, masterPasta] = await Promise.all([
      supabaseAdminFetch(
        '/rest/v1/acervo_pastas?select=*&order=pack_slug.asc,tuning_slug.asc',
        { method: 'GET' }
      ),
      getMasterPastaConfig(),
    ]);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return NextResponse.json(
        { error: errText || 'Erro ao carregar pastas do Acervo.' },
        { status: 500 }
      );
    }
    const rows = (await res.json()) as AcervoPastaRow[];
    return NextResponse.json({
      pastas: Array.isArray(rows) ? sortAcervoPastas(rows) : [],
      masterPasta,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao consultar pastas.' },
      { status: 500 }
    );
  }
}

interface PastaUpdateInput {
  id: string;
  drive_folder_id?: string;
  drive_folder_url?: string | null;
  active?: boolean;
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
      items?: PastaUpdateInput[];
      masterPasta?: Partial<AcervoMasterPastaConfig>;
    } & Partial<PastaUpdateInput>;

    const items: PastaUpdateInput[] = Array.isArray(body.items)
      ? body.items
      : body.id
      ? [
          {
            id: body.id,
            drive_folder_id: body.drive_folder_id,
            drive_folder_url: body.drive_folder_url,
            active: body.active,
          },
        ]
      : [];

    if (items.length === 0 && !body.masterPasta) {
      return NextResponse.json(
        { error: 'Nenhuma pasta informada para atualização.' },
        { status: 400 }
      );
    }

    let savedMasterPasta: AcervoMasterPastaConfig | null = null;
    if (body.masterPasta) {
      savedMasterPasta = await saveMasterPastaConfig(
        body.masterPasta,
        adminUser.email
      );
    }

    const nowIso = new Date().toISOString();
    const errors: string[] = [];

    for (const item of items) {
      if (!item.id) continue;

      const rawIdSource = (item.drive_folder_id || '').trim() || (item.drive_folder_url || '').trim();
      const extractedId = extractDriveFolderId(rawIdSource);
      const finalFolderId = extractedId || 'PREENCHER_ID_DA_PASTA';

      const explicitUrl = (item.drive_folder_url || '').trim();
      let finalFolderUrl: string | null = explicitUrl || null;
      if (!finalFolderUrl && isDriveFolderIdFilled(finalFolderId)) {
        finalFolderUrl = `https://drive.google.com/drive/folders/${encodeURIComponent(
          finalFolderId
        )}`;
      }

      const patchRes = await supabaseAdminFetch(
        `/rest/v1/acervo_pastas?id=eq.${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            drive_folder_id: finalFolderId,
            drive_folder_url: finalFolderUrl,
            active: typeof item.active === 'boolean' ? item.active : true,
            updated_at: nowIso,
          }),
        }
      );

      if (!patchRes.ok) {
        const errText = await patchRes.text().catch(() => '');
        errors.push(`Pasta ${item.id}: ${errText || patchRes.status}`);
      }
    }

    if (errors.length > 0) {
      return NextResponse.json(
        { error: `Algumas pastas não puderam ser salvas: ${errors.join('; ')}` },
        { status: 500 }
      );
    }

    const listRes = await supabaseAdminFetch(
      '/rest/v1/acervo_pastas?select=*&order=pack_slug.asc,tuning_slug.asc',
      { method: 'GET' }
    );
    const updatedRows = listRes.ok ? ((await listRes.json()) as AcervoPastaRow[]) : [];

    const updatedMaster = savedMasterPasta || (await getMasterPastaConfig());

    return NextResponse.json({
      ok: true,
      message: `${items.length} pasta(s) salva(s) com sucesso!${savedMasterPasta ? ' Pasta única do Master atualizada.' : ''}`,
      pastas: Array.isArray(updatedRows) ? sortAcervoPastas(updatedRows) : [],
      masterPasta: updatedMaster,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao salvar pastas do Acervo.' },
      { status: 500 }
    );
  }
}
