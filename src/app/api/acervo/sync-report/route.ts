import { NextRequest, NextResponse } from 'next/server';
import { verifyAppsScriptSecretHeader } from '@/lib/acervo-server';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SyncReportResultItem {
  action?: string;
  email?: string;
  folderId?: string;
  result?: string;
  details?: string | null;
}

interface SyncReportGroup {
  assinaturaId?: string;
  subscriptionStatus?: string;
  results?: SyncReportResultItem[];
}

export async function POST(req: NextRequest) {
  const auth = verifyAppsScriptSecretHeader(req.headers);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase não configurado no servidor.' },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      reports?: SyncReportGroup[];
    };

    const reports = Array.isArray(body.reports) ? body.reports : [];
    const nowIso = new Date().toISOString();

    const logRows: Array<{
      assinatura_id: string | null;
      action: 'grant' | 'revoke';
      google_drive_email: string;
      drive_folder_id: string;
      result: 'ok' | 'skipped_whitelist' | 'error';
      details: string | null;
      created_at: string;
    }> = [];

    let processed = 0;

    for (const report of reports) {
      const assinaturaId = (report.assinaturaId || '').trim();
      if (!assinaturaId) continue;

      const results = Array.isArray(report.results) ? report.results : [];
      const errors: string[] = [];

      for (const r of results) {
        const action = r.action === 'revoke' ? 'revoke' : r.action === 'grant' ? 'grant' : null;
        const result =
          r.result === 'ok' || r.result === 'skipped_whitelist' || r.result === 'error'
            ? r.result
            : null;
        const email = (r.email || '').trim().toLowerCase();
        const folderId = (r.folderId || '').trim();

        if (!action || !result || !email || !folderId) continue;

        const detailsText =
          typeof r.details === 'string' && r.details.trim()
            ? r.details.trim().slice(0, 500)
            : null;

        logRows.push({
          assinatura_id: assinaturaId,
          action,
          google_drive_email: email,
          drive_folder_id: folderId,
          result,
          details: detailsText,
          created_at: nowIso,
        });

        if (result === 'error') {
          errors.push(
            `${action} ${email} (${folderId.slice(0, 8)}...): ${detailsText || 'erro desconhecido'}`
          );
        }
      }

      if (errors.length > 0) {
        const errorSummary = errors.join(' | ').slice(0, 500);
        await supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(assinaturaId)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              drive_sync_status: 'error',
              drive_sync_error: errorSummary,
              drive_synced_at: nowIso,
              updated_at: nowIso,
            }),
          }
        );
      } else {
        let subStatus = (report.subscriptionStatus || '').trim().toLowerCase();
        if (!subStatus) {
          const checkRes = await supabaseAdminFetch(
            `/rest/v1/assinaturas_acervo?select=status&id=eq.${encodeURIComponent(
              assinaturaId
            )}&limit=1`,
            { method: 'GET' }
          ).catch(() => null);
          if (checkRes && checkRes.ok) {
            const rows = (await checkRes.json()) as Array<{ status?: string }>;
            subStatus = (rows[0]?.status || '').toLowerCase();
          }
        }

        const nextSyncStatus =
          subStatus === 'expired' || subStatus === 'revoked' ? 'revoked' : 'synced';

        await supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(assinaturaId)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              drive_sync_status: nextSyncStatus,
              drive_sync_error: null,
              drive_synced_at: nowIso,
              previous_google_drive_email: null,
              previous_pack: null,
              previous_tuning: null,
              updated_at: nowIso,
            }),
          }
        );
      }

      processed += 1;
    }

    if (logRows.length > 0) {
      const logRes = await supabaseAdminFetch('/rest/v1/acervo_drive_sync_logs', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(logRows),
      });
      if (!logRes.ok) {
        const errTxt = await logRes.text().catch(() => '');
        console.error('[Acervo Sync Report] Falha ao gravar logs:', errTxt);
      }
    }

    return NextResponse.json({
      ok: true,
      processed,
      logged: logRows.length,
    });
  } catch (err: unknown) {
    console.error('[Acervo Sync Report] Erro:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao registrar relatório de sincronização.',
      },
      { status: 500 }
    );
  }
}
