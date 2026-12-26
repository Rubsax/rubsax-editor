'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ACERVO_BASE_TUNINGS,
  ACERVO_PACKS,
  type AcervoConfig,
  type AcervoDriveSyncLogRow,
  type AcervoMasterPastaConfig,
  type AcervoPastaRow,
  type AcervoPlanSlug,
  type AcervoPlanoRow,
  type AssinaturaAcervoWithPlan,
  DEFAULT_ACERVO_CONFIG,
  DEFAULT_ANNUAL_PRICES_CENTS,
  extractDriveFolderId,
  formatCentsToBRL,
  getAnnualDiscountPercent,
  getAnnualMonthlyEquivalentCents,
  getBillingCycleFromNotes,
  getPackLabel,
  getTuningLabel,
  isDriveFolderIdFilled,
} from '@/lib/acervo';
import { extractYouTubeVideoId } from '@/lib/youtube';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Crown,
  ExternalLink,
  Eye,
  FolderOpen,
  Loader2,
  Mail,
  PlayCircle,
  QrCode,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  UserPlus,
} from 'lucide-react';

function CollapsibleDrawer({
  title,
  subtitle,
  icon,
  badge,
  defaultOpen = false,
  borderClass = 'border-zinc-800',
  headerRight,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  borderClass?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  return (
    <section
      className={`rounded-2xl bg-studio-900 border ${borderClass} overflow-hidden`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className="w-full px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-zinc-900/60 transition select-none"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <ChevronDown
            className={`w-4 h-4 text-sax-400 shrink-0 mt-0.5 transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-sax-400 flex items-center gap-1.5 flex-wrap">
              {icon}
              <span>{title}</span>
            </h3>
            {subtitle && (
              <p className="text-[11px] text-zinc-400 mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
        <div
          className="flex flex-wrap items-center gap-2 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {badge}
          {headerRight}
        </div>
      </div>
      {open && <div className="border-t border-zinc-800">{children}</div>}
    </section>
  );
}

function renderPaymentMethodBadge(sub: AdminAcervoSubscriptionRow) {
  const isManual = !sub.mp_preapproval_id && !sub.mp_last_order_id;
  if (isManual) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-800 text-zinc-300 border border-zinc-600 whitespace-nowrap">
        <span>Manual / Teste</span>
      </span>
    );
  }
  const billingCycle = getBillingCycleFromNotes(sub.notes);
  const isAnnual = billingCycle === 'annual';
  if (sub.payment_method === 'pix_30d') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 whitespace-nowrap">
        <QrCode className="w-3 h-3" />
        <span>{isAnnual ? 'Pix Anual' : 'Pix 30d (QR Code)'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/15 text-sky-300 border border-sky-500/35 whitespace-nowrap">
      <CreditCard className="w-3 h-3" />
      <span>{isAnnual ? 'Cartão Anual' : 'Cartão Recorrente'}</span>
    </span>
  );
}

interface WhitelistEntry {
  email: string;
  origin: string;
  addedAt: string;
  notes: string;
}

interface AdminAcervoSubscriptionRow extends AssinaturaAcervoWithPlan {
  user_email: string;
  user_name: string;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  past_due: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  pending_payment: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  canceled: 'bg-zinc-700/50 text-zinc-200 border-zinc-600',
  expired: 'bg-zinc-800 text-zinc-400 border-zinc-700',
  revoked: 'bg-red-500/15 text-red-300 border-red-500/35',
};

const SYNC_BADGE_MAP: Record<string, string> = {
  synced: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  error: 'bg-red-500/15 text-red-300 border-red-500/35',
  revoked: 'bg-zinc-800 text-zinc-400 border-zinc-700',
};

export default function AdminAcervoTab({ adminEmail }: { adminEmail: string }) {
  // Bloco 0: Preços dos Planos & Modo Anual
  const [priceInputsMonthly, setPriceInputsMonthly] = useState<
    Record<AcervoPlanSlug, string>
  >({
    essencial: '19,90',
    completo: '29,90',
    master: '44,90',
  });
  const [priceInputsAnnual, setPriceInputsAnnual] = useState<
    Record<AcervoPlanSlug, string>
  >({
    essencial: '199,00',
    completo: '299,00',
    master: '449,00',
  });
  const [annualEnabledDraft, setAnnualEnabledDraft] = useState<boolean>(false);
  const [loadingPrices, setLoadingPrices] = useState<boolean>(true);
  const [savingPrices, setSavingPrices] = useState<boolean>(false);
  const [pricesFeedback, setPricesFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Bloco 1: Pastas do Drive + Pasta Única do Master
  const [pastas, setPastas] = useState<AcervoPastaRow[]>([]);
  const [masterPasta, setMasterPasta] = useState<AcervoMasterPastaConfig>({
    label: 'Biblioteca Master — Acervo Completo',
    drive_folder_id: 'PREENCHER_ID_DA_PASTA',
    drive_folder_url: null,
    active: true,
  });
  const [loadingPastas, setLoadingPastas] = useState<boolean>(true);
  const [savingPastas, setSavingPastas] = useState<boolean>(false);
  const [pastasFeedback, setPastasFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [checkingExpirations, setCheckingExpirations] = useState<boolean>(false);
  const [expirationSummary, setExpirationSummary] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [syncEnvStatus, setSyncEnvStatus] = useState<{
    hasSyncUrl: boolean;
    hasSyncSecret: boolean;
  }>({ hasSyncUrl: false, hasSyncSecret: false });
  const [triggeringSync, setTriggeringSync] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [logResultFilter, setLogResultFilter] = useState<
    'all' | 'ok' | 'skipped_whitelist' | 'error'
  >('all');

  // Bloco 2: Assinaturas & Logs
  const [subscriptions, setSubscriptions] = useState<AdminAcervoSubscriptionRow[]>([]);
  const [plans, setPlans] = useState<AcervoPlanoRow[]>([]);
  const [logs, setLogs] = useState<AcervoDriveSyncLogRow[]>([]);
  const [loadingSubs, setLoadingSubs] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [subQuery, setSubQuery] = useState<string>('');
  const [subFeedback, setSubFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [actionSubId, setActionSubId] = useState<string | null>(null);
  const [resendingSubId, setResendingSubId] = useState<string | null>(null);

  // Form manual grant
  const [grantEmail, setGrantEmail] = useState<string>(adminEmail);
  const [grantDriveEmail, setGrantDriveEmail] = useState<string>(
    adminEmail.toLowerCase().endsWith('@gmail.com') ? adminEmail.toLowerCase() : ''
  );
  const [grantPlanSlug, setGrantPlanSlug] = useState<AcervoPlanSlug>('master');
  const [grantPack, setGrantPack] = useState<string>('harpa');
  const [grantTuning, setGrantTuning] = useState<string>('mib');
  const [grantDays, setGrantDays] = useState<number>(30);
  const [grantNotes, setGrantNotes] = useState<string>('');
  const [grantBusy, setGrantBusy] = useState<boolean>(false);

  // Bloco 3: Configurações (acervo_config)
  const [configForm, setConfigForm] = useState<AcervoConfig>(DEFAULT_ACERVO_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [configFeedback, setConfigFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Bloco 4: Whitelist de Vitalícios & YouTube (Vitalicios_Whitelist)
  const [whitelistEntries, setWhitelistEntries] = useState<WhitelistEntry[]>([]);
  const [whitelistLoaded, setWhitelistLoaded] = useState<boolean>(false);
  const [loadingWhitelist, setLoadingWhitelist] = useState<boolean>(false);
  const [whitelistQuery, setWhitelistQuery] = useState<string>('');
  const [whitelistNotice, setWhitelistNotice] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [newWhitelistEmail, setNewWhitelistEmail] = useState<string>('');
  const [newWhitelistOrigin, setNewWhitelistOrigin] = useState<string>('Yampi Vitalício');
  const [newWhitelistNotes, setNewWhitelistNotes] = useState<string>('');
  const [addingWhitelist, setAddingWhitelist] = useState<boolean>(false);

  const loadPastas = useCallback(async () => {
    setLoadingPastas(true);
    try {
      const res = await fetch('/api/admin/acervo/pastas', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.pastas)) {
        setPastas(data.pastas);
      }
      if (res.ok && data.masterPasta) {
        setMasterPasta(data.masterPasta);
      }
    } finally {
      setLoadingPastas(false);
    }
  }, []);

  const loadSubscriptions = useCallback(
    async (nextStatus = statusFilter, nextQ = subQuery) => {
      setLoadingSubs(true);
      try {
        const res = await fetch(
          `/api/admin/acervo/subscriptions?status=${encodeURIComponent(
            nextStatus
          )}&q=${encodeURIComponent(nextQ)}`,
          { cache: 'no-store' }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setSubscriptions(Array.isArray(data.subscriptions) ? data.subscriptions : []);
          setPlans(Array.isArray(data.plans) ? data.plans : []);
          setLogs(Array.isArray(data.logs) ? data.logs : []);
          if (data.syncEnvStatus) {
            setSyncEnvStatus(data.syncEnvStatus);
          }
        }
      } finally {
        setLoadingSubs(false);
      }
    },
    [statusFilter, subQuery]
  );

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await fetch('/api/admin/acervo/config', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.acervoConfig) {
        setConfigForm({ ...DEFAULT_ACERVO_CONFIG, ...data.acervoConfig });
      }
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  const formatInputBrl = (cents: number): string =>
    (Math.round(cents) / 100).toFixed(2).replace('.', ',');

  const parseInputBrlToCents = (raw: string): number => {
    const cleaned = String(raw || '')
      .replace(/[^\d.,]/g, '')
      .replace(/\./g, '')
      .replace(',', '.');
    const num = Number.parseFloat(cleaned);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * 100);
  };

  const loadPlanPrices = useCallback(async () => {
    setLoadingPrices(true);
    try {
      const res = await fetch('/api/admin/acervo/plans', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(data.plans)) {
          setPlans(data.plans);
          const nextMonthly: Record<AcervoPlanSlug, string> = {
            essencial: '19,90',
            completo: '29,90',
            master: '44,90',
          };
          for (const p of data.plans as AcervoPlanoRow[]) {
            if (p.slug === 'essencial' || p.slug === 'completo' || p.slug === 'master') {
              nextMonthly[p.slug] = formatInputBrl(p.price_cents);
            }
          }
          setPriceInputsMonthly(nextMonthly);
        }
        if (data.acervoConfig) {
          const cfg = { ...DEFAULT_ACERVO_CONFIG, ...data.acervoConfig } as AcervoConfig;
          setAnnualEnabledDraft(Boolean(cfg.annual_enabled));
          const ann = cfg.annual_prices_cents || DEFAULT_ANNUAL_PRICES_CENTS;
          setPriceInputsAnnual({
            essencial: formatInputBrl(ann.essencial),
            completo: formatInputBrl(ann.completo),
            master: formatInputBrl(ann.master),
          });
        }
      }
    } finally {
      setLoadingPrices(false);
    }
  }, []);

  const handleSavePlanPrices = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrices(true);
    setPricesFeedback(null);
    try {
      const slugs: AcervoPlanSlug[] = ['essencial', 'completo', 'master'];
      const payloadPlans = slugs.map((slug) => ({
        slug,
        price_cents: parseInputBrlToCents(priceInputsMonthly[slug]),
      }));
      const annualPricesCents = {
        essencial: parseInputBrlToCents(priceInputsAnnual.essencial),
        completo: parseInputBrlToCents(priceInputsAnnual.completo),
        master: parseInputBrlToCents(priceInputsAnnual.master),
      };

      const res = await fetch('/api/admin/acervo/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plans: payloadPlans,
          annual_enabled: annualEnabledDraft,
          annual_prices_cents: annualPricesCents,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setPricesFeedback({
          type: 'err',
          text: data.error || 'Erro ao salvar preços dos planos.',
        });
        return;
      }
      if (Array.isArray(data.plans)) setPlans(data.plans);
      if (data.acervoConfig) {
        setConfigForm({ ...DEFAULT_ACERVO_CONFIG, ...data.acervoConfig });
        setAnnualEnabledDraft(Boolean(data.acervoConfig.annual_enabled));
      }
      setPricesFeedback({
        type: 'ok',
        text:
          data.message ||
          'Preços e modo anual atualizados! Todo o site já exibe os novos valores.',
      });
    } finally {
      setSavingPrices(false);
    }
  };

  useEffect(() => {
    void loadPastas();
    void loadConfig();
    void loadPlanPrices();
  }, [loadPastas, loadConfig, loadPlanPrices]);

  useEffect(() => {
    void loadSubscriptions(statusFilter, subQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handlePastaFieldChange = (
    id: string,
    field: 'drive_folder_id' | 'drive_folder_url' | 'active',
    value: string | boolean
  ) => {
    setPastas((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        if (field === 'drive_folder_id' && typeof value === 'string') {
          const maybeExtracted = value.includes('drive.google.com')
            ? extractDriveFolderId(value)
            : value;
          return {
            ...p,
            drive_folder_id: maybeExtracted,
            drive_folder_url:
              value.includes('drive.google.com') && !p.drive_folder_url
                ? value.trim()
                : p.drive_folder_url,
          };
        }
        return { ...p, [field]: value };
      })
    );
  };

  const handleSavePastas = async () => {
    setSavingPastas(true);
    setPastasFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/pastas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterPasta,
          items: pastas.map((p) => ({
            id: p.id,
            drive_folder_id: p.drive_folder_id,
            drive_folder_url: p.drive_folder_url,
            active: p.active,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPastasFeedback({
          type: 'err',
          text: data.error || 'Erro ao salvar mapa de pastas.',
        });
        return;
      }
      if (Array.isArray(data.pastas)) {
        setPastas(data.pastas);
      }
      if (data.masterPasta) {
        setMasterPasta(data.masterPasta);
      }
      setPastasFeedback({
        type: 'ok',
        text: data.message || 'Mapa de pastas salvo com sucesso!',
      });
    } finally {
      setSavingPastas(false);
    }
  };

  const handleGrantManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantBusy(true);
    setSubFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grant_manual',
          targetEmail: grantEmail,
          googleDriveEmail: grantDriveEmail,
          planSlug: grantPlanSlug,
          selectedPack: grantPlanSlug === 'master' ? 'master' : grantPack,
          selectedTuning:
            grantPlanSlug === 'essencial' ? grantTuning : 'completo',
          days: grantDays,
          notes: grantNotes || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubFeedback({
          type: 'err',
          text: data.error || 'Erro ao conceder assinatura manual.',
        });
        return;
      }
      setSubFeedback({
        type: 'ok',
        text: data.message || 'Assinatura ativada com sucesso!',
      });
      setGrantNotes('');
      await loadSubscriptions(statusFilter, subQuery);
    } finally {
      setGrantBusy(false);
    }
  };

  const handleUpdateSubStatus = async (
    subscriptionId: string,
    status: 'expired' | 'revoked' | 'active'
  ) => {
    setActionSubId(subscriptionId);
    setSubFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_status',
          subscriptionId,
          status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubFeedback({
          type: 'err',
          text: data.error || 'Erro ao atualizar status.',
        });
        return;
      }
      setSubFeedback({
        type: 'ok',
        text: data.message || 'Status atualizado.',
      });
      await loadSubscriptions(statusFilter, subQuery);
    } finally {
      setActionSubId(null);
    }
  };

  const handleResendWelcomeEmail = async (subscriptionId: string) => {
    setResendingSubId(subscriptionId);
    setSubFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/resend-welcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setSubFeedback({
          type: 'err',
          text: data.error || 'Não foi possível reenviar o e-mail de boas-vindas.',
        });
        return;
      }
      setSubFeedback({
        type: 'ok',
        text: data.message || 'E-mail de boas-vindas reenviado com sucesso!',
      });
    } finally {
      setResendingSubId(null);
    }
  };

  const handleCheckExpirations = async () => {
    setCheckingExpirations(true);
    setExpirationSummary(null);
    try {
      const res = await fetch('/api/acervo/check-expirations', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setExpirationSummary({
          type: 'err',
          text: data.error || 'Erro ao verificar vencimentos.',
        });
        return;
      }
      setExpirationSummary({
        type: 'ok',
        text: `Verificação concluída: ${data.expiredCanceledOrPix ?? 0} cancelada(s)/Pix expirada(s), ${data.expiredPastDue ?? 0} past_due expirada(s), ${data.pixReminders3d ?? 0} lembrete(s) 3d enviado(s), ${data.pixReminders0d ?? 0} lembrete(s) do dia enviado(s).`,
      });
      await loadSubscriptions(statusFilter, subQuery);
    } finally {
      setCheckingExpirations(false);
    }
  };

  const handleTriggerDriveSync = async () => {
    setTriggeringSync(true);
    setSyncFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/trigger-sync', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (data.envStatus) {
        setSyncEnvStatus(data.envStatus);
      }
      if (!res.ok || !data.ok) {
        setSyncFeedback({
          type: 'err',
          text:
            data.summary ||
            data.error ||
            'Não foi possível disparar a sincronização no Google Apps Script.',
        });
        return;
      }
      setSyncFeedback({
        type: 'ok',
        text: data.summary || 'Sincronização executada no Google Apps Script!',
      });
      await loadSubscriptions(statusFilter, subQuery);
    } finally {
      setTriggeringSync(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigFeedback(null);
    try {
      const res = await fetch('/api/admin/acervo/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(configForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setConfigFeedback({
          type: 'err',
          text: data.error || 'Erro ao salvar configurações do Acervo.',
        });
        return;
      }
      if (data.acervoConfig) {
        setConfigForm(data.acervoConfig);
      }
      setConfigFeedback({
        type: 'ok',
        text:
          data.message ||
          'Configurações do Acervo salvas e cache invalidado imediatamente!',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const loadWhitelist = useCallback(async () => {
    setLoadingWhitelist(true);
    setWhitelistNotice(null);
    try {
      const res = await fetch('/api/admin/acervo/whitelist', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      setWhitelistLoaded(true);
      if (!res.ok || !data.ok) {
        setWhitelistNotice({
          type: 'err',
          text: data.message || data.error || 'Erro ao consultar a Whitelist na planilha.',
        });
        return;
      }
      if (!data.supported) {
        setWhitelistEntries([]);
        setWhitelistNotice({
          type: 'warn',
          text:
            data.message ||
            'Atualize o Google Apps Script com o comando list_whitelist para visualizar a planilha aqui.',
        });
        return;
      }
      const list = Array.isArray(data.emails) ? (data.emails as WhitelistEntry[]) : [];
      setWhitelistEntries(list);
      setWhitelistNotice({
        type: 'ok',
        text: `${list.length} e-mail(s) carregado(s) da aba Vitalicios_Whitelist.`,
      });
    } finally {
      setLoadingWhitelist(false);
    }
  }, []);

  const handleAddWhitelist = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingWhitelist(true);
    setWhitelistNotice(null);
    try {
      const res = await fetch('/api/admin/acervo/whitelist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newWhitelistEmail,
          origin: newWhitelistOrigin,
          notes: newWhitelistNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setWhitelistNotice({
          type: 'err',
          text: data.error || 'Não foi possível adicionar este e-mail na Whitelist.',
        });
        return;
      }
      setWhitelistNotice({
        type: 'ok',
        text: data.message || 'E-mail adicionado na Vitalicios_Whitelist!',
      });
      setNewWhitelistEmail('');
      setNewWhitelistNotes('');
      await loadWhitelist();
    } finally {
      setAddingWhitelist(false);
    }
  };

  const groupedPastas = useMemo(() => {
    return ACERVO_PACKS.map((pack) => ({
      pack,
      rows: pastas.filter((p) => p.pack_slug === pack.slug),
    }));
  }, [pastas]);

  const filledCount = useMemo(
    () =>
      pastas.filter(
        (p) => isDriveFolderIdFilled(p.drive_folder_id) || Boolean(p.drive_folder_url?.trim())
      ).length,
    [pastas]
  );

  const showcaseVideoId = extractYouTubeVideoId(configForm.showcase_youtube_url);
  const errorLogsCount = useMemo(
    () => logs.filter((l) => l.result === 'error').length,
    [logs]
  );
  const masterFolderConfigured =
    isDriveFolderIdFilled(masterPasta.drive_folder_id) ||
    Boolean(masterPasta.drive_folder_url?.trim());
  const filteredLogs = useMemo(() => {
    const recent30 = logs.slice(0, 30);
    if (logResultFilter === 'all') return recent30;
    return recent30.filter((l) => l.result === logResultFilter);
  }, [logs, logResultFilter]);

  const [manualGrantOpen, setManualGrantOpen] = useState<boolean>(false);
  const [openPackDrawers, setOpenPackDrawers] = useState<Record<string, boolean>>({});
  const togglePackDrawer = (key: string) =>
    setOpenPackDrawers((prev) => ({ ...prev, [key]: !prev[key] }));

  const skippedWhitelistFromLogs = useMemo(
    () =>
      Array.from(
        new Set(
          logs
            .filter((l) => l.result === 'skipped_whitelist')
            .map((l) => l.google_drive_email.trim().toLowerCase())
            .filter(Boolean)
        )
      ),
    [logs]
  );

  const filteredWhitelist = useMemo(() => {
    const q = whitelistQuery.trim().toLowerCase();
    if (!q) return whitelistEntries;
    return whitelistEntries.filter(
      (entry) =>
        entry.email.includes(q) ||
        entry.origin.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q)
    );
  }, [whitelistEntries, whitelistQuery]);

  return (
    <div className="space-y-4">
      {/* Cabeçalho informativo da aba */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-studio-900 border border-zinc-800">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-sax-400" />
            <span>Assinantes Acervo Rubsax</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Painel organizado em gavetas retráteis: clique em qualquer bloco abaixo para abrir ou
            recolher com segurança.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadPastas();
            void loadSubscriptions(statusFilter, subQuery);
            void loadConfig();
            void loadPlanPrices();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-sax-300 border border-zinc-700 active:scale-[0.97] transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recarregar Tudo</span>
        </button>
      </div>

      {/* GAVETA 1 (ABERTA POR PADRÃO): ASSINATURAS (assinaturas_acervo) */}
      <CollapsibleDrawer
        defaultOpen={true}
        title="Assinaturas & Gestão de Assinantes"
        subtitle="Acompanhe forma de pagamento, início, validade, status do Google Drive e visualize como o cliente vê /acervo."
        icon={<Crown className="w-4 h-4" />}
        borderClass="border-sax-500/40"
        badge={
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border bg-sax-500/15 border-sax-500/40 text-sax-300">
            {subscriptions.length} registro(s)
          </span>
        }
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={triggeringSync}
              onClick={() => void handleTriggerDriveSync()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-[11px] font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
            >
              {triggeringSync ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Sincronizar Drive</span>
            </button>
            <button
              type="button"
              disabled={checkingExpirations}
              onClick={() => void handleCheckExpirations()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sax-300 border border-sax-500/40 text-[11px] font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
            >
              {checkingExpirations ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              <span>Verificar vencimentos</span>
            </button>
          </div>
        }
      >
        <div className="p-4 sm:p-5 space-y-5">
          {/* Status das variáveis de ambiente da ponte Google Apps Script (sem revelar valores) */}
          <div className="p-3 rounded-xl bg-studio-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-zinc-300">
              Ponte Google Apps Script (Coolify):
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  syncEnvStatus.hasSyncUrl
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                }`}
              >
                APPS_SCRIPT_SYNC_URL: {syncEnvStatus.hasSyncUrl ? 'Configurada' : 'Ausente'}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  syncEnvStatus.hasSyncSecret
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                }`}
              >
                APPS_SCRIPT_SECRET: {syncEnvStatus.hasSyncSecret ? 'Configurada' : 'Ausente'}
              </span>
            </div>
          </div>

          {syncFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                syncFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
              }`}
            >
              {syncFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{syncFeedback.text}</span>
            </div>
          )}
          {expirationSummary && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                expirationSummary.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {expirationSummary.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{expirationSummary.text}</span>
            </div>
          )}
          {subFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                subFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {subFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{subFeedback.text}</span>
            </div>
          )}

          {/* Filtros e listagem de assinaturas */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                'all',
                'active',
                'past_due',
                'pending_payment',
                'canceled',
                'expired',
                'revoked',
              ].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold border transition ${
                    statusFilter === st
                      ? 'bg-[#D97706] text-studio-950 border-sax-400'
                      : 'bg-studio-950 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
                  }`}
                >
                  {st === 'all' ? 'Todos' : st}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={subQuery}
                  onChange={(e) => setSubQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadSubscriptions(statusFilter, subQuery);
                  }}
                  placeholder="Buscar e-mail..."
                  className="pl-8 pr-2.5 py-1.5 rounded-lg bg-studio-950 border border-zinc-700 text-white text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadSubscriptions(statusFilter, subQuery)}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold border border-zinc-700"
              >
                Filtrar
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="w-full text-xs text-left min-w-[960px]">
              <thead className="bg-studio-950 text-zinc-400">
                <tr>
                  <th className="px-3 py-2.5">Assinante / Drive</th>
                  <th className="px-3 py-2.5">Plano &amp; Seleção</th>
                  <th className="px-3 py-2.5">Forma de Pgto</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Sync Drive</th>
                  <th className="px-3 py-2.5">Início / Expiração</th>
                  <th className="px-3 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {loadingSubs ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-zinc-400">
                      <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                      Carregando assinaturas...
                    </td>
                  </tr>
                ) : subscriptions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                      Nenhuma assinatura encontrada para este filtro.
                    </td>
                  </tr>
                ) : (
                  subscriptions.map((sub) => {
                    const busy = actionSubId === sub.id;
                    const resending = resendingSubId === sub.id;
                    const canResendWelcome =
                      sub.status === 'active' ||
                      sub.status === 'past_due' ||
                      sub.status === 'canceled';
                    const hasSyncError = sub.drive_sync_status === 'error';
                    const startIso = sub.current_period_start || sub.created_at;
                    return (
                      <tr
                        key={sub.id}
                        className={
                          hasSyncError
                            ? 'bg-red-950/30 hover:bg-red-950/45'
                            : 'hover:bg-zinc-900/40'
                        }
                      >
                        <td className="px-3 py-2.5">
                          <p className="font-bold text-white">
                            {sub.user_name || sub.user_email || sub.user_id.slice(0, 8)}
                          </p>
                          <p className="text-[11px] text-zinc-400">{sub.user_email}</p>
                          <p className="text-[11px] font-mono text-sax-300">
                            Drive: {sub.google_drive_email}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-extrabold text-zinc-100">
                            {sub.plan?.name || sub.selected_pack}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {getPackLabel(sub.selected_pack)} •{' '}
                            {getTuningLabel(sub.selected_tuning)}
                          </p>
                        </td>
                        <td className="px-3 py-2.5">
                          {renderPaymentMethodBadge(sub)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              STATUS_BADGE_MAP[sub.status] ||
                              'bg-zinc-800 text-zinc-300 border-zinc-700'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 max-w-[200px]">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              SYNC_BADGE_MAP[sub.drive_sync_status] ||
                              'bg-zinc-800 text-zinc-300 border-zinc-700'
                            }`}
                          >
                            {sub.drive_sync_status}
                          </span>
                          {hasSyncError && sub.drive_sync_error && (
                            <p
                              className="text-[10px] text-red-300 mt-1 break-words leading-snug"
                              title={sub.drive_sync_error}
                            >
                              {sub.drive_sync_error}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-300 whitespace-nowrap space-y-0.5">
                          <p className="text-[11px] text-zinc-400">
                            Início:{' '}
                            <span className="text-zinc-200 font-semibold">
                              {new Date(startIso).toLocaleDateString('pt-BR')}
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Expira:{' '}
                            <strong className="text-white">
                              {sub.current_period_end
                                ? new Date(sub.current_period_end).toLocaleDateString('pt-BR')
                                : '—'}
                            </strong>
                          </p>
                          {sub.status === 'past_due' && sub.grace_until && (
                            <p className="text-[10px] text-amber-300">
                              Tolerância até{' '}
                              {new Date(sub.grace_until).toLocaleDateString('pt-BR')}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              href={`/acervo?previewAs=${sub.user_id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Ver exatamente como este assinante enxerga /acervo (somente leitura)"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sax-300 border border-zinc-600 text-[11px] font-bold transition"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Ver como cliente</span>
                            </Link>
                            {canResendWelcome && (
                              <button
                                type="button"
                                disabled={resending}
                                title="Reenviar e-mail de boas-vindas com links do Drive"
                                onClick={() => void handleResendWelcomeEmail(sub.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 border border-emerald-500/40 text-[11px] font-bold disabled:opacity-50 transition"
                              >
                                {resending ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Mail className="w-3 h-3" />
                                )}
                                <span>Reenviar e-mail</span>
                              </button>
                            )}
                            {sub.status !== 'expired' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateSubStatus(sub.id, 'expired')}
                                className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-600 text-[11px] font-bold disabled:opacity-50"
                              >
                                Expirar
                              </button>
                            )}
                            {sub.status !== 'revoked' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleUpdateSubStatus(sub.id, 'revoked')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-950/70 hover:bg-red-900 border border-red-500/40 text-red-200 text-[11px] font-bold disabled:opacity-50"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Revogar</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Sub-gaveta retrátil para conceder/testar assinatura manual */}
          <div className="rounded-2xl bg-studio-950 border border-sax-500/30 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setManualGrantOpen((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-zinc-900/60 transition"
            >
              <span className="font-extrabold text-sax-300 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4" />
                <span>Conceder / Testar Assinatura Manual</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-sax-400 transition-transform duration-200 ${
                  manualGrantOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {manualGrantOpen && (
              <form
                onSubmit={handleGrantManual}
                className="p-4 border-t border-zinc-800 space-y-3"
              >
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setGrantEmail(adminEmail);
                      if (adminEmail.toLowerCase().endsWith('@gmail.com')) {
                        setGrantDriveEmail(adminEmail.toLowerCase());
                      }
                    }}
                    className="text-[11px] font-bold text-sax-400 hover:underline"
                  >
                    Usar meu e-mail Admin
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="text-zinc-300 font-semibold">E-mail da conta no app</span>
                    <input
                      type="email"
                      required
                      value={grantEmail}
                      onChange={(e) => setGrantEmail(e.target.value)}
                      placeholder="usuario@exemplo.com"
                      className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-300 font-semibold">
                      E-mail Google (Google Drive)
                    </span>
                    <input
                      type="email"
                      required
                      value={grantDriveEmail}
                      onChange={(e) => setGrantDriveEmail(e.target.value)}
                      placeholder="conta@gmail.com"
                      className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-zinc-300 font-semibold">Plano</span>
                    <select
                      value={grantPlanSlug}
                      onChange={(e) => setGrantPlanSlug(e.target.value as AcervoPlanSlug)}
                      className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                    >
                      {(plans.length > 0
                        ? plans
                        : [
                            { slug: 'essencial', name: 'Essencial', price_cents: 1990 },
                            { slug: 'completo', name: 'Completo', price_cents: 2990 },
                            { slug: 'master', name: 'Master', price_cents: 4490 },
                          ]
                      ).map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {p.name} ({formatCentsToBRL(p.price_cents)}/mês)
                        </option>
                      ))}
                    </select>
                  </label>

                  {grantPlanSlug !== 'master' && (
                    <label className="space-y-1">
                      <span className="text-zinc-300 font-semibold">Pacote</span>
                      <select
                        value={grantPack}
                        onChange={(e) => setGrantPack(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                      >
                        {ACERVO_PACKS.map((pk) => (
                          <option key={pk.slug} value={pk.slug}>
                            {pk.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {grantPlanSlug === 'essencial' && (
                    <label className="space-y-1">
                      <span className="text-zinc-300 font-semibold">Afinação</span>
                      <select
                        value={grantTuning}
                        onChange={(e) => setGrantTuning(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                      >
                        {ACERVO_BASE_TUNINGS.map((tn) => (
                          <option key={tn.slug} value={tn.slug}>
                            {tn.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="space-y-1">
                    <span className="text-zinc-300 font-semibold">Validade (dias)</span>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={grantDays}
                      onChange={(e) => setGrantDays(parseInt(e.target.value, 10) || 30)}
                      className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                    />
                  </label>

                  <label className="space-y-1 sm:col-span-2 lg:col-span-3">
                    <span className="text-zinc-300 font-semibold">Observação (opcional)</span>
                    <input
                      type="text"
                      value={grantNotes}
                      onChange={(e) => setGrantNotes(e.target.value)}
                      placeholder="Ex: Teste interno Admin ou cortesia especial"
                      className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={grantBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
                  >
                    {grantBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Crown className="w-3.5 h-3.5" />
                    )}
                    <span>Ativar Assinatura Manual</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </CollapsibleDrawer>

      {/* GAVETA 2 (FECHADA POR PADRÃO): PREÇOS DOS PLANOS & MODO ANUAL */}
      <CollapsibleDrawer
        defaultOpen={false}
        title="Preços dos Planos & Assinatura Anual (12 meses)"
        subtitle="Atualize os valores da Home, /acervo, /planos e checkout do Mercado Pago."
        icon={<CreditCard className="w-4 h-4" />}
        badge={
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              annualEnabledDraft
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            Ess. R$ {priceInputsMonthly.essencial} • Anual:{' '}
            {annualEnabledDraft ? 'Ativo' : 'Desativado'}
          </span>
        }
      >
        <form onSubmit={handleSavePlanPrices} className="p-4 sm:p-5 space-y-5 text-xs">
          {pricesFeedback && (
            <div
              className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                pricesFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {pricesFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{pricesFeedback.text}</span>
            </div>
          )}

          {loadingPrices ? (
            <div className="py-6 text-center text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
              Carregando preços atuais...
            </div>
          ) : (
            <>
              <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-studio-950 border border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annualEnabledDraft}
                  onChange={(e) => setAnnualEnabledDraft(e.target.checked)}
                  className="accent-[#D97706] w-4 h-4 mt-0.5 shrink-0"
                />
                <span>
                  <strong className="text-white block">
                    Habilitar opção Anual (cobrado anualmente no valor de 12 meses)
                  </strong>
                  <span className="text-[11px] text-zinc-400">
                    Enquanto desativado, o site exibe apenas planos mensais. Ao ativar, o seletor
                    Mensal / Anual aparece automaticamente na Home e em /acervo com letras miúdas
                    informando a cobrança anual em parcela única.
                  </span>
                </span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(['essencial', 'completo', 'master'] as AcervoPlanSlug[]).map((slug) => {
                  const title =
                    slug === 'essencial'
                      ? 'Plano Essencial'
                      : slug === 'completo'
                      ? 'Plano Completo'
                      : 'Plano Master';
                  const monthlyCents = parseInputBrlToCents(priceInputsMonthly[slug]);
                  const annualCents = parseInputBrlToCents(priceInputsAnnual[slug]);
                  const equivMonthly = getAnnualMonthlyEquivalentCents(annualCents);
                  const discountPct = getAnnualDiscountPercent(monthlyCents, annualCents);

                  return (
                    <div
                      key={slug}
                      className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-3"
                    >
                      <h4 className="font-extrabold text-white text-sm">{title}</h4>

                      <label className="block space-y-1">
                        <span className="text-zinc-300 font-semibold">
                          Valor Mensal (R$ / mês)
                        </span>
                        <input
                          type="text"
                          value={priceInputsMonthly[slug]}
                          onChange={(e) =>
                            setPriceInputsMonthly((prev) => ({
                              ...prev,
                              [slug]: e.target.value,
                            }))
                          }
                          placeholder="19,90"
                          className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white font-mono"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-zinc-300 font-semibold">
                          Total Anual — 12 meses (R$ / ano)
                        </span>
                        <input
                          type="text"
                          value={priceInputsAnnual[slug]}
                          onChange={(e) =>
                            setPriceInputsAnnual((prev) => ({
                              ...prev,
                              [slug]: e.target.value,
                            }))
                          }
                          placeholder="199,00"
                          className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white font-mono"
                        />
                      </label>

                      <p className="text-[11px] text-emerald-300 font-semibold">
                        Equivale a {formatCentsToBRL(equivMonthly)}/mês
                        {discountPct > 0 ? ` (${discountPct}% OFF)` : ''}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPrices}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold shadow-md disabled:opacity-50 active:scale-[0.97] transition"
                >
                  {savingPrices ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salvar Preços e Modo Anual</span>
                </button>
              </div>
            </>
          )}
        </form>
      </CollapsibleDrawer>

      {/* GAVETA 3 (FECHADA POR PADRÃO + SUB-GAVETAS FECHADAS): MAPA DE PASTAS DO DRIVE */}
      <CollapsibleDrawer
        defaultOpen={false}
        title="Mapa de Pastas do Google Drive (Protegido)"
        subtitle="Recolhido por padrão para evitar cliques acidentais nos IDs das pastas."
        icon={<FolderOpen className="w-4 h-4" />}
        badge={
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              filledCount >= 15 && masterFolderConfigured
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            }`}
          >
            {filledCount}/{pastas.length || 15} OK • Master{' '}
            {masterFolderConfigured ? 'OK' : 'Pend.'}
          </span>
        }
        headerRight={
          <button
            type="button"
            disabled={savingPastas || loadingPastas || pastas.length === 0}
            onClick={() => void handleSavePastas()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-[11px] font-extrabold shadow-md disabled:opacity-50 active:scale-[0.97] transition"
          >
            {savingPastas ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Salvar Pastas</span>
          </button>
        }
      >
        <div className="p-4 sm:p-5 space-y-3">
          {pastasFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                pastasFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {pastasFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{pastasFeedback.text}</span>
            </div>
          )}

          {loadingPastas ? (
            <div className="py-10 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-sax-400" />
              <span>Carregando pastas do Supabase...</span>
            </div>
          ) : pastas.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Nenhuma linha encontrada em <code className="text-zinc-200">acervo_pastas</code>.
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Sub-gaveta: Pasta Única Master (fechada por padrão) */}
              <div className="rounded-xl bg-studio-950 border border-sax-500/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => togglePackDrawer('master')}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ChevronDown
                      className={`w-4 h-4 text-sax-400 shrink-0 transition-transform duration-200 ${
                        openPackDrawers.master ? 'rotate-180' : ''
                      }`}
                    />
                    <Crown className="w-3.5 h-3.5 text-sax-400 shrink-0" />
                    <span className="text-xs font-extrabold text-sax-300 truncate">
                      Pasta Única — Plano Master (1 botão no app e 1 link no e-mail)
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                      masterFolderConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    }`}
                  >
                    {masterFolderConfigured ? 'OK' : 'Pendente'}
                  </span>
                </button>
                {openPackDrawers.master && (
                  <div className="p-4 border-t border-zinc-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-zinc-400">
                        Armazenada em{' '}
                        <code className="text-zinc-200">app_settings.acervo_master_pasta</code>{' '}
                        (invisível ao público; restrita a{' '}
                        <code className="text-zinc-200">service_role</code>).
                      </p>
                      <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={masterPasta.active}
                          onChange={(e) =>
                            setMasterPasta((prev) => ({ ...prev, active: e.target.checked }))
                          }
                          className="accent-[#D97706] w-4 h-4"
                        />
                        <span>Ativa</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                      <input
                        type="text"
                        value={masterPasta.label}
                        onChange={(e) =>
                          setMasterPasta((prev) => ({ ...prev, label: e.target.value }))
                        }
                        placeholder="Nome exibido no botão"
                        className="px-3 py-2 rounded-lg bg-studio-900 border border-zinc-700 text-white"
                      />
                      <input
                        type="text"
                        value={masterPasta.drive_folder_id}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMasterPasta((prev) => ({
                            ...prev,
                            drive_folder_id: val.includes('drive.google.com')
                              ? extractDriveFolderId(val)
                              : val,
                            drive_folder_url: val.includes('drive.google.com')
                              ? val.trim()
                              : prev.drive_folder_url,
                          }));
                        }}
                        placeholder="ID da pasta Master no Drive"
                        className="px-3 py-2 rounded-lg bg-studio-900 border border-zinc-700 text-white font-mono text-[11px]"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={masterPasta.drive_folder_url || ''}
                          onChange={(e) =>
                            setMasterPasta((prev) => ({
                              ...prev,
                              drive_folder_url: e.target.value,
                            }))
                          }
                          placeholder="URL completa da pasta Master"
                          className="w-full px-3 py-2 rounded-lg bg-studio-900 border border-zinc-700 text-zinc-200 text-[11px]"
                        />
                        {masterPasta.drive_folder_url && (
                          <a
                            href={masterPasta.drive_folder_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Abrir pasta Master no Drive"
                            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sax-300 shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 3 Sub-gavetas retráteis: Harpa Cristã, Coleção Gospel, Repertório Geral (todas fechadas por padrão) */}
              {groupedPastas.map(({ pack, rows }) => {
                const isOpen = Boolean(openPackDrawers[pack.slug]);
                const packFilledCount = rows.filter(
                  (p) =>
                    isDriveFolderIdFilled(p.drive_folder_id) ||
                    Boolean(p.drive_folder_url?.trim())
                ).length;
                return (
                  <div
                    key={pack.slug}
                    className="rounded-xl bg-studio-950 border border-zinc-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => togglePackDrawer(pack.slug)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ChevronDown
                          className={`w-4 h-4 text-sax-400 shrink-0 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                        <span className="w-2 h-2 rounded-full bg-sax-400 shrink-0" />
                        <span className="text-xs font-extrabold text-zinc-100 truncate">
                          {pack.name}
                        </span>
                        <span className="text-[11px] font-normal text-zinc-400 hidden sm:inline">
                          ({rows.length} pastas)
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          packFilledCount === rows.length && rows.length > 0
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        }`}
                      >
                        {packFilledCount}/{rows.length} OK
                      </span>
                    </button>

                    {isOpen && (
                      <div className="overflow-x-auto border-t border-zinc-800">
                        <table className="w-full text-xs text-left min-w-[760px]">
                          <thead className="bg-studio-900 text-zinc-400">
                            <tr>
                              <th className="px-3 py-2 w-[210px]">Pasta</th>
                              <th className="px-3 py-2">drive_folder_id</th>
                              <th className="px-3 py-2">drive_folder_url (opcional)</th>
                              <th className="px-3 py-2 w-[90px] text-center">Status</th>
                              <th className="px-3 py-2 w-[70px] text-center">Ativa</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/80">
                            {rows.map((p) => {
                              const configured =
                                isDriveFolderIdFilled(p.drive_folder_id) ||
                                Boolean(p.drive_folder_url?.trim());
                              return (
                                <tr key={p.id} className="hover:bg-zinc-900/40">
                                  <td className="px-3 py-2">
                                    <p className="font-bold text-white">{p.label}</p>
                                    <p className="text-[10px] font-mono text-zinc-500">
                                      {p.pack_slug} / {p.tuning_slug}
                                    </p>
                                  </td>
                                  <td className="px-3 py-2">
                                    <input
                                      type="text"
                                      value={p.drive_folder_id}
                                      onChange={(e) =>
                                        handlePastaFieldChange(
                                          p.id,
                                          'drive_folder_id',
                                          e.target.value
                                        )
                                      }
                                      placeholder="PREENCHER_ID_DA_PASTA"
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-studio-900 border border-zinc-700 text-white font-mono text-[11px] focus:outline-none focus:border-sax-500"
                                    />
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={p.drive_folder_url || ''}
                                        onChange={(e) =>
                                          handlePastaFieldChange(
                                            p.id,
                                            'drive_folder_url',
                                            e.target.value
                                          )
                                        }
                                        placeholder="Gerado automaticamente pelo ID"
                                        className="w-full px-2.5 py-1.5 rounded-lg bg-studio-900 border border-zinc-700 text-zinc-200 text-[11px] focus:outline-none focus:border-sax-500"
                                      />
                                      {p.drive_folder_url && (
                                        <a
                                          href={p.drive_folder_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          title="Abrir pasta no Drive"
                                          className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sax-300 shrink-0"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        configured
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                      }`}
                                    >
                                      {configured ? 'OK' : 'Pendente'}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={p.active}
                                      onChange={(e) =>
                                        handlePastaFieldChange(
                                          p.id,
                                          'active',
                                          e.target.checked
                                        )
                                      }
                                      className="accent-[#D97706] w-4 h-4 cursor-pointer"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CollapsibleDrawer>

      {/* GAVETA 4 (FECHADA POR PADRÃO): LOGS DE SINCRONIZAÇÃO */}
      <CollapsibleDrawer
        defaultOpen={false}
        title="Logs de Sincronização do Google Drive"
        subtitle="Últimos 30 registros de grant/revoke enviados pelo Google Apps Script."
        icon={<Clock className="w-4 h-4" />}
        badge={
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              errorLogsCount > 0
                ? 'bg-red-500/15 border-red-500/40 text-red-300'
                : 'bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            {logs.length} log(s){errorLogsCount > 0 ? ` • ${errorLogsCount} erro(s)` : ''}
          </span>
        }
      >
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-1.5 text-[11px]">
            {(['all', 'ok', 'skipped_whitelist', 'error'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setLogResultFilter(f)}
                className={`px-2.5 py-0.5 rounded-lg font-bold border transition ${
                  logResultFilter === f
                    ? 'bg-[#D97706] text-studio-950 border-sax-400'
                    : 'bg-studio-950 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
                }`}
              >
                {f === 'all' ? 'Todos' : f}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto max-h-[300px] overflow-y-auto rounded-xl border border-zinc-800">
            <table className="w-full text-xs text-left min-w-[680px]">
              <thead className="bg-studio-950 text-zinc-400 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Ação</th>
                  <th className="px-3 py-2">E-mail Google</th>
                  <th className="px-3 py-2">Pasta ID</th>
                  <th className="px-3 py-2">Resultado</th>
                  <th className="px-3 py-2">Detalhes</th>
                  <th className="px-3 py-2">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-zinc-500">
                      {logs.length === 0
                        ? 'Nenhum log registrado ainda.'
                        : 'Nenhum log encontrado para este filtro.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr
                      key={log.id}
                      className={
                        log.result === 'error'
                          ? 'bg-red-950/25 hover:bg-red-950/40'
                          : 'hover:bg-zinc-900/40'
                      }
                    >
                      <td className="px-3 py-2 font-mono font-bold text-sax-300">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 font-mono">{log.google_drive_email}</td>
                      <td className="px-3 py-2 font-mono text-zinc-400">
                        {log.drive_folder_id}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            log.result === 'ok'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : log.result === 'skipped_whitelist'
                              ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                              : 'bg-red-500/15 border-red-500/35 text-red-300'
                          }`}
                        >
                          {log.result}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-zinc-400 truncate max-w-[240px]">
                        {log.details || '—'}
                      </td>
                      <td className="px-3 py-2 text-zinc-400 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleDrawer>

      {/* GAVETA 5 (FECHADA POR PADRÃO): CONFIGURAÇÕES DO ACERVO (acervo_config) */}
      <CollapsibleDrawer
        defaultOpen={false}
        title="Configurações Dinâmicas (acervo_config)"
        subtitle="Tolerância de atraso, cooldown de trocas, Pix 30d e vídeo de apresentação da Home."
        icon={<Sliders className="w-4 h-4" />}
        badge={
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              configForm.enabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            Acervo: {configForm.enabled ? 'Ativo' : 'Off'} • Pix:{' '}
            {configForm.pix_30d_enabled ? 'Ativo' : 'Off'}
          </span>
        }
      >
        <form onSubmit={handleSaveConfig} className="p-4 sm:p-5 space-y-4 text-xs">
          {configFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                configFeedback.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {configFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{configFeedback.text}</span>
            </div>
          )}

          {loadingConfig ? (
            <div className="py-6 text-center text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
              Carregando configurações...
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-white">
                  <input
                    type="checkbox"
                    checked={configForm.enabled}
                    onChange={(e) =>
                      setConfigForm((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="accent-[#D97706] w-4 h-4"
                  />
                  <span>Habilitar Área do Acervo (enabled)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer font-bold text-white">
                  <input
                    type="checkbox"
                    checked={configForm.pix_30d_enabled}
                    onChange={(e) =>
                      setConfigForm((prev) => ({
                        ...prev,
                        pix_30d_enabled: e.target.checked,
                      }))
                    }
                    className="accent-[#D97706] w-4 h-4"
                  />
                  <span>Permitir Pix 30 dias avulso (pix_30d_enabled)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-zinc-300 font-semibold">
                    Tolerância de atraso (grace_days)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={configForm.grace_days}
                    onChange={(e) =>
                      setConfigForm((prev) => ({
                        ...prev,
                        grace_days: parseInt(e.target.value, 10) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-300 font-semibold">
                    Cooldown troca de e-mail (dias)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={configForm.email_change_cooldown_days}
                    onChange={(e) =>
                      setConfigForm((prev) => ({
                        ...prev,
                        email_change_cooldown_days: parseInt(e.target.value, 10) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-300 font-semibold">
                    Cooldown troca pacote/afinação (dias)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={configForm.selection_change_cooldown_days}
                    onChange={(e) =>
                      setConfigForm((prev) => ({
                        ...prev,
                        selection_change_cooldown_days: parseInt(e.target.value, 10) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-zinc-300 font-semibold flex items-center gap-1.5">
                  <PlayCircle className="w-3.5 h-3.5 text-red-400" />
                  <span>Vídeo YouTube da vitrine (showcase_youtube_url)</span>
                  {configForm.showcase_youtube_url.trim() && (
                    <span
                      className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        showcaseVideoId
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-red-500/15 border-red-500/35 text-red-300'
                      }`}
                    >
                      {showcaseVideoId ? `ID válido: ${showcaseVideoId}` : 'Link inválido'}
                    </span>
                  )}
                </span>
                <input
                  type="text"
                  value={configForm.showcase_youtube_url}
                  onChange={(e) =>
                    setConfigForm((prev) => ({
                      ...prev,
                      showcase_youtube_url: e.target.value,
                    }))
                  }
                  placeholder="https://www.youtube.com/watch?v=... (opcional)"
                  className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white font-mono"
                />
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold shadow-md disabled:opacity-50 active:scale-[0.97] transition"
                >
                  {savingConfig ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salvar Configurações do Acervo</span>
                </button>
              </div>
            </>
          )}
        </form>
      </CollapsibleDrawer>

      {/* GAVETA 6 (FECHADA POR PADRÃO): WHITELIST DE VITALÍCIOS & YOUTUBE */}
      <CollapsibleDrawer
        defaultOpen={false}
        title="Whitelist de Vitalícios & YouTube (Vitalicios_Whitelist)"
        subtitle="E-mails protegidos contra revogação automática (Membros Nível 3 e vitalícios da Yampi)."
        icon={<ShieldCheck className="w-4 h-4" />}
        badge={
          whitelistLoaded ? (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border bg-sky-500/15 border-sky-500/40 text-sky-300">
              {whitelistEntries.length} e-mail(s)
            </span>
          ) : undefined
        }
        headerRight={
          <button
            type="button"
            disabled={loadingWhitelist}
            onClick={() => void loadWhitelist()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-[11px] font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
          >
            {loadingWhitelist ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{whitelistLoaded ? 'Atualizar Planilha' : 'Consultar Planilha'}</span>
          </button>
        }
      >
        <div className="p-4 sm:p-5 space-y-5 text-xs">
          {whitelistNotice && (
            <div
              className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                whitelistNotice.type === 'ok'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : whitelistNotice.type === 'warn'
                  ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                  : 'bg-red-950/60 border-red-500/40 text-red-200'
              }`}
            >
              {whitelistNotice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{whitelistNotice.text}</span>
            </div>
          )}

          {/* Adicionar novo e-mail protegido na aba Vitalicios_Whitelist */}
          <form
            onSubmit={handleAddWhitelist}
            className="p-4 rounded-2xl bg-studio-950 border border-emerald-500/30 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <label className="space-y-1 md:col-span-4">
              <span className="text-zinc-300 font-semibold">E-mail Google protegido</span>
              <input
                type="email"
                required
                value={newWhitelistEmail}
                onChange={(e) => setNewWhitelistEmail(e.target.value)}
                placeholder="cliente@gmail.com"
                className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
              />
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="text-zinc-300 font-semibold">Origem</span>
              <select
                value={newWhitelistOrigin}
                onChange={(e) => setNewWhitelistOrigin(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
              >
                <option value="Yampi Vitalício">Yampi Vitalício</option>
                <option value="YouTube Nível 3">YouTube Nível 3</option>
                <option value="Cortesia VIP">Cortesia VIP</option>
                <option value="Manual Admin">Manual Admin</option>
              </select>
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="text-zinc-300 font-semibold">Observação (opcional)</span>
              <input
                type="text"
                value={newWhitelistNotes}
                onChange={(e) => setNewWhitelistNotes(e.target.value)}
                placeholder="Ex: Harpa Cristã Vitalício"
                className="w-full px-3 py-2 rounded-xl bg-studio-900 border border-zinc-700 text-white"
              />
            </label>
            <button
              type="submit"
              disabled={addingWhitelist}
              className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-studio-950 font-extrabold disabled:opacity-50"
            >
              {addingWhitelist ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>Adicionar</span>
            </button>
          </form>

          {/* Resumo rápido de e-mails já protegidos detectados nos logs */}
          {skippedWhitelistFromLogs.length > 0 && (
            <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-500/35 text-sky-200">
              <p className="font-bold mb-1">
                Protegidos recentemente nos logs ({skippedWhitelistFromLogs.length}):
              </p>
              <p className="font-mono text-[11px] break-all text-sky-300">
                {skippedWhitelistFromLogs.join(', ')}
              </p>
            </div>
          )}

          {/* Busca + tabela da planilha */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-zinc-300">
              E-mails na planilha:{' '}
              <span className="text-sax-400 font-mono">{whitelistEntries.length}</span>
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={whitelistQuery}
                onChange={(e) => setWhitelistQuery(e.target.value)}
                placeholder="Filtrar e-mail na Whitelist..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-studio-950 border border-zinc-700 text-white text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[280px] overflow-y-auto rounded-xl border border-zinc-800">
            <table className="w-full text-xs text-left min-w-[560px]">
              <thead className="bg-studio-950 text-zinc-400 sticky top-0">
                <tr>
                  <th className="px-3 py-2">E-mail Google</th>
                  <th className="px-3 py-2">Origem / Produto</th>
                  <th className="px-3 py-2">Data / Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {!whitelistLoaded ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-zinc-500">
                      Clique em <strong>&ldquo;Consultar Planilha&rdquo;</strong> acima para
                      carregar os e-mails diretamente do Google Sheets.
                    </td>
                  </tr>
                ) : filteredWhitelist.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-zinc-500">
                      Nenhum e-mail encontrado na Whitelist para este filtro.
                    </td>
                  </tr>
                ) : (
                  filteredWhitelist.map((entry, idx) => (
                    <tr key={`${entry.email}-${idx}`} className="hover:bg-zinc-900/40">
                      <td className="px-3 py-2 font-mono text-emerald-300 font-semibold">
                        {entry.email}
                      </td>
                      <td className="px-3 py-2 text-zinc-200">{entry.origin || '—'}</td>
                      <td className="px-3 py-2 text-zinc-400">
                        {[entry.addedAt, entry.notes].filter(Boolean).join(' • ') || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleDrawer>
    </div>
  );
}
