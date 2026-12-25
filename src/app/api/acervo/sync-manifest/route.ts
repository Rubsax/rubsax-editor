import { NextRequest, NextResponse } from 'next/server';
import {
  type AcervoPastaRow,
  type AcervoSelectedPackSlug,
  type AcervoTuningSlug,
  type AssinaturaAcervoWithPlan,
  isAcervoSubscriptionEntitled,
} from '@/lib/acervo';
import {
  type SyncFolderTarget,
  getMasterPastaConfig,
  getPlanSlugForSub,
  inferPlanSlugFromSelection,
  resolveSyncFolderTargets,
  verifyAppsScriptSecretHeader,
} from '@/lib/acervo-server';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ManifestOperationReason =
  | 'active_subscription'
  | 'expired_subscription'
  | 'email_changed'
  | 'selection_changed';

interface ManifestOperation {
  action: 'grant' | 'revoke';
  email: string;
  folderId: string;
  folderLabel: string;
  reason: ManifestOperationReason;
}

interface ManifestItem {
  assinaturaId: string;
  subscriptionStatus: 'active' | 'past_due' | 'expired' | 'revoked';
  operations: ManifestOperation[];
}

export async function GET(req: NextRequest) {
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

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') || '25');
  const limit = Math.max(1, Math.min(30, Number.isFinite(rawLimit) ? Math.round(rawLimit) : 25));

  try {
    const [pastasRes, masterPasta, grantCandidatesRes, revokeCandidatesRes, allEntitledRes] =
      await Promise.all([
        supabaseAdminFetch(
          '/rest/v1/acervo_pastas?select=*&active=eq.true',
          { method: 'GET' }
        ),
        getMasterPastaConfig(),
        supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&status=in.(active,past_due)&drive_sync_status=in.(pending,error)&order=updated_at.asc&limit=${limit}`,
          { method: 'GET' }
        ),
        supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&status=in.(expired,revoked)&drive_sync_status=neq.revoked&order=updated_at.asc&limit=${limit}`,
          { method: 'GET' }
        ),
        supabaseAdminFetch(
          '/rest/v1/assinaturas_acervo?select=id,status,selected_pack,selected_tuning,google_drive_email,current_period_end,grace_until,plan:acervo_planos(slug)&status=in.(active,past_due,canceled)&limit=2000',
          { method: 'GET' }
        ),
      ]);

    const allPastas = pastasRes.ok ? ((await pastasRes.json()) as AcervoPastaRow[]) : [];
    const grantCandidates = grantCandidatesRes.ok
      ? ((await grantCandidatesRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const revokeCandidates = revokeCandidatesRes.ok
      ? ((await revokeCandidatesRes.json()) as AssinaturaAcervoWithPlan[])
      : [];
    const allEntitledRows = allEntitledRes.ok
      ? ((await allEntitledRes.json()) as AssinaturaAcervoWithPlan[])
      : [];

    const nowMs = Date.now();

    // Mapa de proteção: e-mail -> conjunto de folderIds cobertos por OUTRA assinatura ativa/past_due/canceled válida
    const entitledFoldersByEmail = new Map<string, Set<string>>();
    for (const row of allEntitledRows) {
      if (!isAcervoSubscriptionEntitled(row, nowMs)) continue;
      const email = (row.google_drive_email || '').trim().toLowerCase();
      if (!email) continue;
      const folders = resolveSyncFolderTargets(
        getPlanSlugForSub(row),
        row.selected_pack,
        row.selected_tuning,
        allPastas,
        masterPasta
      );
      if (folders.length === 0) continue;
      let set = entitledFoldersByEmail.get(email);
      if (!set) {
        set = new Set<string>();
        entitledFoldersByEmail.set(email, set);
      }
      for (const f of folders) {
        set.add(f.folderId);
      }
    }

    const canSafelyRevoke = (email: string, folderId: string): boolean => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !folderId) return false;
      const set = entitledFoldersByEmail.get(normalized);
      return !set || !set.has(folderId);
    };

    const mergeFolders = (a: SyncFolderTarget[], b: SyncFolderTarget[]): SyncFolderTarget[] => {
      const map = new Map<string, SyncFolderTarget>();
      for (const f of [...a, ...b]) {
        if (!map.has(f.folderId)) map.set(f.folderId, f);
      }
      return Array.from(map.values());
    };

    const items: ManifestItem[] = [];
    const autoClearedRevokedIds: string[] = [];

    // 1. Ações de GRANT (e eventuais revokes por troca de e-mail ou pacote/afinação)
    for (const sub of grantCandidates) {
      if (items.length >= limit) break;
      if (!isAcervoSubscriptionEntitled(sub, nowMs)) continue;

      const currentEmail = (sub.google_drive_email || '').trim().toLowerCase();
      const prevEmail = (sub.previous_google_drive_email || '').trim().toLowerCase();
      if (!currentEmail) continue;

      const currentFolders = resolveSyncFolderTargets(
        getPlanSlugForSub(sub),
        sub.selected_pack,
        sub.selected_tuning,
        allPastas,
        masterPasta
      );

      const hasPrevSelection = Boolean(sub.previous_pack || sub.previous_tuning);
      const prevPack = (sub.previous_pack || sub.selected_pack) as AcervoSelectedPackSlug;
      const prevTuning = (sub.previous_tuning || sub.selected_tuning) as AcervoTuningSlug;
      const prevFolders = hasPrevSelection
        ? resolveSyncFolderTargets(
            inferPlanSlugFromSelection(prevPack, prevTuning),
            prevPack,
            prevTuning,
            allPastas,
            masterPasta
          )
        : [];

      const opMap = new Map<string, ManifestOperation>();
      const pushOp = (op: ManifestOperation) => {
        const key = `${op.action}:${op.email}:${op.folderId}`;
        if (!opMap.has(key)) opMap.set(key, op);
      };

      for (const folder of currentFolders) {
        pushOp({
          action: 'grant',
          email: currentEmail,
          folderId: folder.folderId,
          folderLabel: folder.folderLabel,
          reason: 'active_subscription',
        });
      }

      if (prevEmail && prevEmail !== currentEmail) {
        for (const folder of mergeFolders(currentFolders, prevFolders)) {
          if (canSafelyRevoke(prevEmail, folder.folderId)) {
            pushOp({
              action: 'revoke',
              email: prevEmail,
              folderId: folder.folderId,
              folderLabel: folder.folderLabel,
              reason: 'email_changed',
            });
          }
        }
      }

      if (hasPrevSelection) {
        const currentIds = new Set(currentFolders.map((f) => f.folderId));
        for (const folder of prevFolders) {
          if (!currentIds.has(folder.folderId) && canSafelyRevoke(currentEmail, folder.folderId)) {
            pushOp({
              action: 'revoke',
              email: currentEmail,
              folderId: folder.folderId,
              folderLabel: folder.folderLabel,
              reason: 'selection_changed',
            });
          }
        }
      }

      const operations = Array.from(opMap.values());
      if (operations.length > 0) {
        items.push({
          assinaturaId: sub.id,
          subscriptionStatus: sub.status === 'past_due' ? 'past_due' : 'active',
          operations,
        });
      }
    }

    // 2. Ações de REVOKE para assinaturas expired / revoked
    for (const sub of revokeCandidates) {
      if (items.length >= limit) break;

      const currentEmail = (sub.google_drive_email || '').trim().toLowerCase();
      const prevEmail = (sub.previous_google_drive_email || '').trim().toLowerCase();

      const currentFolders = resolveSyncFolderTargets(
        getPlanSlugForSub(sub),
        sub.selected_pack,
        sub.selected_tuning,
        allPastas,
        masterPasta
      );

      const hasPrevSelection = Boolean(sub.previous_pack || sub.previous_tuning);
      const prevPack = (sub.previous_pack || sub.selected_pack) as AcervoSelectedPackSlug;
      const prevTuning = (sub.previous_tuning || sub.selected_tuning) as AcervoTuningSlug;
      const prevFolders = hasPrevSelection
        ? resolveSyncFolderTargets(
            inferPlanSlugFromSelection(prevPack, prevTuning),
            prevPack,
            prevTuning,
            allPastas,
            masterPasta
          )
        : [];

      const allTargetFolders = mergeFolders(currentFolders, prevFolders);
      const opMap = new Map<string, ManifestOperation>();
      const pushOp = (op: ManifestOperation) => {
        const key = `${op.action}:${op.email}:${op.folderId}`;
        if (!opMap.has(key)) opMap.set(key, op);
      };

      for (const folder of allTargetFolders) {
        if (currentEmail && canSafelyRevoke(currentEmail, folder.folderId)) {
          pushOp({
            action: 'revoke',
            email: currentEmail,
            folderId: folder.folderId,
            folderLabel: folder.folderLabel,
            reason: 'expired_subscription',
          });
        }
        if (
          prevEmail &&
          prevEmail !== currentEmail &&
          canSafelyRevoke(prevEmail, folder.folderId)
        ) {
          pushOp({
            action: 'revoke',
            email: prevEmail,
            folderId: folder.folderId,
            folderLabel: folder.folderLabel,
            reason: 'expired_subscription',
          });
        }
      }

      const operations = Array.from(opMap.values());
      if (operations.length > 0) {
        items.push({
          assinaturaId: sub.id,
          subscriptionStatus: sub.status === 'revoked' ? 'revoked' : 'expired',
          operations,
        });
      } else if (allTargetFolders.length > 0) {
        // Todos os revokes foram suprimidos porque o mesmo e-mail possui outra assinatura ativa para a mesma pasta
        autoClearedRevokedIds.push(sub.id);
      }
    }

    if (autoClearedRevokedIds.length > 0) {
      const nowIso = new Date().toISOString();
      for (const id of autoClearedRevokedIds) {
        void supabaseAdminFetch(
          `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              drive_sync_status: 'revoked',
              drive_sync_error: null,
              drive_synced_at: nowIso,
              previous_google_drive_email: null,
              previous_pack: null,
              previous_tuning: null,
              updated_at: nowIso,
            }),
          }
        ).catch(() => {});
      }
    }

    return NextResponse.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      items,
    });
  } catch (err: unknown) {
    console.error('[Acervo Sync Manifest] Erro:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao gerar manifesto de sincronização.',
      },
      { status: 500 }
    );
  }
}
