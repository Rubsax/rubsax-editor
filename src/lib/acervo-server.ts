import crypto from 'crypto';
import {
  type AcervoMasterPastaConfig,
  type AcervoPastaRow,
  type AcervoPlanSlug,
  type AcervoSelectedPackSlug,
  type AcervoTuningSlug,
  type AssinaturaAcervoWithPlan,
  type AuthorizedAcervoFolder,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  extractDriveFolderId,
  getAnnualPriceCents,
  getBillingCycleFromNotes,
  isAcervoSubscriptionEntitled,
  isDriveFolderIdFilled,
  isValidPlanSlug,
  resolveAuthorizedFolderRows,
  resolveAuthorizedFolders,
} from './acervo';
import {
  sendAcervoAdminSaleAlertEmail,
  sendAcervoPastDueEmail,
  sendAcervoWelcomeOrRenewalEmail,
} from './acervo-emails';
import {
  type MpOrderResponse,
  type MpPreapprovalResponse,
  cancelPreapproval,
  isMpOrderPaid,
  isMpOrderRefundedOrCancelled,
  persistPaymentFeesBestEffort,
} from './mercadopago';
import { getAppSettings } from './settings';
import { isSupabaseConfigured, supabaseAdminFetch } from './supabase/admin';

export const ACERVO_CARD_EXT_PREFIX = 'acervo_card_';
export const ACERVO_PIX_EXT_PREFIX = 'acervo_pix_';
export const MASTER_PASTA_SETTING_KEY = 'acervo_master_pasta';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const MASTER_CACHE_TTL_MS = 60 * 1000;

export const DEFAULT_MASTER_PASTA_CONFIG: AcervoMasterPastaConfig = {
  label: 'Biblioteca Master — Acervo Completo',
  drive_folder_id: 'PREENCHER_ID_DA_PASTA',
  drive_folder_url: null,
  active: true,
};

let masterPastaCache: { data: AcervoMasterPastaConfig; expiresAt: number } | null = null;

export function invalidateMasterPastaCache(): void {
  masterPastaCache = null;
}

export function buildAcervoCardExternalRef(assinaturaId: string): string {
  return `${ACERVO_CARD_EXT_PREFIX}${assinaturaId}`;
}

export function buildAcervoPixExternalRef(assinaturaId: string): string {
  return `${ACERVO_PIX_EXT_PREFIX}${assinaturaId}`;
}

export function isAcervoCardExternalRef(rawRef: string | null | undefined): boolean {
  const trimmed = (rawRef || '').trim();
  return trimmed.startsWith('acervo_card_') || trimmed.startsWith('acervo_card:');
}

export function isAcervoPixExternalRef(rawRef: string | null | undefined): boolean {
  const trimmed = (rawRef || '').trim();
  return trimmed.startsWith('acervo_pix_') || trimmed.startsWith('acervo_pix:');
}

export function parseAcervoExternalRef(
  rawRef: string | null | undefined
): { kind: 'card' | 'pix'; assinaturaId: string } | null {
  const trimmed = (rawRef || '').trim();
  if (trimmed.startsWith('acervo_card_') || trimmed.startsWith('acervo_card:')) {
    const id = trimmed.slice('acervo_card_'.length).trim();
    if (UUID_REGEX.test(id)) return { kind: 'card', assinaturaId: id };
  }
  if (trimmed.startsWith('acervo_pix_') || trimmed.startsWith('acervo_pix:')) {
    const id = trimmed.slice('acervo_pix_'.length).trim();
    if (UUID_REGEX.test(id)) return { kind: 'pix', assinaturaId: id };
  }
  return null;
}

export function getPlanSlugForSub(sub: AssinaturaAcervoWithPlan): AcervoPlanSlug {
  if (isValidPlanSlug(sub.plan?.slug)) return sub.plan.slug;
  if (sub.selected_pack === 'master') return 'master';
  if (sub.selected_tuning === 'completo') return 'completo';
  return 'essencial';
}

export function getPlanNameForSub(sub: AssinaturaAcervoWithPlan): string {
  if (sub.plan?.name) return sub.plan.name;
  const slug = getPlanSlugForSub(sub);
  return (
    DEFAULT_ACERVO_PLANS_FALLBACK.find((p) => p.slug === slug)?.name || 'Acervo Rubsax'
  );
}

function sanitizeMasterPastaValue(raw: unknown): AcervoMasterPastaConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MASTER_PASTA_CONFIG };
  const val = raw as Record<string, unknown>;
  const rawId = typeof val.drive_folder_id === 'string' ? val.drive_folder_id.trim() : '';
  const extracted = extractDriveFolderId(rawId);
  const finalId = extracted || 'PREENCHER_ID_DA_PASTA';
  const explicitUrl =
    typeof val.drive_folder_url === 'string' && val.drive_folder_url.trim()
      ? val.drive_folder_url.trim()
      : null;
  const finalUrl =
    explicitUrl ||
    (isDriveFolderIdFilled(finalId)
      ? `https://drive.google.com/drive/folders/${encodeURIComponent(finalId)}`
      : null);

  return {
    label:
      typeof val.label === 'string' && val.label.trim()
        ? val.label.trim()
        : DEFAULT_MASTER_PASTA_CONFIG.label,
    drive_folder_id: finalId,
    drive_folder_url: finalUrl,
    active: typeof val.active === 'boolean' ? val.active : true,
  };
}

export async function getMasterPastaConfig(): Promise<AcervoMasterPastaConfig> {
  const now = Date.now();
  if (masterPastaCache && masterPastaCache.expiresAt > now) {
    return masterPastaCache.data;
  }

  if (!isSupabaseConfigured()) {
    return DEFAULT_MASTER_PASTA_CONFIG;
  }

  try {
    const res = await supabaseAdminFetch(
      `/rest/v1/app_settings?select=value&key=eq.${encodeURIComponent(
        MASTER_PASTA_SETTING_KEY
      )}&limit=1`,
      { method: 'GET' }
    );
    if (!res.ok) return masterPastaCache?.data || DEFAULT_MASTER_PASTA_CONFIG;
    const rows = (await res.json()) as Array<{ value: unknown }>;
    const data =
      Array.isArray(rows) && rows[0]?.value
        ? sanitizeMasterPastaValue(rows[0].value)
        : DEFAULT_MASTER_PASTA_CONFIG;
    masterPastaCache = {
      data,
      expiresAt: Date.now() + MASTER_CACHE_TTL_MS,
    };
    return data;
  } catch {
    return masterPastaCache?.data || DEFAULT_MASTER_PASTA_CONFIG;
  }
}

export async function saveMasterPastaConfig(
  input: Partial<AcervoMasterPastaConfig>,
  updatedByEmail: string
): Promise<AcervoMasterPastaConfig> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase não configurado no servidor.');
  }

  const current = await getMasterPastaConfig();
  const sanitized = sanitizeMasterPastaValue({
    label: input.label ?? current.label,
    drive_folder_id:
      input.drive_folder_id ?? input.drive_folder_url ?? current.drive_folder_id,
    drive_folder_url:
      input.drive_folder_url !== undefined
        ? input.drive_folder_url
        : current.drive_folder_url,
    active: typeof input.active === 'boolean' ? input.active : current.active,
  });

  const nowIso = new Date().toISOString();
  const res = await supabaseAdminFetch('/rest/v1/app_settings?on_conflict=key', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify([
      {
        key: MASTER_PASTA_SETTING_KEY,
        value: sanitized,
        description:
          'Pasta única raiz do Google Drive para o plano Master (restrita a service_role)',
        updated_at: nowIso,
        updated_by: updatedByEmail,
      },
    ]),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Falha ao salvar pasta única do plano Master: ${errText || res.status}`
    );
  }

  invalidateMasterPastaCache();
  masterPastaCache = {
    data: sanitized,
    expiresAt: Date.now() + MASTER_CACHE_TTL_MS,
  };
  return sanitized;
}

export async function resolveAuthorizedFoldersForSubscriptionServer(
  sub: AssinaturaAcervoWithPlan
): Promise<AuthorizedAcervoFolder[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    const [pastasRes, masterPasta] = await Promise.all([
      supabaseAdminFetch(
        '/rest/v1/acervo_pastas?select=id,pack_slug,tuning_slug,label,drive_folder_id,drive_folder_url,active&active=eq.true',
        { method: 'GET' }
      ).catch(() => null),
      getMasterPastaConfig(),
    ]);

    const pastasRows =
      pastasRes && pastasRes.ok ? ((await pastasRes.json()) as AcervoPastaRow[]) : [];

    return resolveAuthorizedFolders(
      getPlanSlugForSub(sub),
      sub.selected_pack,
      sub.selected_tuning,
      Array.isArray(pastasRows) ? pastasRows : [],
      masterPasta
    );
  } catch {
    return [];
  }
}

export async function resolveNotificationRecipientsForUser(
  userId: string,
  googleDriveEmail?: string | null
): Promise<{ emails: string[]; fullName: string | null }> {
  let profileEmail = '';
  let fullName: string | null = null;

  if (isSupabaseConfigured() && userId) {
    try {
      const res = await supabaseAdminFetch(
        `/rest/v1/profiles?select=email,full_name&id=eq.${encodeURIComponent(
          userId
        )}&limit=1`,
        { method: 'GET' }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          email?: string | null;
          full_name?: string | null;
        }>;
        if (rows[0]) {
          profileEmail = (rows[0].email || '').trim().toLowerCase();
          fullName = rows[0].full_name || null;
        }
      }
    } catch {
      // Silencioso — fallback para googleDriveEmail
    }
  }

  const emails = Array.from(
    new Set(
      [profileEmail, (googleDriveEmail || '').trim().toLowerCase()].filter((e) =>
        e.includes('@')
      )
    )
  );

  return { emails, fullName };
}

export interface AppsScriptEnvStatus {
  hasSyncUrl: boolean;
  hasSyncSecret: boolean;
}

export function getAppsScriptEnvStatus(): AppsScriptEnvStatus {
  return {
    hasSyncUrl: Boolean((process.env.APPS_SCRIPT_SYNC_URL || '').trim()),
    hasSyncSecret: Boolean((process.env.APPS_SCRIPT_SECRET || '').trim()),
  };
}

export function verifyAppsScriptSecretHeader(
  headers: Headers
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const configured = (process.env.APPS_SCRIPT_SECRET || '').trim();
  if (!configured) {
    return {
      ok: false,
      status: 503,
      error: 'APPS_SCRIPT_SECRET não configurado no servidor.',
    };
  }

  const provided = (headers.get('x-sync-secret') || '').trim();
  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: 'Header x-sync-secret ausente.',
    };
  }

  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      status: 401,
      error: 'Header x-sync-secret inválido.',
    };
  }

  return { ok: true };
}

export function inferPlanSlugFromSelection(
  pack?: string | null,
  tuning?: string | null
): AcervoPlanSlug {
  const p = (pack || '').trim().toLowerCase();
  const t = (tuning || '').trim().toLowerCase();
  if (p === 'master') return 'master';
  if (t === 'completo') return 'completo';
  return 'essencial';
}

export interface SyncFolderTarget {
  folderId: string;
  folderLabel: string;
}

/**
 * Resolve apenas pastas ativas com `drive_folder_id` real preenchido (nunca vazio nem placeholder).
 */
export function resolveSyncFolderTargets(
  planSlug: AcervoPlanSlug,
  selectedPack: AcervoSelectedPackSlug,
  selectedTuning: AcervoTuningSlug,
  allPastas: AcervoPastaRow[],
  masterPasta?: AcervoMasterPastaConfig | null
): SyncFolderTarget[] {
  if (
    (planSlug === 'master' || selectedPack === 'master') &&
    masterPasta &&
    masterPasta.active &&
    isDriveFolderIdFilled(masterPasta.drive_folder_id)
  ) {
    return [
      {
        folderId: masterPasta.drive_folder_id.trim(),
        folderLabel: masterPasta.label || 'Biblioteca Master — Acervo Completo',
      },
    ];
  }

  const rows = resolveAuthorizedFolderRows(
    planSlug,
    selectedPack,
    selectedTuning,
    allPastas
  );

  const unique = new Map<string, SyncFolderTarget>();
  for (const row of rows) {
    if (!row.active || !isDriveFolderIdFilled(row.drive_folder_id)) continue;
    const folderId = row.drive_folder_id.trim();
    if (!unique.has(folderId)) {
      unique.set(folderId, {
        folderId,
        folderLabel: row.label,
      });
    }
  }

  return Array.from(unique.values());
}

/**
 * Disparo assíncrono best-effort para o Web App do Google Apps Script (Etapa 3).
 * Envia o segredo no corpo JSON pois Apps Script doPost não expõe headers customizados.
 * Segue redirects 302 do Google Apps Script com `redirect: 'follow'`.
 */
export async function triggerAppsScriptSyncBestEffort(
  source: string
): Promise<void> {
  const url = (process.env.APPS_SCRIPT_SYNC_URL || '').trim();
  const secret = (process.env.APPS_SCRIPT_SECRET || '').trim();
  if (!url || !secret) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        secret,
        source,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (err) {
    console.warn(
      '[Acervo Sync Hook] Aviso best-effort ao Apps Script falhou (não bloqueante):',
      err instanceof Error ? err.message : err
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function triggerAppsScriptSyncInteractive(source: string): Promise<{
  ok: boolean;
  configured: boolean;
  httpStatus?: number;
  summary: string;
  raw?: unknown;
}> {
  const url = (process.env.APPS_SCRIPT_SYNC_URL || '').trim();
  const secret = (process.env.APPS_SCRIPT_SECRET || '').trim();
  if (!url || !secret) {
    return {
      ok: false,
      configured: false,
      summary:
        'APPS_SCRIPT_SYNC_URL e/ou APPS_SCRIPT_SECRET ainda não estão configuradas no servidor (Coolify).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        secret,
        source,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });

    const text = await res.text().catch(() => '');
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text ? text.slice(0, 300) : null;
    }

    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        httpStatus: res.status,
        summary: `O Web App do Apps Script respondeu HTTP ${res.status}.`,
        raw: parsed,
      };
    }

    return {
      ok: true,
      configured: true,
      httpStatus: res.status,
      summary: 'Sincronização acionada com sucesso no Google Apps Script!',
      raw: parsed,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      configured: true,
      summary:
        err instanceof Error
          ? `Falha ao chamar o Apps Script: ${err.message}`
          : 'Falha ao chamar o Google Apps Script.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function claimAcervoPaymentEvent(params: {
  provider: string;
  externalEventId: string;
  eventType: string;
  mpResourceId?: string | null;
  assinaturaId?: string | null;
  payloadHash?: string | null;
  status?: 'processed' | 'ignored' | 'error';
  errorMessage?: string | null;
}): Promise<{ claimed: boolean; duplicate: boolean }> {
  if (!isSupabaseConfigured()) {
    return { claimed: false, duplicate: false };
  }

  try {
    const res = await supabaseAdminFetch('/rest/v1/eventos_pagamento_acervo', {
      method: 'POST',
      headers: {
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        provider: params.provider,
        external_event_id: params.externalEventId,
        event_type: params.eventType,
        mp_resource_id: params.mpResourceId || null,
        assinatura_id: params.assinaturaId || null,
        payload_hash: params.payloadHash || null,
        status: params.status || 'processed',
        error_message: params.errorMessage || null,
        processed_at: new Date().toISOString(),
      }),
    });

    if (res.ok) {
      return { claimed: true, duplicate: false };
    }

    const errText = await res.text().catch(() => '');
    if (
      res.status === 409 ||
      errText.includes('23505') ||
      errText.toLowerCase().includes('duplicate')
    ) {
      return { claimed: false, duplicate: true };
    }

    console.error(
      `[Acervo Events] Falha ao gravar evento ${params.externalEventId} (HTTP ${res.status}):`,
      errText
    );
    return { claimed: false, duplicate: false };
  } catch (err) {
    console.error('[Acervo Events] Erro ao gravar idempotência:', err);
    return { claimed: false, duplicate: false };
  }
}

export async function fetchAcervoSubscriptionById(
  assinaturaId: string
): Promise<AssinaturaAcervoWithPlan | null> {
  if (!isSupabaseConfigured() || !UUID_REGEX.test(assinaturaId)) return null;
  try {
    const res = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&id=eq.${encodeURIComponent(
        assinaturaId
      )}&limit=1`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as AssinaturaAcervoWithPlan[];
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  }
}

export async function findAcervoSubscriptionByOrderId(
  orderId: string
): Promise<AssinaturaAcervoWithPlan | null> {
  if (!isSupabaseConfigured() || !orderId) return null;
  try {
    const res = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&mp_last_order_id=eq.${encodeURIComponent(
        orderId
      )}&limit=1`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as AssinaturaAcervoWithPlan[];
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  }
}

export async function findAcervoSubscriptionByPreapprovalId(
  preapprovalId: string
): Promise<AssinaturaAcervoWithPlan | null> {
  if (!isSupabaseConfigured() || !preapprovalId) return null;
  try {
    const res = await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&mp_preapproval_id=eq.${encodeURIComponent(
        preapprovalId
      )}&limit=1`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as AssinaturaAcervoWithPlan[];
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  }
}

export async function hasAcervoSubscriptionByPreapprovalId(
  preapprovalId: string
): Promise<boolean> {
  const found = await findAcervoSubscriptionByPreapprovalId(preapprovalId);
  return Boolean(found);
}

/**
 * Ativa ou renova uma assinatura do Acervo com Upgrade/Downgrade seguro
 * (cancela recorrência antiga no Mercado Pago e marca assinatura anterior como `revoked`).
 */
export async function activateOrRenewAcervoSubscription(params: {
  assinaturaId: string;
  mpPreapprovalId?: string | null;
  mpOrderId?: string | null;
  nextPeriodEndOverride?: string | null;
  isRenewal?: boolean;
}): Promise<AssinaturaAcervoWithPlan | null> {
  const sub = await fetchAcervoSubscriptionById(params.assinaturaId);
  if (!sub) return null;

  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const effectivePreapprovalId = params.mpPreapprovalId || sub.mp_preapproval_id || null;
  const effectiveOrderId = params.mpOrderId || sub.mp_last_order_id || null;

  // Buscar outras assinaturas vigentes do mesmo usuário (para renovação Pix ou Upgrade/Downgrade)
  const othersRes = await supabaseAdminFetch(
    `/rest/v1/assinaturas_acervo?select=*,plan:acervo_planos(*)&user_id=eq.${encodeURIComponent(
      sub.user_id
    )}&id=neq.${encodeURIComponent(sub.id)}&status=in.(active,past_due,canceled)`,
    { method: 'GET' }
  ).catch(() => null);

  const otherSubs =
    othersRes && othersRes.ok
      ? ((await othersRes.json()) as AssinaturaAcervoWithPlan[])
      : [];

  const billingCycle = getBillingCycleFromNotes(sub.notes);
  const periodDays = billingCycle === 'annual' ? 365 : 30;
  const minOverrideDays = billingCycle === 'annual' ? 300 : 20;
  let targetEndMs = nowMs + periodDays * DAY_MS;

  if (params.nextPeriodEndOverride) {
    const parsedOverride = new Date(params.nextPeriodEndOverride).getTime();
    if (Number.isFinite(parsedOverride) && parsedOverride > nowMs + minOverrideDays * DAY_MS) {
      targetEndMs = parsedOverride;
    }
  } else if (sub.payment_method === 'pix_30d') {
    // Em renovação Pix do mesmo plano com dias restantes, soma +30/+365 dias para não prejudicar o assinante
    const samePlanActive = otherSubs.find(
      (o) =>
        o.plan_id === sub.plan_id &&
        (o.status === 'active' || o.status === 'canceled') &&
        o.current_period_end &&
        new Date(o.current_period_end).getTime() > nowMs
    );
    if (samePlanActive?.current_period_end) {
      targetEndMs = new Date(samePlanActive.current_period_end).getTime() + periodDays * DAY_MS;
    } else if (
      sub.current_period_end &&
      new Date(sub.current_period_end).getTime() > nowMs &&
      params.isRenewal
    ) {
      targetEndMs = new Date(sub.current_period_end).getTime() + periodDays * DAY_MS;
    }
  } else if (
    params.isRenewal &&
    sub.current_period_end &&
    new Date(sub.current_period_end).getTime() > nowMs
  ) {
    targetEndMs = new Date(sub.current_period_end).getTime() + periodDays * DAY_MS;
  }

  const targetEndIso = new Date(targetEndMs).toISOString();
  const isInitialActivation = !params.isRenewal && sub.status === 'pending_payment';
  const patchUrl = isInitialActivation
    ? `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(
        sub.id
      )}&status=eq.pending_payment`
    : `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(sub.id)}`;

  const patchRes = await supabaseAdminFetch(patchUrl, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      status: 'active',
      current_period_start: nowIso,
      current_period_end: targetEndIso,
      grace_until: null,
      canceled_at: null,
      mp_preapproval_id: effectivePreapprovalId,
      mp_last_order_id: effectiveOrderId,
      drive_sync_status: 'pending',
      drive_sync_error: null,
      updated_at: nowIso,
    }),
  });

  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    throw new Error(`Falha ao ativar assinatura ${sub.id}: ${errText || patchRes.status}`);
  }

  const updatedRows = (await patchRes.json()) as AssinaturaAcervoWithPlan[];
  if (
    isInitialActivation &&
    (!Array.isArray(updatedRows) || updatedRows.length === 0)
  ) {
    console.log(
      `[Acervo Activate] Ativação concorrente ignorada para ${sub.id} (já processada por outro webhook).`
    );
    return fetchAcervoSubscriptionById(sub.id);
  }

  const updatedSub: AssinaturaAcervoWithPlan = {
    ...(updatedRows[0] || sub),
    plan: sub.plan,
  };

  // Upgrade / Downgrade seguro: cancela preapproval anterior no MP e marca linha antiga como revoked
  for (const oldSub of otherSubs) {
    if (oldSub.mp_preapproval_id && oldSub.mp_preapproval_id !== effectivePreapprovalId) {
      try {
        await cancelPreapproval(oldSub.mp_preapproval_id);
        console.log(
          `[Acervo Upgrade] Preapproval anterior ${oldSub.mp_preapproval_id} cancelado no MP (substituído por ${sub.id}).`
        );
      } catch (err) {
        console.warn(
          `[Acervo Upgrade] Não foi possível cancelar preapproval anterior ${oldSub.mp_preapproval_id}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    await supabaseAdminFetch(
      `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(oldSub.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'revoked',
          drive_sync_status: 'pending',
          notes: `Substituída automaticamente pela assinatura ${sub.id} em ${nowIso}`,
          updated_at: nowIso,
        }),
      }
    ).catch(() => {});

    console.log(
      `[Acervo Upgrade] Assinatura anterior ${oldSub.id} marcada como revoked (nova=${sub.id}).`
    );
  }

  // Side effects best-effort (não travam nem derrubam o webhook)
  const effectiveIsRenewal =
    Boolean(params.isRenewal) || otherSubs.some((o) => o.plan_id === sub.plan_id);
  void (async () => {
    const spDateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    const emailEventId = effectiveIsRenewal
      ? `acervo_renewal_email:${updatedSub.id}:${spDateKey}`
      : `acervo_welcome_email:${updatedSub.id}`;
    const adminAlertEventId = effectiveIsRenewal
      ? `acervo_admin_renewal_alert:${updatedSub.id}:${spDateKey}`
      : `acervo_admin_sale_alert:${updatedSub.id}`;

    const [emailClaim, adminAlertClaim, recipientInfo, authorizedFolders] =
      await Promise.all([
        isSupabaseConfigured()
          ? claimAcervoPaymentEvent({
              provider: 'internal_email',
              externalEventId: emailEventId,
              eventType: effectiveIsRenewal ? 'email.renewal' : 'email.welcome',
              mpResourceId: updatedSub.id,
              assinaturaId: updatedSub.id,
              status: 'processed',
            })
          : Promise.resolve({ claimed: false, duplicate: false }),
        isSupabaseConfigured()
          ? claimAcervoPaymentEvent({
              provider: 'internal_admin_alert',
              externalEventId: adminAlertEventId,
              eventType: effectiveIsRenewal
                ? 'admin_alert.renewal'
                : 'admin_alert.sale',
              mpResourceId: updatedSub.id,
              assinaturaId: updatedSub.id,
              status: 'processed',
            })
          : Promise.resolve({ claimed: false, duplicate: false }),
        resolveNotificationRecipientsForUser(
          updatedSub.user_id,
          updatedSub.google_drive_email
        ),
        resolveAuthorizedFoldersForSubscriptionServer(updatedSub),
      ]);

    const tasks: Promise<unknown>[] = [
      triggerAppsScriptSyncBestEffort(
        effectiveIsRenewal ? 'subscription_renewed' : 'subscription_activated'
      ),
    ];

    if (emailClaim.claimed && !emailClaim.duplicate) {
      tasks.push(
        sendAcervoWelcomeOrRenewalEmail({
          toEmails: recipientInfo.emails,
          userName: recipientInfo.fullName,
          planName: getPlanNameForSub(updatedSub),
          selectedPack: updatedSub.selected_pack,
          selectedTuning: updatedSub.selected_tuning,
          googleDriveEmail: updatedSub.google_drive_email,
          validUntilIso: updatedSub.current_period_end,
          authorizedFolders,
          isRenewal: effectiveIsRenewal,
          billingCycle,
        })
      );
    } else if (emailClaim.duplicate) {
      console.log(
        `[Acervo Email] Envio duplicado bloqueado por idempotência (${emailEventId}).`
      );
    }

    if (adminAlertClaim.claimed && !adminAlertClaim.duplicate) {
      let amountCents = updatedSub.plan?.price_cents || 0;
      if (billingCycle === 'annual') {
        const settings = await getAppSettings();
        amountCents = getAnnualPriceCents(
          getPlanSlugForSub(updatedSub),
          settings.acervo_config
        );
      }

      tasks.push(
        sendAcervoAdminSaleAlertEmail({
          customerName: recipientInfo.fullName,
          customerEmail: recipientInfo.emails[0] || updatedSub.google_drive_email,
          googleDriveEmail: updatedSub.google_drive_email,
          userId: updatedSub.user_id,
          planName: getPlanNameForSub(updatedSub),
          selectedPack: updatedSub.selected_pack,
          selectedTuning: updatedSub.selected_tuning,
          paymentMethod: updatedSub.payment_method,
          billingCycle,
          amountCents,
          validUntilIso: updatedSub.current_period_end,
          isRenewal: effectiveIsRenewal,
        })
      );
    } else if (adminAlertClaim.duplicate) {
      console.log(
        `[Acervo Admin Alert] Alerta duplicado bloqueado por idempotência (${adminAlertEventId}).`
      );
    }

    await Promise.all(tasks);
  })().catch(() => {});

  return updatedSub;
}

export async function markAcervoSubscriptionPastDue(
  sub: AssinaturaAcervoWithPlan,
  reasonNote?: string
): Promise<void> {
  if (sub.status === 'revoked' || sub.status === 'expired' || sub.status === 'canceled') {
    return;
  }

  const settings = await getAppSettings();
  const graceDays = Math.max(1, settings.acervo_config.grace_days || 3);
  const nowIso = new Date().toISOString();
  const graceUntilIso = new Date(Date.now() + graceDays * DAY_MS).toISOString();

  await supabaseAdminFetch(
    `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(sub.id)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'past_due',
        grace_until: graceUntilIso,
        notes: reasonNote || sub.notes,
        updated_at: nowIso,
      }),
    }
  );

  console.log(
    `[Acervo State] Assinatura ${sub.id} movida para past_due (grace_until=${graceUntilIso}).`
  );

  void (async () => {
    const { emails, fullName } = await resolveNotificationRecipientsForUser(
      sub.user_id,
      sub.google_drive_email
    );
    await sendAcervoPastDueEmail({
      toEmails: emails,
      userName: fullName,
      planName: getPlanNameForSub(sub),
      graceUntilIso,
    });
  })().catch(() => {});
}

export async function markAcervoSubscriptionCanceled(
  sub: AssinaturaAcervoWithPlan
): Promise<void> {
  // Nunca sobrescreve assinatura já revogada por upgrade/downgrade ou expirada
  if (sub.status === 'revoked' || sub.status === 'expired' || sub.status === 'canceled') {
    return;
  }

  const nowIso = new Date().toISOString();
  await supabaseAdminFetch(
    `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(sub.id)}`,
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

  console.log(
    `[Acervo State] Assinatura ${sub.id} marcada como canceled (acesso preservado até ${sub.current_period_end || '-'}).`
  );
}

export async function reconcileAcervoPixOrder(
  order: MpOrderResponse,
  opts?: { payloadHash?: string | null; knownSub?: AssinaturaAcervoWithPlan | null }
): Promise<{ status: string; activated: boolean; duplicate?: boolean }> {
  const parsedRef = parseAcervoExternalRef(order.external_reference);
  const sub =
    opts?.knownSub ||
    (parsedRef?.assinaturaId
      ? await fetchAcervoSubscriptionById(parsedRef.assinaturaId)
      : null) ||
    (await findAcervoSubscriptionByOrderId(String(order.id)));

  if (!sub) {
    console.warn(`[Acervo Reconcile] Assinatura não encontrada para Order ${order.id}`);
    return { status: 'not_found', activated: false };
  }

  if (isMpOrderPaid(order)) {
    const event = await claimAcervoPaymentEvent({
      provider: 'mercadopago',
      externalEventId: `acervo_order_paid:${order.id}`,
      eventType: 'order.paid',
      mpResourceId: String(order.id),
      assinaturaId: sub.id,
      payloadHash: opts?.payloadHash,
    });

    if (event.duplicate) {
      return {
        status: sub.status,
        activated: isAcervoSubscriptionEntitled(sub),
        duplicate: true,
      };
    }

    await activateOrRenewAcervoSubscription({
      assinaturaId: sub.id,
      mpOrderId: String(order.id),
    });

    const realMpPaymentId = order.transactions?.payments?.[0]?.id
      ? String(order.transactions.payments[0].id)
      : null;
    if (realMpPaymentId) {
      void persistPaymentFeesBestEffort(
        'assinaturas_acervo',
        `id=eq.${encodeURIComponent(sub.id)}`,
        realMpPaymentId
      );
      void persistPaymentFeesBestEffort(
        'eventos_pagamento_acervo',
        `external_event_id=eq.${encodeURIComponent(`acervo_order_paid:${order.id}`)}`,
        realMpPaymentId
      );
    }

    return { status: 'active', activated: true };
  }

  if (isMpOrderRefundedOrCancelled(order)) {
    const orderState = (order.status || 'closed').toLowerCase();
    await claimAcervoPaymentEvent({
      provider: 'mercadopago',
      externalEventId: `acervo_order_closed:${order.id}:${orderState}`,
      eventType: `order.${orderState}`,
      mpResourceId: String(order.id),
      assinaturaId: sub.id,
      payloadHash: opts?.payloadHash,
      status: 'ignored',
    });

    if (sub.status === 'pending_payment') {
      await supabaseAdminFetch(
        `/rest/v1/assinaturas_acervo?id=eq.${encodeURIComponent(sub.id)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            status: 'expired',
            updated_at: new Date().toISOString(),
          }),
        }
      );
      return { status: 'expired', activated: false };
    }
  }

  return {
    status: sub.status,
    activated: isAcervoSubscriptionEntitled(sub),
  };
}

const PAID_AUTH_PAYMENT_STATUSES = new Set([
  'processed',
  'approved',
  'accredited',
  'paid',
]);

const FAILED_AUTH_PAYMENT_STATUSES = new Set([
  'rejected',
  'cancelled',
  'canceled',
  'failed',
]);

export async function reconcileAcervoPreapproval(
  preapproval: MpPreapprovalResponse,
  opts?: {
    authorizedPaymentId?: string;
    authorizedPaymentStatus?: string;
    mpRealPaymentId?: string;
    payloadHash?: string | null;
    knownSub?: AssinaturaAcervoWithPlan | null;
  }
): Promise<{ status: string; activated: boolean; duplicate?: boolean }> {
  const preapprovalId = String(preapproval.id);
  const parsedRef = parseAcervoExternalRef(preapproval.external_reference);

  const sub =
    opts?.knownSub ||
    (parsedRef?.assinaturaId
      ? await fetchAcervoSubscriptionById(parsedRef.assinaturaId)
      : null) ||
    (await findAcervoSubscriptionByPreapprovalId(preapprovalId));

  if (!sub) {
    console.warn(
      `[Acervo Reconcile] Assinatura não encontrada para Preapproval ${preapprovalId}`
    );
    return { status: 'not_found', activated: false };
  }

  // 1. Evento de pagamento recorrente autorizado (renovação ou 1ª cobrança)
  if (opts?.authorizedPaymentId) {
    const apStatus = (opts.authorizedPaymentStatus || '').trim().toLowerCase();

    if (PAID_AUTH_PAYMENT_STATUSES.has(apStatus)) {
      const event = await claimAcervoPaymentEvent({
        provider: 'mercadopago',
        externalEventId: `acervo_authpay_paid:${opts.authorizedPaymentId}`,
        eventType: 'subscription_authorized_payment.paid',
        mpResourceId: opts.authorizedPaymentId,
        assinaturaId: sub.id,
        payloadHash: opts.payloadHash,
      });

      if (event.duplicate) {
        return {
          status: sub.status,
          activated: isAcervoSubscriptionEntitled(sub),
          duplicate: true,
        };
      }

      // Deduplicação da 1ª cobrança quando subscription_preapproval já ativou nos últimos 20 dias
      const startMs = sub.current_period_start
        ? new Date(sub.current_period_start).getTime()
        : 0;
      const endMs = sub.current_period_end
        ? new Date(sub.current_period_end).getTime()
        : 0;
      const nowMs = Date.now();
      const isInitialAlreadyActive =
        sub.status === 'active' &&
        startMs > 0 &&
        nowMs - startMs < 20 * DAY_MS &&
        endMs > nowMs + 10 * DAY_MS;

      if (opts.mpRealPaymentId) {
        void persistPaymentFeesBestEffort(
          'assinaturas_acervo',
          `id=eq.${encodeURIComponent(sub.id)}`,
          opts.mpRealPaymentId
        );
        void persistPaymentFeesBestEffort(
          'eventos_pagamento_acervo',
          `external_event_id=eq.${encodeURIComponent(`acervo_authpay_paid:${opts.authorizedPaymentId}`)}`,
          opts.mpRealPaymentId
        );
      }

      if (isInitialAlreadyActive) {
        return { status: 'active', activated: true };
      }

      await activateOrRenewAcervoSubscription({
        assinaturaId: sub.id,
        mpPreapprovalId: preapprovalId,
        nextPeriodEndOverride: preapproval.next_payment_date || null,
        isRenewal: sub.status !== 'pending_payment',
      });

      return { status: 'active', activated: true };
    }

    if (FAILED_AUTH_PAYMENT_STATUSES.has(apStatus) && sub.status === 'active') {
      const event = await claimAcervoPaymentEvent({
        provider: 'mercadopago',
        externalEventId: `acervo_authpay_failed:${opts.authorizedPaymentId}`,
        eventType: 'subscription_authorized_payment.failed',
        mpResourceId: opts.authorizedPaymentId,
        assinaturaId: sub.id,
        payloadHash: opts.payloadHash,
      });

      if (!event.duplicate) {
        await markAcervoSubscriptionPastDue(
          sub,
          `Falha na cobrança recorrente MP ${opts.authorizedPaymentId} (${apStatus})`
        );
      }

      return { status: 'past_due', activated: true, duplicate: event.duplicate };
    }

    return {
      status: sub.status,
      activated: isAcervoSubscriptionEntitled(sub),
    };
  }

  // 2. Evento direto de mudança de status do Preapproval
  const mpStatus = (preapproval.status || '').toLowerCase();

  if (mpStatus === 'authorized') {
    const event = await claimAcervoPaymentEvent({
      provider: 'mercadopago',
      externalEventId: `acervo_preapproval_authorized:${preapprovalId}`,
      eventType: 'subscription_preapproval.authorized',
      mpResourceId: preapprovalId,
      assinaturaId: sub.id,
      payloadHash: opts?.payloadHash,
    });

    if (event.duplicate) {
      return {
        status: sub.status,
        activated: isAcervoSubscriptionEntitled(sub),
        duplicate: true,
      };
    }

    if (sub.status === 'pending_payment' || sub.status === 'past_due') {
      await activateOrRenewAcervoSubscription({
        assinaturaId: sub.id,
        mpPreapprovalId: preapprovalId,
        nextPeriodEndOverride: preapproval.next_payment_date || null,
        isRenewal: sub.status === 'past_due',
      });
    }

    return { status: 'active', activated: true };
  }

  if (mpStatus === 'paused') {
    const todayKey = new Date().toISOString().slice(0, 10);
    const event = await claimAcervoPaymentEvent({
      provider: 'mercadopago',
      externalEventId: `acervo_preapproval_paused:${preapprovalId}:${todayKey}`,
      eventType: 'subscription_preapproval.paused',
      mpResourceId: preapprovalId,
      assinaturaId: sub.id,
      payloadHash: opts?.payloadHash,
    });

    if (!event.duplicate && sub.status === 'active') {
      await markAcervoSubscriptionPastDue(
        sub,
        `Assinatura pausada no Mercado Pago (${preapprovalId})`
      );
      return { status: 'past_due', activated: true };
    }

    return {
      status: sub.status,
      activated: isAcervoSubscriptionEntitled(sub),
      duplicate: event.duplicate,
    };
  }

  if (mpStatus === 'cancelled') {
    const event = await claimAcervoPaymentEvent({
      provider: 'mercadopago',
      externalEventId: `acervo_preapproval_cancelled:${preapprovalId}`,
      eventType: 'subscription_preapproval.cancelled',
      mpResourceId: preapprovalId,
      assinaturaId: sub.id,
      payloadHash: opts?.payloadHash,
    });

    if (!event.duplicate) {
      await markAcervoSubscriptionCanceled(sub);
    }

    return {
      status: sub.status === 'revoked' || sub.status === 'expired' ? sub.status : 'canceled',
      activated: isAcervoSubscriptionEntitled(sub),
      duplicate: event.duplicate,
    };
  }

  return {
    status: sub.status,
    activated: isAcervoSubscriptionEntitled(sub),
  };
}
