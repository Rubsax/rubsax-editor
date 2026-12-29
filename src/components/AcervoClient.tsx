'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AuthModal from './AuthModal';
import { useAuth } from './AuthProvider';
import FeedbackFormPanel from './FeedbackFormPanel';
import {
  ACERVO_BASE_TUNINGS,
  ACERVO_PACKS,
  type AcervoBillingCycle,
  type AcervoConfig,
  type AcervoPlanSlug,
  type AcervoPlanoRow,
  type AssinaturaAcervoWithPlan,
  type AuthorizedAcervoFolder,
  type CooldownEvaluation,
  DEFAULT_ACERVO_CONFIG,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  GOOGLE_DRIVE_EMAIL_WARNING,
  buildCatalogCollectionUrl,
  formatCentsToBRL,
  getAnnualDiscountPercent,
  getAnnualMonthlyEquivalentCents,
  getAnnualPriceCents,
  getPackLabel,
  getSuggestedGoogleDriveEmail,
  getTuningLabel,
  isValidPlanSlug,
  validateAndNormalizeGoogleDriveEmail,
} from '@/lib/acervo';
import type { PlatformFeedbackRow } from '@/lib/feedbacks';
import { extractYouTubeVideoId, getYouTubeEmbedUrl } from '@/lib/youtube';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Eye,
  FolderOpen,
  Info,
  Loader2,
  LogIn,
  Mail,
  MessageSquareHeart,
  Music,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';

interface AcervoPreviewTarget {
  id: string;
  email: string;
  full_name: string | null;
}

interface AcervoMeResponse {
  user: {
    id: string;
    email: string;
    full_name: string | null;
    avatar_url: string | null;
  } | null;
  previewTarget?: AcervoPreviewTarget | null;
  previewFeedback?: PlatformFeedbackRow | null;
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

interface AcervoPixChargeState {
  assinaturaId: string;
  orderId: string;
  amountBrl: number;
  planName: string;
  billingCycle?: AcervoBillingCycle;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string;
  expiresAt: string;
}

type CheckoutMethodIntent = 'card' | 'pix';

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
  const {
    user: ctxUser,
    isDev: ctxIsDev,
    settings: ctxSettings,
    refreshAuth,
    setAuthUserImmediate,
  } = useAuth();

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
  const [pendingCheckoutMethod, setPendingCheckoutMethod] =
    useState<CheckoutMethodIntent | null>(null);

  // Estado da vitrine (quando NÃO tem assinatura ativa) — nada pré-selecionado para evitar erro de escolha
  const [selectedPlanSlug, setSelectedPlanSlug] = useState<AcervoPlanSlug | null>(null);
  const [selectedBillingCycle, setSelectedBillingCycle] =
    useState<AcervoBillingCycle>('monthly');
  const [selectedPack, setSelectedPack] = useState<string>('');
  const [selectedTuning, setSelectedTuning] = useState<string>('');
  const configSectionRef = useRef<HTMLElement | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    method: 'card' | 'pix' | 'admin';
  } | null>(null);
  const [driveEmailInput, setDriveEmailInput] = useState<string>(() =>
    getSuggestedGoogleDriveEmail(ctxUser?.email)
  );
  const [checkoutBusy, setCheckoutBusy] = useState<'card' | 'pix' | 'admin' | null>(null);
  const [showcaseMsg, setShowcaseMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Modal Pix Transparente
  const [pixCharge, setPixCharge] = useState<AcervoPixChargeState | null>(null);
  const [pixStatus, setPixStatus] = useState<'idle' | 'pending' | 'approved' | 'expired'>(
    'idle'
  );
  const [copiedPix, setCopiedPix] = useState<boolean>(false);
  const [pixNowMs, setPixNowMs] = useState<number>(() => Date.now());

  // Retorno do Cartão (?checkout=card&assinaturaId=...)
  const [returnBanner, setReturnBanner] = useState<{
    type: 'ok' | 'info' | 'err';
    text: string;
  } | null>(null);
  const returnReconciledRef = useRef<boolean>(false);
  const planPreselectedRef = useRef<boolean>(false);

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

  // Upgrade / Downgrade modal
  const [changePlanOpen, setChangePlanOpen] = useState<boolean>(false);
  const [upgradePlanSlug, setUpgradePlanSlug] = useState<AcervoPlanSlug>('master');
  const [upgradePack, setUpgradePack] = useState<string>('harpa');
  const [upgradeTuning, setUpgradeTuning] = useState<string>('mib');
  const [upgradeMsg, setUpgradeMsg] = useState<string | null>(null);
  const [upgradeBusy, setUpgradeBusy] = useState<'card' | 'pix' | null>(null);

  // Cancelamento com modal de confirmação
  const [cancelModalOpen, setCancelModalOpen] = useState<boolean>(false);
  const [cancelingSub, setCancelingSub] = useState<boolean>(false);
  const [cancelFeedback, setCancelFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [endingTest, setEndingTest] = useState<boolean>(false);
  const [previewTarget, setPreviewTarget] = useState<AcervoPreviewTarget | null>(null);
  const [previewFeedback, setPreviewFeedback] = useState<PlatformFeedbackRow | null>(null);
  const isReadOnlyPreview = Boolean(previewTarget);
  const [firstAccessOpen, setFirstAccessOpen] = useState<boolean>(true);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('rubsax_acervo_guide_v1_collapsed') === '1') {
        setFirstAccessOpen(false);
      }
    } catch {
      // Silencioso em navegadores sem localStorage
    }
  }, []);

  const toggleFirstAccessGuide = () => {
    setFirstAccessOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          'rubsax_acervo_guide_v1_collapsed',
          next ? '0' : '1'
        );
      } catch {
        // Silencioso
      }
      return next;
    });
  };

  const loadAcervoMe = useCallback(async () => {
    setLoading(true);
    try {
      const previewUserId =
        typeof window !== 'undefined'
          ? (new URLSearchParams(window.location.search).get('previewAs') || '').trim()
          : '';

      let res: Response | null = null;
      if (previewUserId) {
        const previewRes = await fetch(
          `/api/admin/acervo/preview-as?userId=${encodeURIComponent(previewUserId)}`,
          { cache: 'no-store' }
        );
        if (previewRes.ok) {
          res = previewRes;
        }
      }
      if (!res) {
        res = await fetch('/api/acervo/me', { cache: 'no-store' });
      }
      if (!res.ok) return;
      const data = (await res.json()) as AcervoMeResponse;

      setPreviewTarget(data.previewTarget || null);
      setPreviewFeedback(data.previewFeedback || null);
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
          setUpgradePack(data.subscription.selected_pack);
        }
        if (data.subscription.selected_tuning !== 'completo') {
          setNewTuning(data.subscription.selected_tuning);
          setUpgradeTuning(data.subscription.selected_tuning);
        }
      } else if (data.user?.email) {
        setDriveEmailInput(
          (prev) => prev || getSuggestedGoogleDriveEmail(data.user?.email)
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAcervoMe();
  }, [loadAcervoMe]);

  // Reconciliar retorno do checkout de Cartão (?checkout=card&assinaturaId=...)
  useEffect(() => {
    if (returnReconciledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const checkoutParam = params.get('checkout');
    const assinaturaId = params.get('assinaturaId');
    const preapprovalId = params.get('preapproval_id') || '';

    if (checkoutParam !== 'card' || !assinaturaId) return;
    returnReconciledRef.current = true;

    const reconcileReturn = async () => {
      setReturnBanner({
        type: 'info',
        text: 'Confirmando sua assinatura junto ao Mercado Pago...',
      });
      try {
        const qs = new URLSearchParams({ assinaturaId });
        if (preapprovalId) qs.set('preapprovalId', preapprovalId);
        const res = await fetch(`/api/acervo/checkout/status?${qs.toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          activated?: boolean;
          status?: string;
        };

        if (data.activated) {
          setReturnBanner({
            type: 'ok',
            text: 'Assinatura confirmada e ativada! O botão da sua pasta do Google Drive já está liberado logo abaixo nesta página (e você também receberá os links e instruções no seu e-mail).',
          });
        } else {
          setReturnBanner({
            type: 'info',
            text: 'Recebemos seu retorno do Mercado Pago. Assim que o pagamento for confirmado, sua assinatura aparecerá ativa aqui e você receberá um e-mail.',
          });
        }
        window.history.replaceState(null, '', '/acervo');
        await Promise.all([refreshAuth(), loadAcervoMe()]);
      } catch {
        setReturnBanner({
          type: 'err',
          text: 'Não foi possível consultar o retorno agora. Recarregue a página em alguns segundos.',
        });
      }
    };

    void reconcileReturn();
  }, [loadAcervoMe, refreshAuth]);

  // Exibir erro caso o login OAuth retorne com ?auth_error=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (authErr) {
      setReturnBanner({
        type: 'err',
        text: `Não foi possível concluir o login (${authErr}). Tente novamente.`,
      });
    }
  }, []);

  // Pré-selecionar nível vindo da Home (?plan=essencial|completo|master)
  useEffect(() => {
    if (
      loading ||
      isEntitled ||
      planPreselectedRef.current ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const rawPlan = new URLSearchParams(window.location.search)
      .get('plan')
      ?.trim()
      .toLowerCase();
    const rawCycle = new URLSearchParams(window.location.search)
      .get('cycle')
      ?.trim()
      .toLowerCase();
    if (rawCycle === 'annual' && acervoConfig.annual_enabled) {
      setSelectedBillingCycle('annual');
    }
    if (rawPlan !== 'essencial' && rawPlan !== 'completo' && rawPlan !== 'master') {
      return;
    }
    planPreselectedRef.current = true;
    setSelectedPlanSlug(rawPlan);
    setShowcaseMsg(null);
    if (rawPlan === 'master') {
      setSelectedPack('master');
      setSelectedTuning('completo');
    } else if (rawPlan === 'completo') {
      setSelectedPack('');
      setSelectedTuning('completo');
    } else {
      setSelectedPack('');
      setSelectedTuning('');
    }
    setTimeout(() => {
      configSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }, [loading, isEntitled, acervoConfig.annual_enabled]);

  // Polling automático do Pix (a cada 3,5s)
  useEffect(() => {
    if (!pixCharge?.assinaturaId || pixStatus !== 'pending') return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/acervo/checkout/status?assinaturaId=${encodeURIComponent(
            pixCharge.assinaturaId
          )}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          activated?: boolean;
          status?: string;
        };
        if (cancelled) return;

        if (data.activated || data.status === 'active') {
          setPixStatus('approved');
          void Promise.all([refreshAuth(), loadAcervoMe()]);
        } else if (data.status === 'expired' || data.status === 'canceled') {
          setPixStatus('expired');
        }
      } catch {
        // Silencioso em oscilação de rede
      }
    };

    const intervalId = setInterval(() => {
      void poll();
    }, 3500);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [pixCharge, pixStatus, loadAcervoMe, refreshAuth]);

  // Timer regressivo real segundo a segundo do QR Code Pix via expiresAt - Date.now()
  useEffect(() => {
    if (!pixCharge?.expiresAt || pixStatus !== 'pending') return;

    const expiresAtMs = new Date(pixCharge.expiresAt).getTime();
    if (!Number.isFinite(expiresAtMs)) return;

    const tick = () => {
      const now = Date.now();
      setPixNowMs(now);
      if (expiresAtMs - now <= 0) {
        setPixStatus((prev) => (prev === 'pending' ? 'expired' : prev));
      }
    };

    tick();
    const intervalId = setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pixCharge?.expiresAt, pixStatus]);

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
    () => (selectedPlanSlug ? plans.find((p) => p.slug === selectedPlanSlug) || null : null),
    [plans, selectedPlanSlug]
  );

  const showcaseChecklist = useMemo(() => {
    const planOk = Boolean(selectedPlanSlug);
    const packOk =
      selectedPlanSlug === 'master'
        ? true
        : Boolean(selectedPlanSlug && selectedPack);
    const tuningOk =
      selectedPlanSlug === 'master' || selectedPlanSlug === 'completo'
        ? true
        : Boolean(selectedPlanSlug === 'essencial' && selectedTuning);
    const emailOk = driveEmailValidation.valid;

    return {
      planOk,
      packOk,
      tuningOk,
      emailOk,
      allOk: planOk && packOk && tuningOk && emailOk,
    };
  }, [selectedPlanSlug, selectedPack, selectedTuning, driveEmailValidation.valid]);

  const handleSelectPlanCard = (slug: AcervoPlanSlug) => {
    setSelectedPlanSlug(slug);
    setShowcaseMsg(null);
    if (slug === 'master') {
      setSelectedPack('master');
      setSelectedTuning('completo');
    } else if (slug === 'completo') {
      if (selectedPack === 'master') setSelectedPack('');
      setSelectedTuning('completo');
    } else {
      if (selectedPack === 'master') setSelectedPack('');
      if (selectedTuning === 'completo') setSelectedTuning('');
    }
    setTimeout(() => {
      configSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleRequestShowcaseCheckout = (method: 'card' | 'pix' | 'admin') => {
    if (isReadOnlyPreview) return;
    setShowcaseMsg(null);

    if (!selectedPlanSlug) {
      setShowcaseMsg({
        type: 'err',
        text: 'Escolha primeiro um dos 3 planos acima (Essencial, Completo ou Master).',
      });
      return;
    }

    if (selectedPlanSlug !== 'master' && !selectedPack) {
      setShowcaseMsg({
        type: 'err',
        text: 'Selecione qual Pacote você deseja (Harpa Cristã, Coleção Gospel ou Repertório Geral).',
      });
      configSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (selectedPlanSlug === 'essencial' && !selectedTuning) {
      setShowcaseMsg({
        type: 'err',
        text: 'No plano Essencial, selecione a Afinação do seu instrumento (Dó, Sib, Mib ou Clave de Fá).',
      });
      configSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (!driveEmailValidation.valid) {
      setShowcaseMsg({
        type: 'err',
        text:
          driveEmailValidation.error ||
          'Informe um e-mail Google válido para liberar as pastas no Google Drive.',
      });
      configSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (method !== 'admin' && !ctxUser) {
      setPendingCheckoutMethod(method);
      setAuthModalOpen(true);
      return;
    }

    setConfirmModal({ method });
  };

  const subscriberPlanSlug = useMemo(
    () => getPlanSlugFromSubscription(subscription),
    [subscription]
  );

  const effectiveBillingCycle: AcervoBillingCycle =
    acervoConfig.annual_enabled && selectedBillingCycle === 'annual'
      ? 'annual'
      : 'monthly';

  const startCheckoutFlow = useCallback(
    async (
      method: CheckoutMethodIntent,
      params: {
        planSlug: AcervoPlanSlug;
        pack: string;
        tuning: string;
        googleDriveEmail: string;
        billingCycle?: AcervoBillingCycle;
      },
      isUpgrade = false
    ) => {
      const setMsg = isUpgrade ? (m: string | null) => setUpgradeMsg(m) : (m: string | null) =>
        setShowcaseMsg(m ? { type: 'err', text: m } : null);

      setMsg(null);

      if (!ctxUser) {
        setPendingCheckoutMethod(method);
        setAuthModalOpen(true);
        return;
      }

      const emailCheck = validateAndNormalizeGoogleDriveEmail(params.googleDriveEmail);
      if (!emailCheck.valid) {
        setMsg(emailCheck.error || 'Informe um e-mail Google válido.');
        return;
      }

      if (isUpgrade) setUpgradeBusy(method);
      else setCheckoutBusy(method);

      try {
        const endpoint =
          method === 'card' ? '/api/acervo/checkout/card' : '/api/acervo/checkout/pix';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planSlug: params.planSlug,
            selectedPack: params.planSlug === 'master' ? 'master' : params.pack,
            selectedTuning:
              params.planSlug === 'essencial' ? params.tuning : 'completo',
            googleDriveEmail: emailCheck.email,
            billingCycle: params.billingCycle || 'monthly',
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 401) {
          setPendingCheckoutMethod(method);
          setAuthModalOpen(true);
          return;
        }

        if (!res.ok) {
          setMsg(data.error || 'Não foi possível iniciar o checkout agora.');
          return;
        }

        if (method === 'card') {
          if (!data.initPoint) {
            setMsg('Link de pagamento do Mercado Pago indisponível.');
            return;
          }
          window.location.href = data.initPoint;
          return;
        }

        setChangePlanOpen(false);
        setPixCharge({
          assinaturaId: data.assinaturaId,
          orderId: data.orderId,
          amountBrl: Number(data.amountBrl || 0),
          planName: data.planName || '',
          billingCycle: data.billingCycle === 'annual' ? 'annual' : 'monthly',
          qrCode: data.qrCode || '',
          qrCodeBase64: data.qrCodeBase64 || '',
          ticketUrl: data.ticketUrl || '',
          expiresAt: data.expiresAt || '',
        });
        setCopiedPix(false);
        setPixStatus('pending');
      } finally {
        if (isUpgrade) setUpgradeBusy(null);
        else setCheckoutBusy(null);
      }
    },
    [ctxUser]
  );

  const handleCopyPix = async () => {
    if (!pixCharge?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixCharge.qrCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      // Fallback silencioso
    }
  };

  const handleSimulateAdminActivation = async () => {
    setShowcaseMsg(null);
    if (!selectedPlanSlug) {
      setShowcaseMsg({
        type: 'err',
        text: 'Escolha primeiro um dos 3 planos antes de simular a ativação.',
      });
      return;
    }
    if (!driveEmailValidation.valid) {
      setShowcaseMsg({
        type: 'err',
        text:
          driveEmailValidation.error ||
          'Informe um e-mail Google válido antes de simular a ativação.',
      });
      return;
    }

    setCheckoutBusy('admin');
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
      setCheckoutBusy(null);
    }
  };

  const handleConfirmCancelSubscription = async () => {
    setCancelingSub(true);
    setCancelFeedback(null);
    try {
      const res = await fetch('/api/acervo/cancel', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelFeedback({
          type: 'err',
          text: data.error || 'Erro ao cancelar assinatura.',
        });
        return;
      }
      const untilStr = data.accessUntil
        ? new Date(data.accessUntil).toLocaleDateString('pt-BR')
        : 'o fim do período atual';
      setCancelModalOpen(false);
      setCancelFeedback({
        type: 'ok',
        text: `Assinatura cancelada. Você não será cobrado novamente e mantém acesso completo até ${untilStr}.`,
      });
      await Promise.all([refreshAuth(), loadAcervoMe()]);
    } finally {
      setCancelingSub(false);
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
    if (isReadOnlyPreview) return;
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
    if (isReadOnlyPreview) return;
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

  const renderPixModal = () => {
    if (!pixCharge) return null;

    const expiresAtMs = pixCharge.expiresAt
      ? new Date(pixCharge.expiresAt).getTime()
      : 0;
    const diffMs = Number.isFinite(expiresAtMs)
      ? Math.max(0, expiresAtMs - pixNowMs)
      : 0;
    const totalSec = Math.floor(diffMs / 1000);
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const formattedClock =
      hours > 0
        ? `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
        onClick={() => {
          setPixCharge(null);
          setPixStatus('idle');
        }}
      >
        <div
          className="w-full max-w-2xl rounded-3xl bg-studio-900 border-2 border-sax-500/50 shadow-2xl overflow-hidden text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-sax-600/25 via-sax-500/10 to-transparent border-b border-zinc-800">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sax-500/20 border border-sax-500/40 text-sax-400">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-sax-300">
                  {pixCharge.billingCycle === 'annual'
                    ? 'Pix Anual (12 meses) • Liberação automática'
                    : 'Pix 30 dias • Liberação automática'}
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-white">
                  Acervo {pixCharge.planName} — {formatCentsToBRL(Math.round(pixCharge.amountBrl * 100))}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPixCharge(null);
                setPixStatus('idle');
              }}
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 sm:p-6">
            {pixStatus === 'approved' ? (
              <div className="p-8 rounded-2xl bg-emerald-950/50 border-2 border-emerald-500/60 flex flex-col items-center text-center gap-3">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400" />
                </div>
                <h4 className="text-xl font-extrabold text-white">
                  Assinatura ativada!
                </h4>
                <p className="text-xs sm:text-sm text-emerald-200 max-w-md">
                  Pagamento confirmado! O botão da sua pasta do Google Drive já está liberado logo
                  abaixo nesta página (e também enviamos os links e instruções para o seu e-mail).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPixCharge(null);
                    setPixStatus('idle');
                  }}
                  className="mt-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-studio-950 text-xs sm:text-sm font-extrabold"
                >
                  Acessar Meu Acervo Agora
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-white text-slate-900 shadow-lg">
                  {pixCharge.qrCodeBase64 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={
                        pixCharge.qrCodeBase64.startsWith('data:')
                          ? pixCharge.qrCodeBase64
                          : `data:image/png;base64,${pixCharge.qrCodeBase64}`
                      }
                      alt="QR Code Pix"
                      className="w-48 h-48 object-contain"
                    />
                  ) : (
                    <div className="w-48 h-48 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-4 text-center text-xs text-slate-600 gap-2">
                      <QrCode className="w-10 h-10 text-slate-400" />
                      <span>Use o código Copia e Cola ao lado no app do seu banco.</span>
                    </div>
                  )}
                  <span className="mt-2 text-xs font-extrabold text-slate-800">
                    {formatCentsToBRL(Math.round(pixCharge.amountBrl * 100))}
                  </span>
                </div>

                <div className="space-y-4">
                  <div className="p-2.5 rounded-xl bg-studio-950 border border-zinc-700 font-mono text-[11px] text-zinc-300 break-all max-h-24 overflow-y-auto select-all">
                    {pixCharge.qrCode || 'Código Pix indisponível'}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyPix()}
                    className={`w-full py-3 px-4 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 active:scale-[0.97] transition ${
                      copiedPix
                        ? 'bg-emerald-500 text-studio-950'
                        : 'bg-[#D97706] hover:bg-sax-400 text-studio-950 shadow-md'
                    }`}
                  >
                    {copiedPix ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copiar código Pix (Copia e Cola)</span>
                      </>
                    )}
                  </button>

                  {pixStatus === 'expired' ? (
                    <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-bold text-center">
                      Este QR Code Pix expirou. Feche e gere um novo código.
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-studio-950 border border-zinc-800">
                        <span className="text-zinc-400 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-sax-400" />
                          <span>Expira em</span>
                        </span>
                        <span className="font-mono font-extrabold text-sax-300 tabular-nums">
                          {formattedClock}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-zinc-400 justify-center">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-sax-400" />
                        <span>Aguardando confirmação do pagamento...</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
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
          href="/editor"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-xs font-extrabold"
        >
          <Sliders className="w-4 h-4" />
          <span>Ir para o Rubsax Transposer</span>
        </Link>
      </div>
    );
  }

  const renderPreviewBanner = () => {
    if (!previewTarget) return null;
    return (
      <div className="p-4 rounded-2xl bg-purple-950/60 border-2 border-purple-500/60 text-purple-100 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm shadow-lg">
        <div className="flex items-start gap-2.5">
          <Eye className="w-5 h-5 text-purple-300 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-white">
              Modo Visualização Admin (Somente Leitura)
            </p>
            <p className="text-xs text-purple-200 mt-0.5">
              Vendo exatamente como{' '}
              <strong>{previewTarget.full_name || previewTarget.email}</strong> (
              <span className="font-mono">{previewTarget.email}</span>) enxerga o{' '}
              <code>/acervo</code>. Nenhuma alteração ou e-mail é enviado ao cliente.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin"
            className="px-3.5 py-2 rounded-xl bg-purple-500 hover:bg-purple-400 text-studio-950 font-extrabold text-xs transition"
          >
            Sair da visualização
          </Link>
          <a
            href="/acervo"
            className="px-3.5 py-2 rounded-xl bg-studio-900 hover:bg-zinc-800 border border-purple-400/40 text-purple-100 font-bold text-xs transition"
          >
            Meu Acervo
          </a>
        </div>
      </div>
    );
  };

  // =========================================================================
  // ESTADO 1: ASSINANTE COM ACESSO ATIVO (active, past_due ou canceled vigente)
  // =========================================================================
  if (isEntitled && subscription) {
    const isPastDue = subscription.status === 'past_due';
    const isCanceled = subscription.status === 'canceled';
    const validUntilIso = isPastDue
      ? subscription.grace_until
      : subscription.current_period_end;
    const validUntilFormatted = validUntilIso
      ? new Date(validUntilIso).toLocaleDateString('pt-BR')
      : '—';
    const planDisplayName =
      subscription.plan?.name ||
      DEFAULT_ACERVO_PLANS_FALLBACK.find((p) => p.slug === subscriberPlanSlug)?.name ||
      'Acervo Rubsax';

    const emailChangeBlocked =
      isReadOnlyPreview || Boolean(emailCooldown && !emailCooldown.allowed);
    const selectionChangeBlocked =
      isReadOnlyPreview || Boolean(selectionCooldown && !selectionCooldown.allowed);

    return (
      <div className="space-y-6">
        {renderPreviewBanner()}
        {returnBanner && (
          <div
            className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 ${
              returnBanner.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : returnBanner.type === 'err'
                ? 'bg-red-950/60 border-red-500/40 text-red-200'
                : 'bg-sky-950/60 border-sky-500/40 text-sky-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{returnBanner.text}</span>
          </div>
        )}

        {cancelFeedback && (
          <div
            className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 ${
              cancelFeedback.type === 'ok'
                ? 'bg-amber-950/50 border-amber-500/40 text-amber-200'
                : 'bg-red-950/60 border-red-500/40 text-red-200'
            }`}
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>{cancelFeedback.text}</span>
          </div>
        )}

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
                {isCanceled && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-800 border border-zinc-600 text-zinc-200 text-xs font-bold">
                    <Ban className="w-3.5 h-3.5 text-amber-400" />
                    <span>Cancelada (acesso até {validUntilFormatted})</span>
                  </span>
                )}
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {isCanceled
                  ? 'Renovação cancelada — acesso ainda liberado'
                  : 'Sua assinatura do Acervo está ativa!'}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300">
                <strong>Pacote:</strong> {getPackLabel(subscription.selected_pack)} •{' '}
                <strong>Afinação:</strong> {getTuningLabel(subscription.selected_tuning)}
              </p>
              <p className="text-xs text-zinc-400">
                {isPastDue ? 'Tolerância de acesso até ' : 'Válido até '}
                <strong className="text-zinc-200">{validUntilFormatted}</strong> • E-mail Google
                vinculado:{' '}
                <strong className="text-sax-300 font-mono">
                  {subscription.google_drive_email}
                </strong>
              </p>
              {subscription.drive_sync_status === 'synced' && (
                <p className="text-[11px] text-emerald-300 font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Seu acesso já está liberado no botão logo abaixo e também foi enviado para o
                    seu e-mail.
                  </span>
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <Link
                href="/editor"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-sax-500/25 active:scale-[0.97] transition"
              >
                <Sliders className="w-4 h-4" />
                <span>Abrir Rubsax Transposer (PRO Liberado)</span>
              </Link>

              <button
                type="button"
                disabled={isReadOnlyPreview}
                title={
                  isReadOnlyPreview ? 'Desativado no modo visualização Admin' : undefined
                }
                onClick={() => {
                  setUpgradeMsg(null);
                  setUpgradePlanSlug(
                    subscriberPlanSlug === 'master' ? 'completo' : 'master'
                  );
                  setChangePlanOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-100 text-xs font-bold disabled:opacity-50"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-sax-400" />
                <span>Trocar de Plano</span>
              </button>

              {(subscription.payment_method === 'pix_30d' || isCanceled) &&
                acervoConfig.pix_30d_enabled && (
                  <button
                    type="button"
                    disabled={checkoutBusy !== null || isReadOnlyPreview}
                    title={
                      isReadOnlyPreview ? 'Desativado no modo visualização Admin' : undefined
                    }
                    onClick={() =>
                      void startCheckoutFlow('pix', {
                        planSlug: subscriberPlanSlug,
                        pack: subscription.selected_pack,
                        tuning: subscription.selected_tuning,
                        googleDriveEmail: subscription.google_drive_email,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sax-500/20 hover:bg-sax-500/30 border border-sax-500/45 text-sax-300 text-xs font-extrabold disabled:opacity-50"
                  >
                    {checkoutBusy === 'pix' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <QrCode className="w-3.5 h-3.5" />
                    )}
                    <span>Renovar +30 dias via Pix</span>
                  </button>
                )}

              {!isCanceled && (
                <button
                  type="button"
                  disabled={isReadOnlyPreview}
                  title={
                    isReadOnlyPreview ? 'Desativado no modo visualização Admin' : undefined
                  }
                  onClick={() => setCancelModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-950/40 hover:bg-red-900/50 border border-red-500/35 text-red-200 text-xs font-bold disabled:opacity-50"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancelar assinatura</span>
                </button>
              )}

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

          <div className="p-3.5 rounded-2xl bg-studio-950/80 border border-zinc-800 flex items-start gap-2.5 text-[11px] sm:text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-sax-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-zinc-200">Uso pessoal e intransferível:</strong> as pastas
              são liberadas em modo Leitor exclusivamente para a sua conta Google. Não repasse os
              arquivos a terceiros — assim você apoia as atualizações contínuas do acervo.
            </span>
          </div>
        </section>

        {/* Lista de Pastas Liberadas no Google Drive (1 botão único para Master, Completo e Essencial) */}
        <section className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-sax-400" />
                <span>
                  {authorizedFolders.length === 1
                    ? 'Sua Pasta Liberada no Google Drive'
                    : 'Suas Pastas Liberadas no Google Drive'}
                </span>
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
            <div
              className={`grid gap-3 ${
                authorizedFolders.length === 1
                  ? 'grid-cols-1 max-w-lg'
                  : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
              }`}
            >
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
                      <span>
                        {folder.pack_slug === 'master'
                          ? 'Abrir Acervo Completo no Drive'
                          : 'Abrir Pasta no Drive'}
                      </span>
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

        {/* Checklist recolhível de 1º acesso */}
        <section className="rounded-3xl bg-studio-900 border border-zinc-800 overflow-hidden">
          <button
            type="button"
            onClick={toggleFirstAccessGuide}
            className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-900/60 transition"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-sax-500/15 border border-sax-500/35 text-sax-400 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-white">
                  Primeiro acesso? Veja como aproveitar em 1 minuto
                </h3>
                <p className="text-[11px] sm:text-xs text-zinc-400 mt-0.5">
                  3 passos rápidos para favoritar suas pastas e usar o Transposer PRO
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-sax-400 shrink-0 transition-transform duration-200 ${
                firstAccessOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {firstAccessOpen && (
            <div className="px-5 sm:px-6 pb-5 sm:pb-6 pt-1 border-t border-zinc-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-1.5">
                <span className="inline-block px-2 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-extrabold">
                  Passo 1
                </span>
                <h4 className="font-extrabold text-white text-sm">
                  Abra e favorite no Google Drive
                </h4>
                <p className="text-zinc-400 leading-relaxed">
                  Abra a pasta acima logado em{' '}
                  <strong className="text-sax-300 font-mono break-all">
                    {subscription.google_drive_email}
                  </strong>
                  , toque no menu <strong className="text-zinc-200">⋮</strong> (ou botão
                  direito) e clique em{' '}
                  <strong className="text-zinc-200">&ldquo;Adicionar estrela&rdquo;</strong>{' '}
                  para encontrar suas partituras em 1 toque.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-1.5">
                <span className="inline-block px-2 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-extrabold">
                  Passo 2
                </span>
                <h4 className="font-extrabold text-white text-sm">
                  Baixe PDFs, MP3 e .mscz
                </h4>
                <p className="text-zinc-400 leading-relaxed">
                  Cada música contém PDF pronto para celular ou impressão, playback MP3 e
                  arquivo editável <code className="text-sax-300">.mscz</code>. O acesso é
                  em modo leitor — você pode baixar normalmente.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-1.5">
                <span className="inline-block px-2 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-extrabold">
                  Passo 3
                </span>
                <h4 className="font-extrabold text-white text-sm">
                  Mude o tom no Transposer PRO
                </h4>
                <p className="text-zinc-400 leading-relaxed">
                  Baixe qualquer <code className="text-sax-300">.mscz</code> da pasta,
                  clique em{' '}
                  <strong className="text-zinc-200">
                    &ldquo;Abrir Rubsax Transposer (PRO Liberado)&rdquo;
                  </strong>{' '}
                  e carregue o arquivo para transpor o tom e exportar PDF limpo sem marca
                  d&apos;água.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Formulários de Gerenciamento: E-mail Google e Pacote/Afinação */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
                  ? 'Seu plano Master já libera automaticamente o acervo completo!'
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

        {/* Seção de Avaliação / Feedback da Plataforma */}
        <section className="rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <MessageSquareHeart className="w-5 h-5 text-sax-400" />
              <span>Avaliar a Plataforma</span>
            </h3>
            <span className="text-[11px] font-semibold text-zinc-400">
              Também disponível em Minha Conta → Avaliar
            </span>
          </div>
          <FeedbackFormPanel
            userName={previewTarget?.full_name || ctxUser?.full_name}
            isVerifiedSubscriber={true}
            readOnlyPreview={isReadOnlyPreview}
            previewFeedback={previewFeedback}
          />
        </section>

        {/* MODAL: TROCAR DE PLANO (UPGRADE / DOWNGRADE) */}
        {changePlanOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
            onClick={() => setChangePlanOpen(false)}
          >
            <div
              className="w-full max-w-xl rounded-3xl bg-studio-900 border-2 border-sax-500/50 shadow-2xl overflow-hidden text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <ArrowUpDown className="w-4 h-4 text-sax-400" />
                  <span>Trocar de Plano (Upgrade / Downgrade)</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setChangePlanOpen(false)}
                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <p className="text-zinc-300 leading-relaxed">
                  Ao confirmar o pagamento do novo plano, sua recorrência anterior no Mercado Pago
                  (se houver) será <strong>cancelada automaticamente</strong> para evitar cobrança
                  dupla.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {plans.map((p) => (
                    <button
                      key={p.slug}
                      type="button"
                      onClick={() => setUpgradePlanSlug(p.slug)}
                      className={`p-3 rounded-xl border text-left transition ${
                        upgradePlanSlug === p.slug
                          ? 'bg-sax-500/15 border-sax-500 text-white'
                          : 'bg-studio-950 border-zinc-800 text-zinc-300'
                      }`}
                    >
                      <p className="font-extrabold">{p.name}</p>
                      <p className="text-sax-400 font-bold mt-0.5">
                        {formatCentsToBRL(p.price_cents)}/mês
                      </p>
                    </button>
                  ))}
                </div>

                {upgradePlanSlug !== 'master' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-zinc-300">Pacote</span>
                      <select
                        value={upgradePack}
                        onChange={(e) => setUpgradePack(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white"
                      >
                        {ACERVO_PACKS.map((pk) => (
                          <option key={pk.slug} value={pk.slug}>
                            {pk.shortName}
                          </option>
                        ))}
                      </select>
                    </label>
                    {upgradePlanSlug === 'essencial' && (
                      <label className="space-y-1">
                        <span className="font-semibold text-zinc-300">Afinação</span>
                        <select
                          value={upgradeTuning}
                          onChange={(e) => setUpgradeTuning(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-studio-950 border border-zinc-700 text-white"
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
                )}

                {upgradeMsg && (
                  <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 font-bold">
                    {upgradeMsg}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={upgradeBusy !== null}
                    onClick={() =>
                      void startCheckoutFlow(
                        'card',
                        {
                          planSlug: upgradePlanSlug,
                          pack: upgradePack,
                          tuning: upgradeTuning,
                          googleDriveEmail: subscription.google_drive_email,
                        },
                        true
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold disabled:opacity-50"
                  >
                    {upgradeBusy === 'card' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CreditCard className="w-4 h-4" />
                    )}
                    <span>Ir para Cartão</span>
                  </button>
                  {acervoConfig.pix_30d_enabled && (
                    <button
                      type="button"
                      disabled={upgradeBusy !== null}
                      onClick={() =>
                        void startCheckoutFlow(
                          'pix',
                          {
                            planSlug: upgradePlanSlug,
                            pack: upgradePack,
                            tuning: upgradeTuning,
                            googleDriveEmail: subscription.google_drive_email,
                          },
                          true
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-sax-500/40 text-sax-300 font-extrabold disabled:opacity-50"
                    >
                      {upgradeBusy === 'pix' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <QrCode className="w-4 h-4" />
                      )}
                      <span>Pagar Pix (30 dias)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: CONFIRMAÇÃO DE CANCELAMENTO */}
        {cancelModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
            onClick={() => setCancelModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl bg-studio-900 border-2 border-red-500/45 shadow-2xl overflow-hidden text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <span>Cancelar assinatura</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs sm:text-sm text-zinc-300">
                <p>
                  Ao confirmar, a renovação automática será encerrada e você não receberá novas
                  cobranças.
                </p>
                <p className="p-3 rounded-xl bg-studio-950 border border-zinc-800 text-amber-200 font-semibold">
                  Seu acesso às pastas do Google Drive e ao Rubsax Transposer PRO continuará ativo
                  até <strong>{validUntilFormatted}</strong>.
                </p>
                <div className="flex flex-col sm:flex-row gap-2 justify-end">
                  <button
                    type="button"
                    disabled={cancelingSub}
                    onClick={() => setCancelModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs"
                  >
                    Manter Assinatura
                  </button>
                  <button
                    type="button"
                    disabled={cancelingSub}
                    onClick={() => void handleConfirmCancelSubscription()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs disabled:opacity-50"
                  >
                    {cancelingSub && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Confirmar Cancelamento</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {renderPixModal()}
      </div>
    );
  }

  // =========================================================================
  // ESTADO 2: VITRINE DOS 3 NÍVEIS MENSAIS + CHECKOUT REAL (SEM ANUAL / SEM TRIAL)
  // =========================================================================
  return (
    <div className="space-y-8">
      {renderPreviewBanner()}
      {returnBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 ${
            returnBanner.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : returnBanner.type === 'err'
              ? 'bg-red-950/60 border-red-500/40 text-red-200'
              : 'bg-sky-950/60 border-sky-500/40 text-sky-200'
          }`}
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>{returnBanner.text}</span>
        </div>
      )}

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

      {/* Seletor Mensal / Anual (visível somente quando habilitado no /admin) */}
      {acervoConfig.annual_enabled && (
        <div className="flex justify-center">
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-studio-900 border border-zinc-700 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setSelectedBillingCycle('monthly')}
              className={`px-4 py-2 rounded-xl transition ${
                effectiveBillingCycle === 'monthly'
                  ? 'bg-sax-500 text-studio-950 shadow'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Mensal
            </button>
            <button
              type="button"
              onClick={() => setSelectedBillingCycle('annual')}
              className={`px-4 py-2 rounded-xl transition ${
                effectiveBillingCycle === 'annual'
                  ? 'bg-emerald-500 text-studio-950 shadow'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              Anual (12 meses)
            </button>
          </div>
        </div>
      )}

      {/* Cards dos 3 Planos */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {plans.map((plan) => {
          const isSelected = selectedPlanSlug === plan.slug;
          const isRecommended = plan.slug === 'completo';
          const annualCents = getAnnualPriceCents(plan.slug, acervoConfig);
          const annualEquivCents = getAnnualMonthlyEquivalentCents(annualCents);
          const annualDiscount = getAnnualDiscountPercent(plan.price_cents, annualCents);
          return (
            <button
              key={plan.slug}
              type="button"
              onClick={() => handleSelectPlanCard(plan.slug)}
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
                    <span>
                      {plan.slug === 'master'
                        ? 'Acervo Completo'
                        : isRecommended
                        ? 'Mais Popular'
                        : effectiveBillingCycle === 'annual'
                        ? 'Anual'
                        : 'Mensal'}
                    </span>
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
                    {formatCentsToBRL(
                      effectiveBillingCycle === 'annual'
                        ? annualEquivCents
                        : plan.price_cents
                    )}
                    <span className="text-xs font-semibold text-zinc-400"> / mês</span>
                  </p>
                  {effectiveBillingCycle === 'annual' ? (
                    <p className="text-[11px] text-emerald-300 font-semibold mt-1 leading-snug">
                      Cobrado anualmente em parcela única de{' '}
                      <strong>{formatCentsToBRL(annualCents)}</strong> (12 meses)
                      {annualDiscount > 0 ? ` • ${annualDiscount}% OFF` : ''}.
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-300 font-semibold mt-1">
                      Sem fidelidade • Cancele quando quiser
                    </p>
                  )}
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

      {/* Configurador Condicional + Checklist + Checkout Real */}
      <section
        ref={configSectionRef}
        className="scroll-mt-24 rounded-3xl bg-studio-900 border border-zinc-800 p-5 sm:p-7 space-y-6"
      >
        {!selectedPlanSlug ? (
          <div className="py-6 text-center space-y-2">
            <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300">
              Passo 2 de 2
            </span>
            <h3 className="text-lg font-extrabold text-white">
              Selecione um dos 3 planos acima para personalizar seu acesso
            </h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Ao escolher Essencial, Completo ou Master, os campos de pacote, afinação e e-mail do
              Google Drive serão exibidos aqui.
            </p>
          </div>
        ) : (
          <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-sax-400">
              Personalize seu acesso
            </span>
            <h3 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
              Configuração do plano {activePlanObj?.name} (
              {effectiveBillingCycle === 'annual' && activePlanObj
                ? `${formatCentsToBRL(
                    getAnnualMonthlyEquivalentCents(
                      getAnnualPriceCents(activePlanObj.slug, acervoConfig)
                    )
                  )}/mês • cobrado anualmente`
                : `${formatCentsToBRL(activePlanObj?.price_cents || 0)}/mês`}
              )
            </h3>
            {effectiveBillingCycle === 'annual' && activePlanObj && (
              <p className="text-[11px] text-emerald-300 font-semibold mt-0.5">
                Cobrado anualmente em parcela única de{' '}
                <strong>
                  {formatCentsToBRL(
                    getAnnualPriceCents(activePlanObj.slug, acervoConfig)
                  )}
                </strong>{' '}
                (12 meses).
              </p>
            )}
          </div>
          <span className="px-3 py-1 rounded-full bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300">
            Todos os planos incluem o Rubsax Transposer PRO
          </span>
        </div>

        {selectedPlanSlug !== 'master' ? (
          <div className="space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-zinc-300">
              1. Escolha o Pacote
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {ACERVO_PACKS.map((pk) => {
                const active = selectedPack === pk.slug;
                return (
                  <div
                    key={pk.slug}
                    className={`rounded-2xl border flex flex-col justify-between transition ${
                      active
                        ? 'bg-sax-500/15 border-sax-500 text-white'
                        : 'bg-studio-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPack(pk.slug)}
                      className="p-4 pb-2 text-left flex-1 w-full"
                    >
                      <p className="text-sm font-extrabold">{pk.shortName}</p>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                        {pk.description}
                      </p>
                    </button>
                    <div className="px-4 pb-3 pt-1">
                      <a
                        href={buildCatalogCollectionUrl(
                          ctxSettings.support_links.catalog_url,
                          pk.slug
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-sax-400 hover:text-sax-300 transition"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Ver músicas no Catálogo</span>
                        <ExternalLink className="w-3 h-3 opacity-70" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2.5 font-semibold">
            <Crown className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              No plano Master, você recebe <strong>1 único link</strong> com todo o Acervo (Harpa
              Cristã, Coleção Gospel e Repertório Geral) em todas as 4 afinações!
            </span>
          </div>
        )}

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

        {/* Checklist visual vivo antes do pagamento */}
        <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-2.5 text-xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-sax-400">
            Checklist antes de finalizar
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div
              className={`px-3 py-2 rounded-xl border flex items-center gap-2 font-semibold ${
                showcaseChecklist.planOk
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                  : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
              }`}
            >
              {showcaseChecklist.planOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                Plano: <strong>{activePlanObj?.name}</strong>
              </span>
            </div>

            <div
              className={`px-3 py-2 rounded-xl border flex items-center gap-2 font-semibold ${
                showcaseChecklist.packOk
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                  : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
              }`}
            >
              {showcaseChecklist.packOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {selectedPlanSlug === 'master'
                  ? '3 pacotes inclusos'
                  : selectedPack
                  ? getPackLabel(selectedPack)
                  : 'Escolha o pacote'}
              </span>
            </div>

            <div
              className={`px-3 py-2 rounded-xl border flex items-center gap-2 font-semibold ${
                showcaseChecklist.tuningOk
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                  : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
              }`}
            >
              {showcaseChecklist.tuningOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {selectedPlanSlug !== 'essencial'
                  ? '4 afinações inclusas'
                  : selectedTuning
                  ? getTuningLabel(selectedTuning)
                  : 'Escolha a afinação'}
              </span>
            </div>

            <div
              className={`px-3 py-2 rounded-xl border flex items-center gap-2 font-semibold ${
                showcaseChecklist.emailOk
                  ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                  : 'bg-amber-950/25 border-amber-500/35 text-amber-200'
              }`}
            >
              {showcaseChecklist.emailOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate">
                {showcaseChecklist.emailOk
                  ? driveEmailValidation.email
                  : 'E-mail Google do Drive'}
              </span>
            </div>
          </div>
        </div>

        {/* Botões Reais de Checkout: Cartão Recorrente + Pix 30 dias */}
        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={checkoutBusy !== null || isReadOnlyPreview}
            title={isReadOnlyPreview ? 'Desativado no modo visualização Admin' : undefined}
            onClick={() => handleRequestShowcaseCheckout('card')}
            className={`inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-xs sm:text-sm font-extrabold shadow-lg disabled:opacity-50 active:scale-[0.97] transition ${
              showcaseChecklist.allOk
                ? 'bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 shadow-sax-500/25'
                : 'bg-zinc-800 border border-zinc-600 text-zinc-300'
            }`}
          >
            {checkoutBusy === 'card' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CreditCard className="w-4 h-4" />
            )}
            <span>
              {effectiveBillingCycle === 'annual'
                ? 'Assinar no Cartão (Anual - 12 meses)'
                : 'Assinar no Cartão (Mensal Recorrente)'}
            </span>
          </button>

          {acervoConfig.pix_30d_enabled && (
            <button
              type="button"
              disabled={checkoutBusy !== null || isReadOnlyPreview}
              title={isReadOnlyPreview ? 'Desativado no modo visualização Admin' : undefined}
              onClick={() => handleRequestShowcaseCheckout('pix')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-sax-500/45 text-sax-300 text-xs sm:text-sm font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
            >
              {checkoutBusy === 'pix' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <QrCode className="w-4 h-4" />
              )}
              <span>
                {effectiveBillingCycle === 'annual'
                  ? 'Pagar Anual no Pix (12 meses)'
                  : 'Pagar com Pix (30 dias avulso)'}
              </span>
            </button>
          )}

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
              disabled={checkoutBusy !== null}
              onClick={() => handleRequestShowcaseCheckout('admin')}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/45 text-emerald-200 text-xs sm:text-sm font-extrabold disabled:opacity-50 active:scale-[0.97] transition"
            >
              {checkoutBusy === 'admin' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crown className="w-4 h-4" />
              )}
              <span>Simular ativação (Teste Admin)</span>
            </button>
          )}
        </div>
          </>
        )}
      </section>

      {/* Modal rápido de conferência final antes de abrir pagamento */}
      {confirmModal && selectedPlanSlug && activePlanObj && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-studio-900 border-2 border-sax-500/50 shadow-2xl overflow-hidden text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-sax-400" />
                <span>Confira sua escolha antes de pagar</span>
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm">
              <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Plano:</span>
                  <strong className="text-white text-right">
                    {activePlanObj.name} (
                    {effectiveBillingCycle === 'annual'
                      ? `${formatCentsToBRL(
                          getAnnualPriceCents(activePlanObj.slug, acervoConfig)
                        )} / ano`
                      : `${formatCentsToBRL(activePlanObj.price_cents)} / mês`}
                    )
                  </strong>
                </div>
                {effectiveBillingCycle === 'annual' && (
                  <p className="text-[11px] text-emerald-300 font-semibold text-right">
                    Cobrado anualmente em parcela única (12 meses).
                  </p>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Pacote:</span>
                  <strong className="text-white text-right">
                    {selectedPlanSlug === 'master'
                      ? 'Acervo Completo (Harpa, Gospel e Geral)'
                      : getPackLabel(selectedPack)}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Afinação:</span>
                  <strong className="text-white text-right">
                    {selectedPlanSlug === 'essencial'
                      ? getTuningLabel(selectedTuning)
                      : 'Todas as 4 afinações'}
                  </strong>
                </div>
                <div className="flex justify-between gap-2 pt-2 border-t border-zinc-800">
                  <span className="text-zinc-400 shrink-0">E-mail Google:</span>
                  <strong className="text-sax-300 font-mono text-right break-all">
                    {driveEmailValidation.email}
                  </strong>
                </div>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Trocas de pacote, afinação ou e-mail Google após ativação têm intervalo de{' '}
                <strong>{acervoConfig.selection_change_cooldown_days} dias</strong>. Confira se
                está tudo certo antes de continuar!
              </p>

              <div className="flex flex-col sm:flex-row gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs"
                >
                  Voltar e ajustar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const method = confirmModal.method;
                    setConfirmModal(null);
                    if (method === 'admin') {
                      void handleSimulateAdminActivation();
                    } else {
                      void startCheckoutFlow(method, {
                        planSlug: selectedPlanSlug,
                        pack: selectedPack,
                        tuning: selectedTuning,
                        googleDriveEmail: driveEmailValidation.email,
                        billingCycle: effectiveBillingCycle,
                      });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 font-extrabold text-xs"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {confirmModal.method === 'admin'
                      ? 'Confirmar Simulação Admin'
                      : confirmModal.method === 'card'
                      ? 'Tudo certo, ir para Cartão'
                      : 'Tudo certo, gerar QR Code Pix'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {renderPixModal()}

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingCheckoutMethod(null);
        }}
        googleNextPath="/acervo"
        subtitle="Entre com Google ou e-mail para finalizar sua assinatura do Acervo Rubsax."
        onAuthenticated={(u) => {
          setAuthUserImmediate(u);
          void Promise.all([refreshAuth(), loadAcervoMe()]);
          if (pendingCheckoutMethod) {
            setPendingCheckoutMethod(null);
          }
        }}
      />
    </div>
  );
}
