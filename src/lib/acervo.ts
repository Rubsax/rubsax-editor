export type AcervoPlanSlug = 'essencial' | 'completo' | 'master';
export type AcervoBasePackSlug = 'harpa' | 'gospel' | 'geral';
export type AcervoSelectedPackSlug = AcervoBasePackSlug | 'master';
export type AcervoBaseTuningSlug = 'do' | 'sib' | 'mib' | 'fa';
export type AcervoTuningSlug = AcervoBaseTuningSlug | 'completo';
export type AcervoPaymentMethod = 'card_recurring' | 'pix_30d';
export type AcervoBillingCycle = 'monthly' | 'annual';
export type AcervoSubscriptionStatus =
  | 'pending_payment'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'revoked';
export type AcervoDriveSyncStatus = 'pending' | 'synced' | 'error' | 'revoked';

export interface AcervoAnnualPricesCents {
  essencial: number;
  completo: number;
  master: number;
}

export const DEFAULT_ANNUAL_PRICES_CENTS: AcervoAnnualPricesCents = {
  essencial: 19900, // R$ 199,00/ano
  completo: 29900, // R$ 299,00/ano
  master: 44900, // R$ 449,00/ano
};

export interface AcervoConfig {
  enabled: boolean;
  grace_days: number;
  email_change_cooldown_days: number;
  selection_change_cooldown_days: number;
  pix_30d_enabled: boolean;
  showcase_youtube_url: string;
  annual_enabled: boolean;
  annual_prices_cents: AcervoAnnualPricesCents;
}

export const DEFAULT_ACERVO_CONFIG: AcervoConfig = {
  enabled: true,
  grace_days: 3,
  email_change_cooldown_days: 30,
  selection_change_cooldown_days: 30,
  pix_30d_enabled: true,
  showcase_youtube_url: '',
  annual_enabled: false,
  annual_prices_cents: { ...DEFAULT_ANNUAL_PRICES_CENTS },
};

export interface AcervoPlanoRow {
  id: string;
  slug: AcervoPlanSlug;
  name: string;
  description: string | null;
  price_cents: number;
  includes_all_packs: boolean;
  includes_all_tunings: boolean;
  includes_transposer_pro: boolean;
  sort_order: number;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AcervoPastaRow {
  id: string;
  pack_slug: AcervoBasePackSlug;
  tuning_slug: AcervoTuningSlug;
  label: string;
  drive_folder_id: string;
  drive_folder_url: string | null;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AssinaturaAcervoRow {
  id: string;
  user_id: string;
  plan_id: string;
  selected_pack: AcervoSelectedPackSlug;
  selected_tuning: AcervoTuningSlug;
  previous_pack: string | null;
  previous_tuning: string | null;
  selection_changed_at: string | null;
  google_drive_email: string;
  previous_google_drive_email: string | null;
  google_email_changed_at: string | null;
  payment_method: AcervoPaymentMethod;
  status: AcervoSubscriptionStatus;
  mp_preapproval_id: string | null;
  mp_last_order_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  grace_until: string | null;
  canceled_at: string | null;
  drive_sync_status: AcervoDriveSyncStatus;
  drive_sync_error: string | null;
  drive_synced_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssinaturaAcervoWithPlan extends AssinaturaAcervoRow {
  plan?: AcervoPlanoRow | null;
}

export interface AcervoMasterPastaConfig {
  label: string;
  drive_folder_id: string;
  drive_folder_url: string | null;
  active: boolean;
}

export interface AuthorizedAcervoFolder {
  pack_slug: AcervoSelectedPackSlug;
  tuning_slug: AcervoTuningSlug;
  label: string;
  drive_folder_url: string | null;
}

export interface AcervoDriveSyncLogRow {
  id: string;
  assinatura_id: string | null;
  action: 'grant' | 'revoke';
  google_drive_email: string;
  drive_folder_id: string;
  result: 'ok' | 'skipped_whitelist' | 'error';
  details: string | null;
  created_at: string;
}

export interface ActiveAcervoSummary {
  id: string;
  planSlug: AcervoPlanSlug;
  planName: string;
  selectedPack: AcervoSelectedPackSlug;
  selectedTuning: AcervoTuningSlug;
  paymentMethod: AcervoPaymentMethod;
  status: 'active' | 'past_due' | 'canceled';
  currentPeriodEnd: string | null;
  graceUntil: string | null;
  canceledAt: string | null;
  effectiveEndsAt: string | null;
  googleDriveEmail: string;
  driveSyncStatus: AcervoDriveSyncStatus;
}

export interface AcervoPackMeta {
  slug: AcervoBasePackSlug;
  name: string;
  shortName: string;
  description: string;
}

export interface AcervoTuningMeta {
  slug: AcervoTuningSlug;
  name: string;
  shortName: string;
  instruments: string;
}

export const ACERVO_BASE_PACK_SLUGS: AcervoBasePackSlug[] = ['harpa', 'gospel', 'geral'];
export const ACERVO_BASE_TUNING_SLUGS: AcervoBaseTuningSlug[] = ['do', 'sib', 'mib', 'fa'];
export const ACERVO_ALL_TUNING_SLUGS: AcervoTuningSlug[] = ['do', 'sib', 'mib', 'fa', 'completo'];

export const ACERVO_PACKS: AcervoPackMeta[] = [
  {
    slug: 'harpa',
    name: 'Megapack Harpa Cristã',
    shortName: 'Harpa Cristã',
    description:
      'Hinos da Harpa Cristã em PDF, playback MP3 e editável .mscz (confira a lista no Catálogo).',
  },
  {
    slug: 'gospel',
    name: 'Coleção Gospel',
    shortName: 'Coleção Gospel',
    description: 'Louvores atuais e clássicos em constante expansão.',
  },
  {
    slug: 'geral',
    name: 'Repertório Geral',
    shortName: 'Repertório Geral',
    description: 'MPB, sertanejo, temas variados e clássicos instrumentais.',
  },
];

export const ACERVO_TUNINGS: AcervoTuningMeta[] = [
  {
    slug: 'do',
    name: 'Instrumentos em Dó (C)',
    shortName: 'Dó (C)',
    instruments: 'Flauta transversal, teclado, oboé, violino, melódica',
  },
  {
    slug: 'sib',
    name: 'Instrumentos em Si bemol (Bb)',
    shortName: 'Sib (Bb)',
    instruments: 'Clarinete, trompete, sax tenor, sax soprano',
  },
  {
    slug: 'mib',
    name: 'Instrumentos em Mi bemol (Eb)',
    shortName: 'Mib (Eb)',
    instruments: 'Sax alto, sax barítono, requinta',
  },
  {
    slug: 'fa',
    name: 'Sib Clave de Fá',
    shortName: 'Sib Clave de Fá',
    instruments: 'Trombone, eufônio, violoncelo',
  },
  {
    slug: 'completo',
    name: 'Todas as 4 Afinações',
    shortName: 'Completo (4 afinações)',
    instruments: 'Dó, Si bemol, Mi bemol e Sib Clave de Fá',
  },
];

export const ACERVO_BASE_TUNINGS: AcervoTuningMeta[] = ACERVO_TUNINGS.filter(
  (t) => t.slug !== 'completo'
);

export const DEFAULT_ACERVO_PLANS_FALLBACK: AcervoPlanoRow[] = [
  {
    id: 'fallback-essencial',
    slug: 'essencial',
    name: 'Essencial',
    description: '1 pacote à escolha + 1 afinação à escolha + Rubsax Transposer PRO',
    price_cents: 1990,
    includes_all_packs: false,
    includes_all_tunings: false,
    includes_transposer_pro: true,
    sort_order: 1,
    active: true,
  },
  {
    id: 'fallback-completo',
    slug: 'completo',
    name: 'Completo',
    description: '1 pacote à escolha + Todas as afinações + Rubsax Transposer PRO',
    price_cents: 2990,
    includes_all_packs: false,
    includes_all_tunings: true,
    includes_transposer_pro: true,
    sort_order: 2,
    active: true,
  },
  {
    id: 'fallback-master',
    slug: 'master',
    name: 'Master',
    description:
      'Acervo inteiro (Harpa, Gospel e Geral) em todas as afinações + Rubsax Transposer PRO',
    price_cents: 4490,
    includes_all_packs: true,
    includes_all_tunings: true,
    includes_transposer_pro: true,
    sort_order: 3,
    active: true,
  },
];

export const GOOGLE_DRIVE_EMAIL_WARNING =
  'Informe o e-mail vinculado à sua Conta Google (@gmail.com ou outro e-mail como @hotmail.com/@outlook.com desde que já tenha uma Conta Google ativa criada com ele). O acesso restrito no Drive exige Conta Google.';

const PLACEHOLDER_FOLDER_ID = 'PREENCHER_ID_DA_PASTA';
const EMAIL_REGEX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function formatCentsToBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  return (safeCents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function getPackLabel(slug: AcervoSelectedPackSlug | string | null | undefined): string {
  if (slug === 'master') return 'Todos os pacotes (Harpa, Gospel e Geral)';
  return ACERVO_PACKS.find((p) => p.slug === slug)?.shortName || String(slug || '');
}

export function getTuningLabel(slug: AcervoTuningSlug | string | null | undefined): string {
  if (slug === 'completo') return 'Todas as 4 afinações (Dó, Sib, Mib e Sib Clave de Fá)';
  return ACERVO_TUNINGS.find((t) => t.slug === slug)?.shortName || String(slug || '');
}

export function sanitizeAcervoConfig(
  raw: unknown,
  fallback: AcervoConfig = DEFAULT_ACERVO_CONFIG
): AcervoConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const val = raw as Record<string, unknown>;

  const parseClampedInt = (
    input: unknown,
    defVal: number,
    min: number,
    max: number
  ): number => {
    if (input === null || input === undefined || input === '') return defVal;
    const num = Number(input);
    if (!Number.isFinite(num)) return defVal;
    return Math.max(min, Math.min(max, Math.round(num)));
  };

  return {
    enabled: typeof val.enabled === 'boolean' ? val.enabled : fallback.enabled,
    grace_days: parseClampedInt(val.grace_days, fallback.grace_days, 0, 30),
    email_change_cooldown_days: parseClampedInt(
      val.email_change_cooldown_days,
      fallback.email_change_cooldown_days,
      0,
      365
    ),
    selection_change_cooldown_days: parseClampedInt(
      val.selection_change_cooldown_days,
      fallback.selection_change_cooldown_days,
      0,
      365
    ),
    pix_30d_enabled:
      typeof val.pix_30d_enabled === 'boolean'
        ? val.pix_30d_enabled
        : fallback.pix_30d_enabled,
    showcase_youtube_url:
      typeof val.showcase_youtube_url === 'string'
        ? val.showcase_youtube_url.trim()
        : fallback.showcase_youtube_url,
    annual_enabled:
      typeof val.annual_enabled === 'boolean'
        ? val.annual_enabled
        : fallback.annual_enabled,
    annual_prices_cents: (() => {
      const rawAnnual =
        val.annual_prices_cents && typeof val.annual_prices_cents === 'object'
          ? (val.annual_prices_cents as Record<string, unknown>)
          : {};
      return {
        essencial: parseClampedInt(
          rawAnnual.essencial,
          fallback.annual_prices_cents?.essencial ?? DEFAULT_ANNUAL_PRICES_CENTS.essencial,
          100,
          10000000
        ),
        completo: parseClampedInt(
          rawAnnual.completo,
          fallback.annual_prices_cents?.completo ?? DEFAULT_ANNUAL_PRICES_CENTS.completo,
          100,
          10000000
        ),
        master: parseClampedInt(
          rawAnnual.master,
          fallback.annual_prices_cents?.master ?? DEFAULT_ANNUAL_PRICES_CENTS.master,
          100,
          10000000
        ),
      };
    })(),
  };
}

export function getAnnualPriceCents(
  slug: AcervoPlanSlug,
  config: AcervoConfig
): number {
  const raw = config.annual_prices_cents?.[slug];
  if (Number.isFinite(raw) && raw >= 100) return Math.round(raw);
  return DEFAULT_ANNUAL_PRICES_CENTS[slug];
}

export function getAnnualMonthlyEquivalentCents(annualCents: number): number {
  if (!Number.isFinite(annualCents) || annualCents <= 0) return 0;
  return Math.round(annualCents / 12);
}

export function getAnnualDiscountPercent(
  monthlyCents: number,
  annualCents: number
): number {
  const fullYear = monthlyCents * 12;
  if (!Number.isFinite(fullYear) || fullYear <= 0 || !Number.isFinite(annualCents)) {
    return 0;
  }
  const pct = Math.round(((fullYear - annualCents) / fullYear) * 100);
  return Math.max(0, Math.min(90, pct));
}

export function getBillingCycleFromNotes(
  notes: string | null | undefined
): AcervoBillingCycle {
  return String(notes || '').includes('[cycle:annual]') ? 'annual' : 'monthly';
}

export function encodeBillingCycleNote(
  cycle: AcervoBillingCycle,
  existingNotes?: string | null
): string | null {
  const base = String(existingNotes || '')
    .replace(/\[cycle:(annual|monthly)\]/g, '')
    .trim();
  if (cycle === 'annual') {
    return base ? `[cycle:annual] ${base}` : '[cycle:annual]';
  }
  return base || null;
}

export interface GoogleDriveEmailValidationResult {
  valid: boolean;
  email: string;
  error?: string;
  warning: string;
  isNonGmailDomain: boolean;
}

export function validateAndNormalizeGoogleDriveEmail(
  rawInput: string | null | undefined
): GoogleDriveEmailValidationResult {
  const email = (rawInput || '').trim().toLowerCase();

  if (!email) {
    return {
      valid: false,
      email: '',
      error: 'Informe seu e-mail Google para liberar o acesso ao Google Drive.',
      warning: GOOGLE_DRIVE_EMAIL_WARNING,
      isNonGmailDomain: false,
    };
  }

  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    return {
      valid: false,
      email,
      error: 'Informe um endereço de e-mail válido (ex: seunome@gmail.com).',
      warning: GOOGLE_DRIVE_EMAIL_WARNING,
      isNonGmailDomain: false,
    };
  }

  const isGmail = email.endsWith('@gmail.com') || email.endsWith('@googlemail.com');

  return {
    valid: true,
    email,
    warning: GOOGLE_DRIVE_EMAIL_WARNING,
    isNonGmailDomain: !isGmail,
  };
}

export function getSuggestedGoogleDriveEmail(loginEmail?: string | null): string {
  const normalized = (loginEmail || '').trim().toLowerCase();
  if (normalized.endsWith('@gmail.com') || normalized.endsWith('@googlemail.com')) {
    return normalized;
  }
  return '';
}

export function isDriveFolderIdFilled(folderId?: string | null): boolean {
  if (!folderId) return false;
  const trimmed = folderId.trim();
  return trimmed.length > 0 && trimmed.toUpperCase() !== PLACEHOLDER_FOLDER_ID;
}

export function extractDriveFolderId(rawInput: string | null | undefined): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) {
    return folderMatch[1];
  }

  const idQueryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idQueryMatch?.[1]) {
    return idQueryMatch[1];
  }

  return trimmed;
}

export function resolveDriveFolderUrl(
  pasta: Pick<AcervoPastaRow, 'drive_folder_id' | 'drive_folder_url'>
): string | null {
  const explicitUrl = (pasta.drive_folder_url || '').trim();
  if (explicitUrl) {
    return explicitUrl;
  }
  if (isDriveFolderIdFilled(pasta.drive_folder_id)) {
    return `https://drive.google.com/drive/folders/${encodeURIComponent(
      pasta.drive_folder_id.trim()
    )}`;
  }
  return null;
}

function hasFolderLocation(
  pasta: Pick<AcervoPastaRow, 'drive_folder_id' | 'drive_folder_url'>
): boolean {
  return (
    isDriveFolderIdFilled(pasta.drive_folder_id) ||
    Boolean((pasta.drive_folder_url || '').trim())
  );
}

export function isAcervoSubscriptionEntitled(
  sub:
    | Pick<AssinaturaAcervoRow, 'status' | 'current_period_end' | 'grace_until'>
    | null
    | undefined,
  nowMs = Date.now()
): boolean {
  if (!sub) return false;

  if (sub.status === 'active' || sub.status === 'canceled') {
    if (!sub.current_period_end) return false;
    const endMs = new Date(sub.current_period_end).getTime();
    return Number.isFinite(endMs) && endMs > nowMs;
  }

  if (sub.status === 'past_due') {
    if (!sub.grace_until) return false;
    const graceMs = new Date(sub.grace_until).getTime();
    return Number.isFinite(graceMs) && graceMs > nowMs;
  }

  return false;
}

export function isValidBasePack(value: unknown): value is AcervoBasePackSlug {
  return value === 'harpa' || value === 'gospel' || value === 'geral';
}

export function isValidBaseTuning(value: unknown): value is AcervoBaseTuningSlug {
  return value === 'do' || value === 'sib' || value === 'mib' || value === 'fa';
}

export function isValidPlanSlug(value: unknown): value is AcervoPlanSlug {
  return value === 'essencial' || value === 'completo' || value === 'master';
}

export type SelectionNormalizationResult =
  | {
      valid: true;
      selectedPack: AcervoSelectedPackSlug;
      selectedTuning: AcervoTuningSlug;
    }
  | {
      valid: false;
      error: string;
    };

export function normalizeSelectionForPlan(
  planSlug: AcervoPlanSlug,
  rawPack?: string | null,
  rawTuning?: string | null
): SelectionNormalizationResult {
  const pack = (rawPack || '').trim().toLowerCase();
  const tuning = (rawTuning || '').trim().toLowerCase();

  if (planSlug === 'master') {
    return {
      valid: true,
      selectedPack: 'master',
      selectedTuning: 'completo',
    };
  }

  if (!isValidBasePack(pack)) {
    return {
      valid: false,
      error: 'Escolha um pacote válido: Harpa Cristã, Coleção Gospel ou Repertório Geral.',
    };
  }

  if (planSlug === 'completo') {
    return {
      valid: true,
      selectedPack: pack,
      selectedTuning: 'completo',
    };
  }

  if (!isValidBaseTuning(tuning)) {
    return {
      valid: false,
      error: 'No plano Essencial, escolha uma afinação: Dó, Si bemol, Mi bemol ou Clave de Fá.',
    };
  }

  return {
    valid: true,
    selectedPack: pack,
    selectedTuning: tuning,
  };
}

export interface FolderPairKey {
  pack_slug: AcervoBasePackSlug;
  tuning_slug: AcervoTuningSlug;
}

function resolvePackFolders(
  pack: AcervoBasePackSlug,
  activeMap: Map<string, AcervoPastaRow>
): AcervoPastaRow[] {
  const completoRow = activeMap.get(`${pack}:completo`);
  if (completoRow && hasFolderLocation(completoRow)) {
    return [completoRow];
  }

  const individualRows = ACERVO_BASE_TUNING_SLUGS.map((tuning) =>
    activeMap.get(`${pack}:${tuning}`)
  ).filter((row): row is AcervoPastaRow => Boolean(row));

  if (individualRows.length > 0) {
    const filledIndividuals = individualRows.filter((row) => hasFolderLocation(row));
    return filledIndividuals.length > 0 ? filledIndividuals : individualRows;
  }

  return completoRow ? [completoRow] : [];
}

/**
 * Resolve as combinações (pack_slug, tuning_slug) exatas que uma assinatura libera
 * com base apenas nas pastas ativas.
 */
export function resolveAuthorizedFolderRows(
  planSlug: AcervoPlanSlug,
  selectedPack: AcervoSelectedPackSlug,
  selectedTuning: AcervoTuningSlug,
  allPastas: AcervoPastaRow[]
): AcervoPastaRow[] {
  const activeMap = new Map<string, AcervoPastaRow>();
  for (const row of allPastas) {
    if (!row || !row.active) continue;
    activeMap.set(`${row.pack_slug}:${row.tuning_slug}`, row);
  }

  if (planSlug === 'master' || selectedPack === 'master') {
    const result: AcervoPastaRow[] = [];
    for (const pack of ACERVO_BASE_PACK_SLUGS) {
      result.push(...resolvePackFolders(pack, activeMap));
    }
    return result;
  }

  if (!isValidBasePack(selectedPack)) {
    return [];
  }

  if (planSlug === 'completo' || selectedTuning === 'completo') {
    return resolvePackFolders(selectedPack, activeMap);
  }

  const singleRow = activeMap.get(`${selectedPack}:${selectedTuning}`);
  return singleRow ? [singleRow] : [];
}

export function resolveAuthorizedFolderPairs(
  planSlug: AcervoPlanSlug,
  selectedPack: AcervoSelectedPackSlug,
  selectedTuning: AcervoTuningSlug,
  allPastas: AcervoPastaRow[]
): FolderPairKey[] {
  return resolveAuthorizedFolderRows(planSlug, selectedPack, selectedTuning, allPastas).map(
    (row) => ({
      pack_slug: row.pack_slug,
      tuning_slug: row.tuning_slug,
    })
  );
}

/**
 * Retorna exclusivamente os campos seguros para o cliente (`label` e `drive_folder_url`),
 * nunca expondo `drive_folder_id` bruto no navegador.
 * Quando `masterPasta` está configurada e ativa, o plano Master retorna 1 único botão/link.
 */
export function resolveAuthorizedFolders(
  planSlug: AcervoPlanSlug,
  selectedPack: AcervoSelectedPackSlug,
  selectedTuning: AcervoTuningSlug,
  allPastas: AcervoPastaRow[],
  masterPasta?: AcervoMasterPastaConfig | null
): AuthorizedAcervoFolder[] {
  if (
    (planSlug === 'master' || selectedPack === 'master') &&
    masterPasta &&
    masterPasta.active &&
    hasFolderLocation(masterPasta)
  ) {
    return [
      {
        pack_slug: 'master',
        tuning_slug: 'completo',
        label: masterPasta.label || 'Biblioteca Master — Acervo Completo',
        drive_folder_url: resolveDriveFolderUrl(masterPasta),
      },
    ];
  }

  return resolveAuthorizedFolderRows(planSlug, selectedPack, selectedTuning, allPastas).map(
    (row) => ({
      pack_slug: row.pack_slug,
      tuning_slug: row.tuning_slug,
      label: row.label,
      drive_folder_url: resolveDriveFolderUrl(row),
    })
  );
}

export interface CooldownEvaluation {
  allowed: boolean;
  cooldownDays: number;
  lastChangedAt: string | null;
  availableAt: string | null;
  remainingMs: number;
  remainingDays: number;
}

export function evaluateCooldown(
  lastChangedAtIso: string | null | undefined,
  cooldownDays: number,
  nowMs = Date.now()
): CooldownEvaluation {
  const safeDays = Number.isFinite(cooldownDays) ? Math.max(0, Math.round(cooldownDays)) : 30;
  if (!lastChangedAtIso || safeDays <= 0) {
    return {
      allowed: true,
      cooldownDays: safeDays,
      lastChangedAt: lastChangedAtIso || null,
      availableAt: null,
      remainingMs: 0,
      remainingDays: 0,
    };
  }

  const changedMs = new Date(lastChangedAtIso).getTime();
  if (!Number.isFinite(changedMs)) {
    return {
      allowed: true,
      cooldownDays: safeDays,
      lastChangedAt: lastChangedAtIso,
      availableAt: null,
      remainingMs: 0,
      remainingDays: 0,
    };
  }

  const availableMs = changedMs + safeDays * DAY_MS;
  const remainingMs = Math.max(0, availableMs - nowMs);
  const allowed = remainingMs === 0;
  const remainingDays = allowed ? 0 : Math.max(1, Math.ceil(remainingMs / DAY_MS));

  return {
    allowed,
    cooldownDays: safeDays,
    lastChangedAt: lastChangedAtIso,
    availableAt: allowed ? null : new Date(availableMs).toISOString(),
    remainingMs,
    remainingDays,
  };
}

export function sortAcervoPastas(pastas: AcervoPastaRow[]): AcervoPastaRow[] {
  const packOrder: Record<AcervoBasePackSlug, number> = {
    harpa: 0,
    gospel: 1,
    geral: 2,
  };
  const tuningOrder: Record<AcervoTuningSlug, number> = {
    do: 0,
    sib: 1,
    mib: 2,
    fa: 3,
    completo: 4,
  };

  return [...pastas].sort((a, b) => {
    const pDiff = (packOrder[a.pack_slug] ?? 99) - (packOrder[b.pack_slug] ?? 99);
    if (pDiff !== 0) return pDiff;
    return (tuningOrder[a.tuning_slug] ?? 99) - (tuningOrder[b.tuning_slug] ?? 99);
  });
}

export function deriveActiveAcervoSummary(
  sub: AssinaturaAcervoWithPlan,
  nowMs = Date.now()
): ActiveAcervoSummary | null {
  if (!isAcervoSubscriptionEntitled(sub, nowMs)) return null;
  if (sub.plan && sub.plan.includes_transposer_pro === false) return null;

  const status: 'active' | 'past_due' | 'canceled' =
    sub.status === 'past_due'
      ? 'past_due'
      : sub.status === 'canceled'
      ? 'canceled'
      : 'active';
  const planSlug: AcervoPlanSlug = isValidPlanSlug(sub.plan?.slug)
    ? sub.plan.slug
    : sub.selected_pack === 'master'
    ? 'master'
    : sub.selected_tuning === 'completo'
    ? 'completo'
    : 'essencial';

  const planName =
    sub.plan?.name ||
    DEFAULT_ACERVO_PLANS_FALLBACK.find((p) => p.slug === planSlug)?.name ||
    'Acervo Rubsax';

  return {
    id: sub.id,
    planSlug,
    planName,
    selectedPack: sub.selected_pack,
    selectedTuning: sub.selected_tuning,
    paymentMethod: sub.payment_method,
    status,
    currentPeriodEnd: sub.current_period_end,
    graceUntil: sub.grace_until,
    canceledAt: sub.canceled_at,
    effectiveEndsAt: status === 'past_due' ? sub.grace_until : sub.current_period_end,
    googleDriveEmail: sub.google_drive_email,
    driveSyncStatus: sub.drive_sync_status,
  };
}

export function buildCatalogCollectionUrl(
  baseUrl?: string | null,
  collection?: AcervoBasePackSlug | null,
  search?: string | null
): string {
  const fallbackBase = 'https://catalogo.rubsax.com.br/';
  const raw = (baseUrl || '').trim() || fallbackBase;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    parsed = new URL(fallbackBase);
  }

  parsed.pathname = '/';
  parsed.hash = '';
  parsed.searchParams.delete('colecao');
  parsed.searchParams.delete('busca');

  if (collection === 'harpa' || collection === 'gospel' || collection === 'geral') {
    parsed.searchParams.set('colecao', collection);
  }

  const trimmedSearch = (search || '').trim();
  if (trimmedSearch) {
    parsed.searchParams.set('busca', trimmedSearch);
  }

  return parsed.toString();
}
