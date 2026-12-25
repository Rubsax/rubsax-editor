'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AuthModal from './AuthModal';
import { useAuth } from './AuthProvider';
import {
  ACERVO_BASE_TUNINGS,
  ACERVO_PACKS,
  type AcervoConfig,
  type AcervoPlanSlug,
  type AcervoPlanoRow,
  type AssinaturaAcervoWithPlan,
  type AuthorizedAcervoFolder,
  type CooldownEvaluation,
  DEFAULT_ACERVO_CONFIG,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  GOOGLE_DRIVE_EMAIL_WARNING,
  formatCentsToBRL,
  getPackLabel,
  getSuggestedGoogleDriveEmail,
  getTuningLabel,
  isValidPlanSlug,
  validateAndNormalizeGoogleDriveEmail,
} from '@/lib/acervo';
import { extractYouTubeVideoId, getYouTubeEmbedUrl } from '@/lib/youtube';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  FolderOpen,
  Info,
  Loader2,
  LogIn,
  Mail,
  Music,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
} from 'lucide-react';

interface AcervoMeResponse {
  user: {
    id: string;
    email: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
  isDev: boolean;
  plans: AcervoPlanoRow[];
  acervoConfig: AcervoConfig;
  subscription: AssinaturaAcervoWithPlan | null;
  isEntitled: boolean;
  authorizedFolders: AuthorizedAcervoFolder[];
  cooldowns: {
    email: CooldownEvaluation;
    selection: CooldownEvaluation;
  };
}

function getPlanSlugFromSubscription(
  sub: AssinaturaAcervoWithPlan | null
): AcervoPlanSlug {
  if (!sub) return 'completo';
  if (isValidPlanSlug(sub.plan?.slug)) return sub.plan.slug;
  if (sub.selected_pack === 'master') return 'master';
  if (sub.selected_tuning === 'completo') return 'completo';
  return 'essencial';
}

function renderDriveSyncBadge(status?: string) {
  if (status === 'synced') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Liberado</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-extrabold">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Erro na sincronização</span>
      </span>
    );
  }
  if (status === 'revoked') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-300 text-xs font-bold">
        <span>Revogado</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-extrabold">
      <Clock className="w-3.5 h-3.5" />
      <span>Sincronizando acesso</span>
    </span>
  );
}

export default function AcervoClient({
  initialPlans,
  initialConfig,
}: {
  initialPlans: AcervoPlanoRow[];
  initialConfig: AcervoConfig;
}) {
  const { user: ctxUser, isDev: ctxIsDev, refreshAuth, setAuthUserImmediate } = useAuth();

  const [loading, setLoading] = useState<boolean>(true);
  const [plans, setPlans] = useState<AcervoPlanoRow[]>(
    initialPlans.length > 0 ? initialPlans : DEFAULT_ACERVO_PLANS_FALLBACK
  );
  const [acervoConfig, setAcervoConfig] = useState<AcervoConfig>(
    initialConfig || DEFAULT_ACERVO_CONFIG
  );
  const [isDev, setIsDev] = useState<boolean>(ctxIsDev);
  const [subscription, setSubscription] = useState<AssinaturaAcervoWithPlan | null>(null);
  const [isEntitled, setIsEntitled] = useState<boolean>(false);
  const [authorizedFolders, setAuthorizedFolders] = useState<AuthorizedAcervoFolder[]>([]);
  const [emailCooldown, setEmailCooldown] = useState<CooldownEvaluation | null>(null);
  const [selectionCooldown, setSelectionCooldown] = useState<CooldownEvaluation | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  // Estado da vitrine (quando NÃO tem assinatura ativa)
  const [selectedPlanSlug, setSelectedPlanSlug] = useState<AcervoPlanSlug>('completo');
  const [selectedPack, setSelectedPack] = useState<string>('harpa');
  const [selectedTuning, setSelectedTuning] = useState<string>('mib');
  const [driveEmailInput, setDriveEmailInput] = useState<string>(() =>
    getSuggestedGoogleDriveEmail(ctxUser?.email)
  );
  const [simulating, setSimulating] = useState<boolean>(false);
  const [showcaseMsg, setShowcaseMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Estado dos formulários do assinante ativo
  const [newDriveEmail, setNewDriveEmail] = useState<string>('');
  const [updatingEmail, setUpdatingEmail] = useState<boolean>(false);
  const [emailFeedback, setEmailFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [newPack, setNewPack] = useState<string>('harpa');
  const [newTuning, setNewTuning] = useState<string>('mib');
  const [updatingSelection, setUpdatingSelection] = useState<boolean>(false);
  const [selectionFeedback, setSelectionFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [endingTest, setEndingTest] = useState<boolean>(false);

  const loadAcervoMe = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/acervo/me', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AcervoMeResponse;

      if (Array.isArray(data.plans) && data.plans.length > 0) {
        setPlans(data.plans);
      }
      if (data.acervoConfig) {
        setAcervoConfig(data.acervoConfig);
      }
      setIsDev(Boolean(data.isDev));
      setSubscription(data.subscription || null);
      setIsEntitled(Boolean(data.isEntitled));
      setAuthorizedFolders(
        Array.isArray(data.authorizedFolders) ? data.authorizedFolders : []
      );
      setEmailCooldown(data.cooldowns?.email || null);
      setSelectionCooldown(data.cooldowns?.selection || null);

      if (data.subscription && data.isEntitled) {
        setNewDriveEmail(data.subscription.google_drive_email || '');
        if (data.subscription.selected_pack !== 'master') {
          setNewPack(data.subscription.selected_pack);
        }
        if (data.subscription.selected_tuning !== 'completo') {
          setNewTuning(data.subscription.selected_tuning);
        }
      } else if (data.user?.email) {
        setDriveEmailInput((prev) => prev || getSuggestedGoogleDriveEmail(data.user?.email));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAcervoMe();
  }, [loadAcervoMe]);

  useEffect(() => {
    if (ctxUser?.email && !driveEmailInput) {
      const suggested = getSuggestedGoogleDriveEmail(ctxUser.email);
      if (suggested) setDriveEmailInput(suggested);
    }
  }, [ctxUser?.email, driveEmailInput]);

  const driveEmailValidation = useMemo(
    () => validateAndNormalizeGoogleDriveEmail(driveEmailInput),
    [driveEmailInput]
  );

  const newDriveEmailValidation = useMemo(
    () => validateAndNormalizeGoogleDriveEmail(newDriveEmail),
    [newDriveEmail]
  );

  const showcaseVideoId = useMemo(
    () => extractYouTubeVideoId(acervoConfig.showcase_youtube_url || ''),
    [acervoConfig.showcase_youtube_url]
  );

  const activePlanObj = useMemo(
    () => plans.find((p) => p.slug === selectedPlanSlug) || plans[1] || plans[0],
    [plans, selectedPlanSlug]
  );

  const subscriberPlanSlug = useMemo(
    () => getPlanSlugFromSubscription(subscription),
    [subscription]
  );

  const handleSimulateAdminActivation = async () => {
    setShowcaseMsg(null);
    if (!driveEmailValidation.valid) {
      setShowcaseMsg({
        type: 'err',
        text:
          driveEmailValidation.error ||
          'Informe um e-mail Google válido antes de simular a ativação.',
      });
      return;
    }

    setSimulating(true);
    try {
      const res = await fetch('/api/admin/acervo/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grant_manual',
          selfOnly: true,
          planSlug: selectedPlanSlug,
          selectedPack: selectedPlanSlug === 'master' ? 'master' : selectedPack,
          selectedTuning:
            selectedPlanSlug === 'essencial' ? selectedTuning : 'completo',
          googleDriveEmail: driveEmailValidation.email,
          days: 30,
          notes: 'Simulação de teste Admin (/acervo)',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setShowcaseMsg({
          type: 'err',
          text: data.error || 'Falha ao simular ativação.',
        });
        return;
      }

      await Promise.all([refreshAuth(), loadAcervoMe()]);
    } finally {
      setSimulating(false);
    }
  };

  const handleEndAdminSimulation = async () => {
    if (!subscription) return;
    setEndingTest(true);
    try {
      await fetch('/api/admin/acervo/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_status',
          subscriptionId: subscription.id,
          status: 'expired',
        }),
      });
      await Promise.all([refreshAuth(), loadAcervoMe()]);
    } finally {
      setEndingTest(false);
    }
  };

  const handleUpdateDriveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailFeedback(null);

    if (!newDriveEmailValidation.valid) {
      setEmailFeedback({
        type: 'err',
        text: newDriveEmailValidation.error || 'Informe um e-mail Google válido.',
      });
      return;
    }

    setUpdatingEmail(true);
    try {
      const res = await fetch('/api/acervo/update-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleDriveEmail: newDriveEmailValidation.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmailFeedback({
          type: 'err',
          text: data.error || 'Não foi possível atualizar o e-mail Google.',
        });
        return;
      }
      setEmailFeedback({
        type: 'ok',
        text: data.message || 'E-mail Google atualizado com sucesso!',
      });
      await Promise.all([refreshAuth(), loadAcervoMe()]);
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handleUpdateSelection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSelectionFeedback(null);
    setUpdatingSelection(true);
    try {
      const res = await fetch('/api/acervo/update-selection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedPack: newPack,
          selectedTuning:
            subscriberPlanSlug === 'essencial' ? newTuning : 'completo',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSelectionFeedback({
          type: 'err',
          text: data.error || 'Não foi possível atualizar pacote/afinação.',
        });
        return;
      }
      setSelectionFeedback({
        type: 'ok',
        text: data.message || 'Pacote/afinação atualizado com sucesso!',
      });
      await Promise.all([refreshAuth(), loadAcervoMe()]);
    } finally {
      setUpdatingSelection(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="w-7 h-7 animate-spin text-sax-400" />
        <span className="text-xs sm:text-sm font-semibold">
          Carregando Área do Acervo Rubsax...
        </span>
      </div>
    );
  }

  // Aviso discreto se o Acervo estiver desativado para usuários comuns
  if (!acervoConfig.enabled && !isDev && !isEntitled) {
    return (
      <div className="max-w-xl mx-auto p-8 rounded-3xl bg-studio-900 border border-amber-500/40 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
          <Wrench className="w-7 h-7 text-amber-400" />
        </div>
        <h2 className="text-lg font-extrabold text-white">
          Área do Acervo em atualização
        </h2>
        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
          Estamos finalizando os ajustes da Área de Assinantes do Acervo Rubsax. Enquanto isso,
          continue usando normalmente o Rubsax Transposer!
        </p>
        <Link
          href="/?view=editor"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-xs font-extrabold"
        >
          <Sliders className="w-4 h-4" />
          <span>Ir para o Rubsax Transposer</span>
        </Link>
      </div>
    );
  }

  // =========================================================================
  // ESTADO 1: ASSINANTE COM ACESSO ATIVO (active ou past_due dentro da tolerância)
  // =========================================================================
  if (isEntitled && subscription) {
    const isPastDue = subscription.status === 'past_due';
    const validUntilIso = isPastDue
      ? subscription.grace_until
      : subscription.current_period_end;
    const planDisplayName =
      subscription.plan?.name ||
      DEFAULT_ACERVO_PLANS_FALLBACK.find((p) => p.slug === subscriberPlanSlug)?.name ||
      'Acervo Rubsax';

    const emailChangeBlocked = Boolean(emailCooldown && !emailCooldown.allowed);
    const selectionChangeBlocked = Boolean(
      selectionCooldown && !selectionCooldown.allowed
    );

    return (
      <div className="space-y-6">
        {/* Card principal do plano ativo */}
        <section className="rounded-3xl bg-gradient-to-br from-studio-900 via-studio-900 to-sax-500/10 border border-sax-500/45 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/20 border border-sax-500/45 text-sax-300 text-[11px] font-extrabold uppercase tracking-wider">
                  <Crown className="w-3.5 h-3.5" />
                  <span>Plano {planDisplayName}</span>
                </span>
                {renderDriveSyncBadge(subscription.drive_sync_status)}
                {isPastDue && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-200 text-xs font-extrabold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Período de Tolerância</span>
                  </span>
                )}
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Sua assinatura do Acervo está ativa!
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300">
                <strong>Pacote:</strong> {getPackLabel(subscription.selected_pack)} •{' '}
                <strong>Afinação:</strong> {getTuningLabel(subscription.selected_tuning)}
              </p>
              <p className="text-xs text-zinc-400">
                {isPastDue ? 'Tolerância de acesso até ' : 'Válido até '}
                <strong className="text-zinc-200">
                  {validUntilIso
                    ? new Date(validUntilIso).toLocaleDateString('pt-BR')
                    : '—'}
                </strong>{' '}
                • E-mail Google vinculado:{' '}
                <strong className="text-sax-300 font-mono">
                  {subscription.google_drive_email}
                </strong>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Link
                href="/?view=editor"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-sax-500/25 active:scale-[0.97] transition"
              >
                <Sliders className="w-4 h-4" />
                <span>Abrir Rubsax Transposer (PRO Liberado)</span>
              </Link>
              {isDev && (
                <button
                  type="button"
                  disabled={endingTest}
                  onClick={() => void handleEndAdminSimulation()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-200 text-xs font-bold disabled:opacity-50"
                >
                  {endingTest ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Encerrar Teste Admin</span>
                </button>
              )}
            </div>
          </div>

          {/* Aviso educativo discreto contra repasse de arquivos */}
          <div className="p-3.5 rounded-2xl bg-studio-950/80 border border-zinc-800 flex items-start gap-2.5 text-[11px] sm:text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-sax-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-zinc-200">Uso pessoal e intransferível:</strong> as pastas
              são liberadas em modo Leitor exclusivamente para a sua conta Google. Não repasse os
              arquivos a terceiros — assim você apoia as atualizações semanais contínuas do acervo.
            </span>
          </div>
        </section>

        {/* Lista de Pastas Liberadas no Google Drive */}
        <section className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-sax-400" />
                <span>Suas Pastas Liberadas no Google Drive</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Acesse os arquivos PDF, playbacks MP3 e editáveis .mscz diretamente no Google Drive.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAcervoMe()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 border border-zinc-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Atualizar</span>
            </button>
          </div>

          {authorizedFolders.length === 0 ? (
            <div className="p-6 rounded-2xl bg-studio-950 border border-zinc-800 text-center text-xs text-zinc-400">
              Nenhuma pasta ativa está mapeada para esta seleção ainda. Configure os IDs na aba
              <strong className="text-sax-300"> Assinantes Acervo</strong> do painel{' '}
              <code>/admin</code>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {authorizedFolders.map((folder) => (
                <div
                  key={`${folder.pack_slug}-${folder.tuning_slug}`}
                  className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 hover:border-sax-500/45 transition flex flex-col justify-between gap-3"
                >
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sax-400">
                      {folder.pack_slug} • {folder.tuning_slug}
                    </span>
                    <h4 className="text-sm font-extrabold text-white mt-0.5">
                      {folder.label}
                    </h4>
                  </div>

                  {folder.drive_folder_url ? (
                    <a
                      href={folder.drive_folder_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sax-500/15 hover:bg-sax-500/25 border border-sax-500/40 text-sax-300 text-xs font-extrabold transition"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>Abrir Pasta no Drive</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <div className="px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/30 text-[11px] text-amber-200 text-center font-semibold">
                      Link em configuração pelo administrador
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Formulários de Gerenciamento: E-mail Google e Pacote/Afinação */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Gerenciar E-mail Google */}
          <form
            onSubmit={handleUpdateDriveEmail}
            className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-6 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-sax-400" />
                <span>E-mail Google do Drive</span>
              </h3>
              <p className="text-zinc-400 mt-1 leading-relaxed">
                {GOOGLE_DRIVE_EMAIL_WARNING}
              </p>
            </div>

            {emailChangeBlocked && emailCooldown?.availableAt && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  Cooldown ativo: próxima troca liberada em{' '}
                  <strong>
                    {new Date(emailCooldown.availableAt).toLocaleDateString('pt-BR')}
                  </strong>{' '}
                  ({emailCooldown.remainingDays} dia(s) restante(s)).
                </span>
              </div>
            )}

            {emailFeedback && (
              <div
                className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                  emailFeedback.type === 'ok'
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                    : 'bg-red-950/60 border-red-500/40 text-red-200'
                }`}
              >
                {emailFeedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{emailFeedback.text}</span>
              </div>
            )}

            <label className="block space-y-1.5">
              <span className="font-semibold text-zinc-300">
                Novo e-mail Google (trava de {acervoConfig.email_change_cooldown_days} dias)
              </span>
              <input
                type="email"
                required
                disabled={emailChangeBlocked || updatingEmail}
                value={newDriveEmail}
                onChange={(e) => setNewDriveEmail(e.target.value)}
                placeholder="seunome@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-zinc-700 text-white disabled:opacity-50 focus:outline-none focus:border-sax-500"
              />
              {newDriveEmail.trim() && newDriveEmailValidation.valid && newDriveEmailValidation.isNonGmailDomain && (
                <p className="text-[11px] text-amber-300">
                  Atenção: certifique-se de que este e-mail pertence a uma conta Google Workspace
                  (e-mails Outlook/Hotmail sem conta Google não abrem pastas restritas do Drive).
                </p>
              )}
            </label>

            <button
              type="submit"
              disabled={emailChangeBlocked || updatingEmail}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
            >
              {updatingEmail && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Atualizar E-mail Google</span>
            </button>
          </form>

          {/* Gerenciar Pacote / Afinação */}
          <form
            onSubmit={handleUpdateSelection}
            className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-6 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Music className="w-4 h-4 text-sax-400" />
                <span>Trocar Pacote ou Afinação</span>
              </h3>
              <p className="text-zinc-400 mt-1 leading-relaxed">
                {subscriberPlanSlug === 'master'
                  ? 'Seu plano Master já libera automaticamente todos os 3 pacotes e todas as 4 afinações!'
                  : subscriberPlanSlug === 'completo'
                  ? `No plano Completo você pode trocar de pacote a cada ${acervoConfig.selection_change_cooldown_days} dias, mantendo todas as 4 afinações.`
                  : `No plano Essencial você pode trocar seu pacote e/ou afinação a cada ${acervoConfig.selection_change_cooldown_days} dias.`}
              </p>
            </div>

            {subscriberPlanSlug === 'master' ? (
              <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/35 text-emerald-200 flex items-center gap-2.5 font-semibold">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>Acesso total liberado: Harpa Cristã, Coleção Gospel e Repertório Geral.</span>
              </div>
            ) : (
              <>
                {selectionChangeBlocked && selectionCooldown?.availableAt && (
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 flex items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      Cooldown ativo: próxima troca liberada em{' '}
                      <strong>
                        {new Date(selectionCooldown.availableAt).toLocaleDateString('pt-BR')}
                      </strong>{' '}
                      ({selectionCooldown.remainingDays} dia(s) restante(s)).
                    </span>
                  </div>
                )}

                {selectionFeedback && (
                  <div
                    className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                      selectionFeedback.type === 'ok'
                        ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                        : 'bg-red-950/60 border-red-500/40 text-red-200'
                    }`}
                  >
                    {selectionFeedback.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{selectionFeedback.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1.5">
                    <span className="font-semibold text-zinc-300">Pacote</span>
                    <select
                      disabled={selectionChangeBlocked || updatingSelection}
                      value={newPack}
                      onChange={(e) => setNewPack(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-studio-950 border border-zinc-700 text-white disabled:opacity-50"
                    >
                      {ACERVO_PACKS.map((pk) => (
                        <option key={pk.slug} value={pk.slug}>
                          {pk.shortName}
                        </option>
                      ))}
                    </select>
                  </label>

                  {subscriberPlanSlug === 'essencial' && (
                    <label className="space-y-1.5">
                      <span className="font-semibold text-zinc-300">Afinação</span>
                      <select
                        disabled={selectionChangeBlocked || updatingSelection}
                        value={newTuning}
                        onChange={(e) => setNewTuning(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-studio-950 border border-zinc-700 text-white disabled:opacity-50"
                      >
                        {ACERVO_BASE_TUNINGS.map((tn) => (
                          <option key={tn.slug} value={tn.slug}>
                            {tn.shortName}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={selectionChangeBlocked || updatingSelection}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
                >
                  {updatingSelection && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Salvar Nova Seleção</span>
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ESTADO 2: VITRINE DOS 3 NÍVEIS MENSAIS (SEM PLANO ANUAL / SEM TRIAL)
  // =========================================================================
  return (
    <div className="space-y-8">
      {/* Vídeo opcional da vitrine configurado em /admin */}
      {showcaseVideoId && (
        <section className="max-w-3xl mx-auto rounded-3xl overflow-hidden border border-zinc-800 bg-studio-900 shadow-2xl">
          <div className="aspect-video w-full">
            <iframe
              src={getYouTubeEmbedUrl(showcaseVideoId)}
              title="Conheça o Acervo Rubsax"
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </section>
      )}

      {/* Cards dos 3 Planos Mensais */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {plans.map((plan) => {
          const isSelected = selectedPlanSlug === plan.slug;
          const isRecommended = plan.slug === 'completo';
          return (
            <button
              key={plan.slug}
              type="button"
              onClick={() => setSelectedPlanSlug(plan.slug)}
              className={`text-left rounded-3xl p-5 sm:p-6 border-2 transition-all flex flex-col justify-between gap-5 ${
                isSelected
                  ? 'bg-gradient-to-b from-sax-500/15 to-studio-900 border-sax-500 shadow-xl shadow-sax-500/15'
                  : 'bg-studio-900 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      isRecommended
                        ? 'bg-sax-500 text-studio-950'
                        : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                    }`}
                  >
                    {isRecommended && <Sparkles className="w-3 h-3" />}
                    <span>{plan.slug === 'master' ? 'Acervo Completo' : isRecommended ? 'Mais Popular' : 'Mensal'}</span>
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-sax-400">
                      <Check className="w-4 h-4" />
                      <span>Selecionado</span>
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-xl font-extrabold text-white">{plan.name}</h2>
                  <p className="text-3xl font-black text-sax-400 mt-1">
                    {formatCentsToBRL(plan.price_cents)}
                    <span className="text-xs font-semibold text-zinc-400"> / mês</span>
                  </p>
                  <p className="text-[11px] text-emerald-300 font-semibold mt-1">
                    Sem fidelidade • Cancele quando quiser
                  </p>
                </div>

                <ul className="space-y-2 text-xs text-zinc-200 pt-3 border-t border-zinc-800">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-sax-400 shrink-0 mt-0.5" />
                    <span>{plan.description}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Rubsax Transposer PRO</strong> incluso (5 gavetas, Tela Cheia e PDF
                      limpo)
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>PDF + playback MP3 + editável .mscz no Google Drive (modo leitor)</span>
                  </li>
                </ul>
              </div>

              <div
                className={`w-full py-2.5 rounded-xl text-center text-xs font-extrabold ${
                  isSelected
                    ? 'bg-[#D97706] text-studio-950'
                    : 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                }`}
              >
                {isSelected ? `Plano ${plan.name} selecionado` : `Escolher ${plan.name}`}
              </div>
            </button>
          );
        })}
      </section>

      {/* Configurador Condicional do Plano Selecionado */}
      <section className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-sax-400">
              Personalize seu acesso
            </span>
            <h3 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
              Configuração do plano {activePlanObj?.name} (
              {formatCentsToBRL(activePlanObj?.price_cents || 0)}/mês)
            </h3>
          </div>
          <span className="px-3 py-1 rounded-full bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300">
            Todos os planos incluem o Rubsax Transposer PRO
          </span>
        </div>

        {/* Seletor de Pacote (oculto no Master) */}
        {selectedPlanSlug !== 'master' ? (
          <div className="space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-zinc-300">
              1. Escolha o Pacote
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ACERVO_PACKS.map((pk) => {
                const active = selectedPack === pk.slug;
                return (
                  <button
                    key={pk.slug}
                    type="button"
                    onClick={() => setSelectedPack(pk.slug)}
                    className={`p-4 rounded-2xl border text-left transition ${
                      active
                        ? 'bg-sax-500/15 border-sax-500 text-white'
                        : 'bg-studio-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <p className="text-sm font-extrabold">{pk.shortName}</p>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      {pk.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2.5 font-semibold">
            <Crown className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              No plano Master, os 3 pacotes (<strong>Harpa Cristã</strong>,{' '}
              <strong>Coleção Gospel</strong> e <strong>Repertório Geral</strong>) e todas as 4
              afinações já vêm inclusos automaticamente!
            </span>
          </div>
        )}

        {/* Seletor de Afinação (apenas no Essencial) */}
        {selectedPlanSlug === 'essencial' ? (
          <div className="space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-zinc-300">
              2. Escolha a Afinação do seu Instrumento
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {ACERVO_BASE_TUNINGS.map((tn) => {
                const active = selectedTuning === tn.slug;
                return (
                  <button
                    key={tn.slug}
                    type="button"
                    onClick={() => setSelectedTuning(tn.slug)}
                    className={`p-3.5 rounded-2xl border text-left transition ${
                      active
                        ? 'bg-sax-500/15 border-sax-500 text-white'
                        : 'bg-studio-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <p className="text-sm font-extrabold">{tn.shortName}</p>
                    <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      {tn.instruments}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          selectedPlanSlug === 'completo' && (
            <div className="p-3.5 rounded-2xl bg-studio-950 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
              <Info className="w-4 h-4 text-sax-400 shrink-0" />
              <span>
                No plano <strong>Completo</strong>, todas as 4 afinações (Dó, Sib, Mib e Clave de
                Fá) estão inclusas no pacote escolhido.
              </span>
            </div>
          )
        )}

        {/* Campo obrigatório: E-mail Google para liberar o Google Drive */}
        <div className="space-y-2">
          <label className="block space-y-1.5 text-xs">
            <span className="font-extrabold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-sax-400" />
              <span>E-mail Google para liberar o Google Drive *</span>
            </span>
            <input
              type="email"
              required
              value={driveEmailInput}
              onChange={(e) => setDriveEmailInput(e.target.value)}
              placeholder="seunome@gmail.com"
              className="w-full max-w-lg px-4 py-3 rounded-xl bg-studio-950 border border-zinc-700 text-sm text-white focus:outline-none focus:border-sax-500"
            />
          </label>
          <p className="text-[11px] text-zinc-400 leading-relaxed max-w-2xl">
            {GOOGLE_DRIVE_EMAIL_WARNING} As pastas são liberadas em modo <strong>Leitor</strong>{' '}
            (você baixa os arquivos normalmente sem risco de alterar ou apagar o cofre).
          </p>
          {driveEmailInput.trim() && !driveEmailValidation.valid && (
            <p className="text-[11px] text-red-300 font-semibold">
              {driveEmailValidation.error}
            </p>
          )}
          {driveEmailInput.trim() &&
            driveEmailValidation.valid &&
            driveEmailValidation.isNonGmailDomain && (
              <p className="text-[11px] text-amber-300 font-semibold">
                Aviso: este endereço não termina em @gmail.com. Use-o apenas se for uma conta
                Google Workspace ativa.
              </p>
            )}
        </div>

        {showcaseMsg && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              showcaseMsg.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-red-950/60 border-red-500/40 text-red-200'
            }`}
          >
            {showcaseMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{showcaseMsg.text}</span>
          </div>
        )}

        {/* Ações finais */}
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-400 text-xs sm:text-sm font-extrabold cursor-not-allowed"
          >
            <span>Em breve — Checkout em ativação</span>
          </button>

          {!ctxUser && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white hover:bg-zinc-100 text-slate-900 text-xs sm:text-sm font-extrabold shadow-sm active:scale-[0.97] transition"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar na minha conta</span>
            </button>
          )}

          {isDev && (
            <button
              type="button"
              disabled={simulating}
              onClick={() => void handleSimulateAdminActivation()}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-sax-500/20 disabled:opacity-50 active:scale-[0.97] transition"
            >
              {simulating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crown className="w-4 h-4" />
              )}
              <span>Simular ativação (Teste Admin)</span>
            </button>
          )}
        </div>
      </section>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        googleNextPath="/acervo"
        subtitle="Entre com Google ou e-mail para gerenciar sua assinatura do Acervo Rubsax."
        onAuthenticated={(u) => {
          setAuthUserImmediate(u);
          void Promise.all([refreshAuth(), loadAcervoMe()]);
        }}
      />
    </div>
  );
}
