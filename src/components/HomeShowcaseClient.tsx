'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from './AuthProvider';
import AuthModal from './AuthModal';
import EcosystemFooter from './EcosystemFooter';
import HelpAccordion, { type HelpFaqItem } from './HelpAccordion';
import {
  type AcervoBillingCycle,
  type AcervoPlanoRow,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  buildCatalogCollectionUrl,
  formatCentsToBRL,
  getAnnualDiscountPercent,
  getAnnualMonthlyEquivalentCents,
  getAnnualPriceCents,
} from '@/lib/acervo';
import type { PublicTestimonialsPayload } from '@/lib/feedbacks';
import type { AppSettings } from '@/lib/settings';
import { recordInternalRoute } from '@/lib/nav-history';
import { signOutUser } from '@/lib/supabase/client';
import {
  extractYouTubeVideoId,
  getYouTubeEmbedUrl,
  getYouTubeWatchUrl,
} from '@/lib/youtube';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Crown,
  ExternalLink,
  FileAudio,
  FileText,
  FolderOpen,
  HelpCircle,
  Layers,
  LogIn,
  Megaphone,
  Menu,
  Music,
  PlayCircle,
  Quote,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Sparkles,
  Star,
  User,
  Users,
  X,
} from 'lucide-react';

interface HomeShowcaseClientProps {
  initialSettings: AppSettings;
  initialPlans: AcervoPlanoRow[];
  initialTestimonials?: PublicTestimonialsPayload;
  initialAuthError?: string | null;
}

const LIFETIME_PACKAGES_URL =
  'https://rubsax.com.br/pacotes-e-megapacks?sort_by=highest_price';

const PLAN_HIGHLIGHTS: Record<
  AcervoPlanoRow['slug'],
  {
    badge: string;
    subtitle: string;
    bullets: string[];
  }
> = {
  essencial: {
    badge: 'Mensal',
    subtitle: 'Ideal para quem toca em uma afinação principal.',
    bullets: [
      '1 Pacote à sua escolha (Harpa Cristã, Coleção Gospel ou Repertório Geral)',
      '1 Afinação à sua escolha (Dó, Sib, Mib ou Sib Clave de Fá)',
    ],
  },
  completo: {
    badge: 'Mais Escolhido',
    subtitle: 'Perfeito para quem toca mais de um instrumento ou lidera equipe.',
    bullets: [
      '1 Pacote completo (Harpa Cristã, Coleção Gospel ou Repertório Geral)',
      'Todas as 4 afinações inclusas (Dó, Sib, Mib e Sib Clave de Fá)',
    ],
  },
  master: {
    badge: 'Acervo Completo',
    subtitle: 'Acesso total a todas as pastas do ecossistema Rubsax.',
    bullets: [
      'Todos os 3 Pacotes (Harpa Cristã + Coleção Gospel + Repertório Geral)',
      'Todas as 4 afinações (Dó, Sib, Mib e Sib Clave de Fá) em um único link',
    ],
  },
};

interface InstrumentOption {
  id: string;
  label: string;
  tuningBadge: string;
  deliveredTuning: string;
  instrumentsList: string;
  transposerBenefit: string;
  recommendedPlan: 'essencial' | 'completo';
  recommendedLabel: string;
  recommendedReason: string;
}

const INSTRUMENT_OPTIONS: InstrumentOption[] = [
  {
    id: 'mib',
    label: 'Sax Alto / Barítono (Mib)',
    tuningBadge: 'Afinação Mib',
    deliveredTuning: 'Partituras escritas em Mi bemol (Mib)',
    instrumentsList: 'Sax Alto, Sax Barítono e Requinta',
    transposerBenefit:
      'Cifras já convertidas para Tom Escrito (Mib) ou Tom Original (Piano), ajuste de oitava e impressão limpa em PDF.',
    recommendedPlan: 'essencial',
    recommendedLabel: 'Plano Essencial (ou Completo se tocar mais afinações)',
    recommendedReason:
      'Ideal para quem foca em Sax Alto/Barítono e quer economia máxima com tudo pronto em Mib + Transposer PRO.',
  },
  {
    id: 'sib',
    label: 'Sax Tenor / Soprano / Trompete / Clarinete (Sib)',
    tuningBadge: 'Afinação Sib',
    deliveredTuning: 'Partituras escritas em Si bemol (Sib)',
    instrumentsList: 'Sax Tenor, Sax Soprano, Trompete e Clarinete',
    transposerBenefit:
      'Mude o tom em 1 clique pelo menor caminho sem perder cifras transpostas para Sib ou acidentes.',
    recommendedPlan: 'essencial',
    recommendedLabel: 'Plano Essencial (ou Completo se tocar mais afinações)',
    recommendedReason:
      'Receba seu pacote preferido inteiro escrito em Sib e adapte qualquer música para a voz do cantor em segundos.',
  },
  {
    id: 'do',
    label: 'Flauta / Violino / Teclado / Oboé (Dó)',
    tuningBadge: 'Afinação Dó',
    deliveredTuning: 'Partituras em tom de concerto (Dó / Clave de Sol)',
    instrumentsList: 'Flauta Transversal, Violino, Teclado, Piano, Oboé e Melódica',
    transposerBenefit:
      'Agrupamento automático de Pauta Dupla (Piano Clave de Sol + Fá) e edição de quebras de compasso e página.',
    recommendedPlan: 'essencial',
    recommendedLabel: 'Plano Essencial (ou Completo para equipe)',
    recommendedReason:
      'Perfeito para abrir no tablet ou imprimir na hora do ensaio e ajustar a tonalidade do repertório ao vivo.',
  },
  {
    id: 'fa',
    label: 'Trombone / Eufônio / Violoncelo (Sib Clave de Fá)',
    tuningBadge: 'Sib Clave de Fá',
    deliveredTuning: 'Partituras em Sib prontas na Clave de Fá',
    instrumentsList: 'Trombone, Eufônio (Bombardino) e Violoncelo',
    transposerBenefit:
      'Extração de pautas limpas, controle de oitava individual e ajuste de escala dos pentagramas.',
    recommendedPlan: 'essencial',
    recommendedLabel: 'Plano Essencial (ou Completo para banda)',
    recommendedReason:
      'Todas as músicas organizadas em Sib na Clave de Fá, prontas para leitura confortável no ensaio ou apresentação.',
  },
  {
    id: 'multi',
    label: 'Toco + de 1 instrumento / Equipe',
    tuningBadge: 'Todas as 4 Afinações',
    deliveredTuning: 'Dó + Sib + Mib + Sib Clave de Fá juntas',
    instrumentsList: 'Ministérios de música, professores, bandas e multi-instrumentistas',
    transposerBenefit:
      'Grade Completa e extração individual de todas as pautas orquestrais no Rubsax Transposer PRO incluso.',
    recommendedPlan: 'completo',
    recommendedLabel: 'Plano Completo (ou Master para os 3 pacotes)',
    recommendedReason:
      'Tenha as 4 afinações do pacote escolhidas lado a lado no Google Drive e atenda qualquer músico da equipe.',
  },
];

interface ExplorerTab {
  id: string;
  label: string;
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  ctaHref: string;
  ctaLabel: string;
  catalogCollection?: 'harpa' | 'gospel' | 'geral';
  catalogLabel?: string;
  external?: boolean;
}

const EXPLORER_TABS: ExplorerTab[] = [
  {
    id: 'harpa',
    label: 'Harpa Cristã',
    badge: 'Coleção Clássica',
    title: 'Hinos da Harpa Cristã organizados por afinação',
    description:
      'Ideal para cultos, casamentos, ensaios e apresentações. Toque os hinos disponíveis no acervo já na afinação do seu instrumento, com acompanhamento e arquivo editável (confira a lista atualizada no Catálogo Oficial).',
    highlights: [
      'Seleção de hinos da Harpa Cristã em PDF (lista atualizada no Catálogo Oficial)',
      'Playbacks MP3 de apoio para ensaio organizados nas pastas',
      'Arquivos editáveis .mscz compatíveis com o Rubsax Transposer',
      'Disponível em Dó, Sib, Mib, Sib Clave de Fá ou todas juntas',
    ],
    ctaHref: '/acervo?plan=completo',
    ctaLabel: 'Assinar Harpa Cristã',
    catalogCollection: 'harpa',
    catalogLabel: 'Ver lista da Harpa no Catálogo',
  },
  {
    id: 'gospel',
    label: 'Coleção Gospel',
    badge: 'Atualizações Contínuas',
    title: 'Louvores gospel atuais e consagrados',
    description:
      'Um acervo vivo para igrejas, solos e ministérios de louvor, com repertório variado e novas partituras adicionadas diretamente nas pastas do Google Drive.',
    highlights: [
      'Partituras em PDF com diagramação limpa e fiel',
      'Playbacks MP3 de apoio para ensaio e estudo no andamento',
      'Arquivos .mscz para mudar o tom para qualquer vocalista',
      'Acesso imediato em modo leitor após confirmação',
    ],
    ctaHref: '/acervo?plan=completo',
    ctaLabel: 'Assinar Coleção Gospel',
    catalogCollection: 'gospel',
    catalogLabel: 'Ver lista Gospel no Catálogo',
  },
  {
    id: 'geral',
    label: 'Repertório Geral',
    badge: 'Versátil para Eventos',
    title: 'MPB, sertanejo, temas variados e muito mais',
    description:
      'Excelente para músicos que tocam em eventos sociais, restaurantes, recepções e apresentações variadas e querem repertório sempre pronto no bolso.',
    highlights: [
      'Músicas populares, temas marcantes e arranjos versáteis',
      'PDF + Playback MP3 + editável .mscz na mesma estrutura',
      'Organização separada por afinação para leitura rápida',
      'Troca de pacote disponível a cada 30 dias no painel',
    ],
    ctaHref: '/acervo?plan=essencial',
    ctaLabel: 'Assinar Repertório Geral',
    catalogCollection: 'geral',
    catalogLabel: 'Ver Repertório Geral no Catálogo',
  },
  {
    id: 'transposer',
    label: 'Bônus: Transposer PRO',
    badge: 'Incluso nos 3 Planos',
    title: 'Rubsax Transposer PRO sem pagar nada a mais',
    description:
      'Todo assinante ativo do Acervo recebe automaticamente acesso PRO completo ao nosso editor online Rubsax Transposer — ideal para ajustar qualquer arquivo .mscz, .mscx ou MusicXML em segundos.',
    highlights: [
      'Todas as ferramentas: Tom/Oitava, Cifras, Textos, Quebras e Pautas',
      'Cifras transpostas (Tom Original ou Escrito) e edição por compasso',
      'Extrator completo de pautas orquestrais e Grade Completa',
      'Modo Tela Cheia e exportação de PDF 100% limpo sem rodapé',
    ],
    ctaHref: '/editor',
    ctaLabel: 'Testar Editor Grátis Agora',
    catalogLabel: 'Ver Catálogo Completo',
  },
];

export default function HomeShowcaseClient({
  initialSettings,
  initialPlans,
  initialTestimonials,
  initialAuthError,
}: HomeShowcaseClientProps) {
  const {
    user,
    isDev,
    activeAcervoSubscription,
    activeSubscription,
    settings: ctxSettings,
    clearAuthSession,
    refreshAuth,
    setAuthUserImmediate,
  } = useAuth();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [authErrorBanner, setAuthErrorBanner] = useState<string | null>(
    initialAuthError || null
  );
  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>('mib');
  const [activeExplorerTabId, setActiveExplorerTabId] = useState<string>('harpa');
  const [billingCycle, setBillingCycle] = useState<AcervoBillingCycle>('monthly');
  const [showMobileStickyCta, setShowMobileStickyCta] = useState<boolean>(false);
  const [previewKeyIdx, setPreviewKeyIdx] = useState<number>(0);

  const testimonials = useMemo(
    () => initialTestimonials || { items: [], averageRating: 0, totalCount: 0 },
    [initialTestimonials]
  );

  const demoKeys = useMemo(
    () => [
      { tuning: 'Mib', key: 'Sol M', label: 'Sax Alto' },
      { tuning: 'Sib', key: 'Dó M', label: 'Sax Tenor' },
      { tuning: 'Dó', key: 'Sib M', label: 'Flauta / Piano' },
    ],
    []
  );

  const settings = initialSettings || ctxSettings;
  const plans =
    Array.isArray(initialPlans) && initialPlans.length > 0
      ? initialPlans
      : DEFAULT_ACERVO_PLANS_FALLBACK;

  const annualEnabled = Boolean(settings.acervo_config.annual_enabled);
  const effectiveCycle: AcervoBillingCycle =
    annualEnabled && billingCycle === 'annual' ? 'annual' : 'monthly';

  const lowestMonthlyCents = useMemo(
    () =>
      plans.reduce(
        (min, p) => (p.price_cents > 0 && p.price_cents < min ? p.price_cents : min),
        plans[0]?.price_cents || 1990
      ),
    [plans]
  );

  const maxAnnualDiscountPct = useMemo(
    () =>
      annualEnabled
        ? plans.reduce((max, p) => {
            const ann = getAnnualPriceCents(p.slug, settings.acervo_config);
            const disc = getAnnualDiscountPercent(p.price_cents, ann);
            return disc > max ? disc : max;
          }, 0)
        : 0,
    [annualEnabled, plans, settings.acervo_config]
  );

  const showcaseVideoId = useMemo(
    () => extractYouTubeVideoId(settings.acervo_config.showcase_youtube_url || ''),
    [settings.acervo_config.showcase_youtube_url]
  );

  const selectedInstrument = useMemo(
    () =>
      INSTRUMENT_OPTIONS.find((item) => item.id === selectedInstrumentId) ||
      INSTRUMENT_OPTIONS[0],
    [selectedInstrumentId]
  );

  const activeExplorerTab = useMemo(
    () =>
      EXPLORER_TABS.find((tab) => tab.id === activeExplorerTabId) ||
      EXPLORER_TABS[0],
    [activeExplorerTabId]
  );

  const pixEnabled = settings.acervo_config.pix_30d_enabled !== false;
  const graceDays = settings.acervo_config.grace_days || 3;
  const emailCooldownDays = settings.acervo_config.email_change_cooldown_days || 30;
  const selectionCooldownDays =
    settings.acervo_config.selection_change_cooldown_days || 30;
  const freeCooldownDays = settings.free_pass.cooldown_days || 7;
  const freeUnlockHours = settings.free_pass.unlock_hours || 24;

  useEffect(() => {
    recordInternalRoute('/');
  }, []);

  // Scroll-reveal leve via IntersectionObserver (100% client-side/GPU)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (elements.length === 0) return;

    if (!('IntersectionObserver' in window)) {
      elements.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -32px 0px' }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Animação leve do mini-preview de transposição (client-side)
  useEffect(() => {
    const id = window.setInterval(() => {
      setPreviewKeyIdx((prev) => (prev + 1) % 3);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  // Barra fixa discreta no mobile quando o usuário sai do Hero e ainda não chegou nos Planos
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const heroEl = document.getElementById('hero-section');
    const plansEl = document.getElementById('planos-acervo');
    if (!heroEl || !plansEl) return;

    let heroVisible = true;
    let plansVisible = false;

    const update = () => {
      setShowMobileStickyCta(!heroVisible && !plansVisible);
    };

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroEl) heroVisible = entry.isIntersecting;
          if (entry.target === plansEl) plansVisible = entry.isIntersecting;
        }
        update();
      },
      { threshold: 0.08 }
    );

    obs.observe(heroEl);
    obs.observe(plansEl);
    return () => obs.disconnect();
  }, []);

  const handleSpotlightMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    await signOutUser();
    clearAuthSession();
  };

  const scrollToPlans = () => {
    const el = document.getElementById('planos-acervo');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const faqItems: HelpFaqItem[] = [
    {
      id: 'drive-delivery',
      category: 'Entrega',
      question: 'Como funciona a liberação das partituras no Google Drive?',
      answer: [
        'Ao assinar qualquer plano do Acervo Rubsax, você informa o seu e-mail Google (gmail.com ou conta Google válida). Assim que o pagamento é confirmado, nosso sistema libera automaticamente a pasta correspondente em modo somente leitura no Google Drive.',
        'Você encontra os links organizados dentro da área Meu Acervo e também recebe tudo por e-mail. Dentro das pastas estão os PDFs prontos para tocar, playbacks MP3 para ensaio e arquivos editáveis .mscz.',
      ],
    },
    {
      id: 'plan-differences',
      category: 'Planos',
      question: 'Qual é a diferença entre Essencial, Completo e Master?',
      answer: [
        'No Essencial, você escolhe 1 pacote (Harpa Cristã, Coleção Gospel ou Repertório Geral) e 1 afinação específica (Dó, Sib, Mib ou Sib Clave de Fá).',
        'No Completo, você escolhe 1 pacote e recebe todas as 4 afinações juntas — ideal para quem toca mais de um instrumento ou ensina alunos. Já no Master, os 3 pacotes e todas as 4 afinações ficam liberados em um único link completo no Drive.',
      ],
    },
    {
      id: 'switch-cooldown',
      category: 'Trocas',
      question: 'Posso trocar de pacote, afinação ou e-mail Google depois?',
      answer: [
        `Sim! Diretamente na área Meu Acervo você pode atualizar o e-mail Google vinculado (intervalo de ${emailCooldownDays} dias entre trocas) e, nos planos Essencial e Completo, trocar o pacote ou a afinação (intervalo de ${selectionCooldownDays} dias entre trocas).`,
        'Quando quiser subir ou mudar de nível (por exemplo, de Essencial para Completo ou Master), basta usar o botão de Trocar de Plano no seu painel.',
      ],
    },
    {
      id: 'cancel-no-annual',
      category: 'Cancelamento',
      question: annualEnabled
        ? 'Como funciona o cancelamento do mensal e do anual?'
        : 'Existe fidelidade, plano anual ou teste grátis no Acervo?',
      answer: [
        annualEnabled
          ? 'No plano mensal não há fidelidade: você cancela em 1 clique dentro de Minha Conta e mantém o acesso até o último dia pago. Na opção anual, o valor de 12 meses é cobrado anualmente em parcela única (informado antes do pagamento) e garante acesso completo durante todo o ano.'
          : 'Não há plano anual ativo no momento nem fidelidade no Acervo: todos os planos são mensais e podem ser cancelados em 1 clique dentro de Minha Conta. Ao cancelar a renovação, seu acesso ao Drive e ao Transposer PRO continua normalmente até o último dia do ciclo já pago.',
        'O Acervo não possui período de teste grátis. Para conhecer nossa tecnologia antes de assinar, abra o Rubsax Transposer gratuitamente com a partitura demo completa "Parabéns pra Você" ou use 1 música grátis a cada 7 dias.',
      ],
    },
    {
      id: 'payment-grace',
      category: 'Pagamento',
      question: 'Como funcionam o atraso no cartão e o pagamento via Pix 30 dias?',
      answer: [
        `No Cartão de Crédito recorrente, se houver falha na renovação mensal, você conta com ${graceDays} dias de tolerância para regularizar sem perder o acesso às pastas nem ao Transposer PRO.`,
        pixEnabled
          ? 'No Pix 30 dias, não há débito automático: você paga apenas o ciclo de 30 dias e recebe lembretes por e-mail antes do vencimento caso deseje renovar. Se expirar, o acesso é encerrado automaticamente e você pode reativar quando quiser.'
          : 'A renovação mensal é processada com segurança via Mercado Pago, com aviso imediato por e-mail em caso de pendência ou cancelamento.',
      ],
    },
    {
      id: 'transposer-included',
      category: 'Benefício Cruzado',
      question: 'O Rubsax Transposer PRO está mesmo incluso na assinatura do Acervo?',
      answer: [
        'Sim! Enquanto sua assinatura do Acervo Rubsax estiver ativa (ou dentro do período pago / tolerância), sua conta recebe automaticamente acesso PRO completo ao Rubsax Transposer: todas as ferramentas de edição, cifras transpostas, extração de todas as pautas, Modo Tela Cheia e PDF limpo sem rodapé gratuito.',
      ],
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-studio-950 text-zinc-100 overflow-x-hidden">
      {/* Faixa opcional de anúncio configurada no /admin */}
      {settings.announcement.enabled &&
        settings.announcement.message.trim() &&
        !announcementDismissed && (
          <div
            className={`px-4 py-2 text-xs sm:text-sm border-b flex items-center justify-between gap-3 ${
              settings.announcement.type === 'warning'
                ? 'bg-amber-950/90 border-amber-500/50 text-amber-100'
                : settings.announcement.type === 'promo'
                ? 'bg-gradient-to-r from-[#D97706]/30 via-sax-500/20 to-[#D97706]/30 border-sax-500/50 text-sax-100'
                : 'bg-sky-950/80 border-sky-500/40 text-sky-100'
            }`}
          >
            <div className="flex items-center gap-2 mx-auto text-center flex-wrap justify-center">
              <Megaphone className="w-4 h-4 text-sax-400 shrink-0" />
              <span className="font-semibold">{settings.announcement.message}</span>
              {settings.announcement.link_url && (
                <a
                  href={settings.announcement.link_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-extrabold text-sax-300 hover:text-sax-200"
                >
                  {settings.announcement.link_label || 'Saiba mais'}
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setAnnouncementDismissed(true)}
              className="p-1 rounded-lg hover:bg-black/25 text-current shrink-0"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      {/* Alerta de erro de login caso redirecionado com ?auth_error=... */}
      {authErrorBanner && (
        <div className="bg-red-950/90 border-b border-red-500/50 px-4 py-2.5 text-red-100 text-xs sm:text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 max-w-4xl">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="font-semibold">
              Não foi possível concluir o login ({authErrorBanner}). Tente novamente.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAuthErrorBanner(null)}
            className="px-2.5 py-1 rounded-lg bg-red-900/60 hover:bg-red-800 text-xs font-semibold"
          >
            Fechar
          </button>
        </div>
      )}

      {/* CABEÇALHO GLOBAL */}
      <header className="sticky top-0 z-30 bg-studio-900/95 backdrop-blur-md border-b border-zinc-800 px-4 sm:px-6 py-3 shadow-lg">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 hover:opacity-90 transition shrink-0"
          >
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sax-400 to-sax-600 p-1 flex items-center justify-center shadow-md shadow-sax-500/20 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon.png"
                alt="Rubsax Logo"
                className="w-full h-full object-contain rounded-lg"
              />
            </span>
            <div>
              <span className="block text-sm sm:text-base font-extrabold tracking-tight text-white leading-tight">
                RUBSAX <span className="text-sax-400">PARTITURAS</span>
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-widest text-zinc-400 font-semibold">
                Acervo &amp; Transposer
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1.5 text-xs font-bold">
            <Link
              href="/acervo"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-zinc-200 hover:text-sax-300 hover:bg-zinc-800/80 transition"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sax-400" />
              <span>Acervo</span>
            </Link>
            <Link
              href="/editor"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-zinc-200 hover:text-sax-300 hover:bg-zinc-800/80 transition"
            >
              <Sliders className="w-3.5 h-3.5 text-sax-400" />
              <span>Transposer</span>
            </Link>
            <Link
              href="/ajuda"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-zinc-200 hover:text-sax-300 hover:bg-zinc-800/80 transition"
            >
              <HelpCircle className="w-3.5 h-3.5 text-sax-400" />
              <span>Ajuda</span>
            </Link>
            <a
              href={buildCatalogCollectionUrl(settings.support_links.catalog_url)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-zinc-200 hover:text-sax-300 hover:bg-zinc-800/80 transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-sax-400" />
              <span>Catálogo</span>
            </a>
            <a
              href={settings.support_links.store_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sax-500/15 hover:bg-sax-500/25 text-sax-300 border border-sax-500/40 transition"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-sax-400" />
              <span>Loja Oficial</span>
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {!user ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-100 text-slate-900 text-xs font-extrabold shadow-sm active:scale-[0.97] transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-full sm:rounded-xl bg-zinc-800/95 hover:bg-zinc-700 border border-sax-500/40 text-xs font-bold text-zinc-100 shadow-md transition active:scale-[0.97]"
                  aria-label="Abrir menu da conta"
                >
                  {user.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatar_url}
                      alt={user.full_name || user.email}
                      className="w-6 h-6 rounded-full object-cover ring-2 ring-sax-400/70"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded-full bg-sax-500/20 ring-2 ring-sax-400/70 flex items-center justify-center">
                      <User className="w-3.5 h-3.5 text-sax-400" />
                    </span>
                  )}
                  <span className="max-w-[90px] truncate hidden sm:inline">
                    {user.full_name?.split(' ')[0] || user.email.split('@')[0]}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-sax-400 transition-transform ${
                      userMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {userMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setUserMenuOpen(false)}
                    />
                    <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl bg-studio-900 border border-zinc-700 shadow-2xl py-1.5 z-50 text-xs">
                      <div className="px-3.5 py-2 border-b border-zinc-800">
                        <p className="font-bold text-white truncate">
                          {user.full_name || 'Músico Rubsax'}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{user.email}</p>
                      </div>
                      <Link
                        href="/acervo"
                        onClick={() => setUserMenuOpen(false)}
                        className="w-full px-3.5 py-2.5 hover:bg-zinc-800 text-zinc-100 font-bold flex items-center gap-2"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-sax-400" />
                        <span>Meu Acervo</span>
                      </Link>
                      <Link
                        href="/editor"
                        onClick={() => setUserMenuOpen(false)}
                        className="w-full px-3.5 py-2.5 hover:bg-zinc-800 text-zinc-100 font-semibold flex items-center gap-2"
                      >
                        <Sliders className="w-3.5 h-3.5 text-sax-400" />
                        <span>Abrir Transposer</span>
                      </Link>
                      <Link
                        href="/conta"
                        onClick={() => setUserMenuOpen(false)}
                        className="w-full px-3.5 py-2.5 hover:bg-zinc-800 text-zinc-200 font-semibold flex items-center gap-2"
                      >
                        <Crown className="w-3.5 h-3.5 text-sax-400" />
                        <span>Minha Conta</span>
                      </Link>
                      {isDev && (
                        <Link
                          href="/admin"
                          onClick={() => setUserMenuOpen(false)}
                          className="w-full px-3.5 py-2.5 hover:bg-zinc-800 text-sax-300 font-bold flex items-center gap-2"
                        >
                          <Shield className="w-3.5 h-3.5 text-sax-400" />
                          <span>Painel /admin</span>
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-red-950/40 text-red-300 font-semibold border-t border-zinc-800 mt-1"
                      >
                        Sair da Conta
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
              aria-label="Abrir menu de navegação"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden mt-3 pt-3 border-t border-zinc-800 grid grid-cols-2 gap-2 text-xs font-bold animate-fadeIn">
            <Link
              href="/acervo"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sax-500/15 text-sax-200 border border-sax-500/40"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sax-400" />
              <span>Meu Acervo</span>
            </Link>
            <Link
              href="/editor"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sky-500/15 text-sky-200 border border-sky-500/40"
            >
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              <span>Transposer</span>
            </Link>
            <Link
              href="/conta"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-800/80 text-zinc-100 border border-zinc-700"
            >
              <User className="w-3.5 h-3.5 text-sax-400" />
              <span>Minha Conta</span>
            </Link>
            <Link
              href="/ajuda"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-800/80 text-zinc-100 border border-zinc-700"
            >
              <HelpCircle className="w-3.5 h-3.5 text-sax-400" />
              <span>Ajuda / FAQ</span>
            </Link>
            <Link
              href="/planos"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-800/80 text-zinc-100 border border-zinc-700"
            >
              <Crown className="w-3.5 h-3.5 text-sax-400" />
              <span>Planos Transposer</span>
            </Link>
            <a
              href={buildCatalogCollectionUrl(settings.support_links.catalog_url)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-800/80 text-zinc-100 border border-zinc-700"
            >
              <BookOpen className="w-3.5 h-3.5 text-sax-400" />
              <span>Catálogo</span>
              <ExternalLink className="w-3 h-3 opacity-60 ml-auto" />
            </a>
            <a
              href={settings.support_links.store_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-sax-500/15 text-sax-300 border border-sax-500/40"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-sax-400" />
              <span>Visitar Loja Oficial</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </a>
          </div>
        )}
      </header>

      <main className="flex-1 w-full">
        {/* BLOCO 1 — HERO CINEMATOGRÁFICO */}
        <section id="hero-section" className="relative overflow-hidden border-b border-zinc-800/80">
          {/* Luz ambiente âmbar GPU */}
          <div
            aria-hidden="true"
            className="rubsax-glow-pulse pointer-events-none absolute -top-24 left-1/2 w-[780px] h-[420px] rounded-full bg-[radial-gradient(circle,_rgba(245,158,11,0.22),_transparent_65%)] blur-2xl"
          />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-8">
            {user && activeAcervoSubscription && (
              <div className="flex justify-center sm:justify-start animate-fadeIn">
                <Link
                  href="/acervo"
                  className="inline-flex flex-wrap items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-950/65 hover:bg-emerald-950/85 border border-emerald-500/50 text-emerald-200 text-xs sm:text-sm font-extrabold shadow-lg transition hover:-translate-y-0.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Assinatura Ativa ({activeAcervoSubscription.planName}) — Acessar minhas
                    pastas no Acervo
                  </span>
                  <ArrowRight className="w-4 h-4 text-emerald-400 shrink-0" />
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-7 space-y-5 text-center sm:text-left">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/40 text-sax-300 text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ecossistema Rubsax • Partituras &amp; Transpositor Online</span>
                </span>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-[1.1]">
                  Todo o{' '}
                  <span className="bg-gradient-to-r from-sax-300 via-sax-400 to-amber-500 bg-clip-text text-transparent">
                    Acervo Rubsax
                  </span>{' '}
                  de partituras +{' '}
                  <span className="text-white">Transposer PRO</span> em um só lugar
                </h1>

                <p className="text-sm sm:text-base lg:text-lg text-zinc-300 leading-relaxed max-w-2xl mx-auto sm:mx-0">
                  Assine mensalmente (sem fidelidade) e libere no Google Drive partituras em{' '}
                  <strong>PDF</strong>, <strong>playback MP3 para ensaio</strong> e{' '}
                  <strong>editável .mscz</strong> para Dó, Sib, Mib e Sib Clave de Fá — já com o
                  transpositor online <strong>Rubsax Transposer PRO incluso</strong>.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={scrollToPlans}
                    className="rubsax-shimmer inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 text-sm font-extrabold shadow-xl shadow-sax-500/30 active:scale-[0.98] transition hover:-translate-y-0.5"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>Ver Planos do Acervo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <Link
                    href="/editor"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-studio-900/90 hover:bg-zinc-800 border border-sax-500/45 text-zinc-100 hover:text-white text-sm font-extrabold shadow-lg active:scale-[0.98] transition hover:-translate-y-0.5"
                  >
                    <Sliders className="w-4 h-4 text-sax-400" />
                    <span>Abrir Rubsax Transposer (Teste Grátis)</span>
                  </Link>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-2 pt-2 text-xs font-semibold text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Mensal sem fidelidade
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    PDF + MP3 + .mscz
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-sax-400" />
                    Transposer PRO incluso
                  </span>
                </div>

                {testimonials.totalCount > 0 && (
                  <div className="flex justify-center sm:justify-start pt-1">
                    <a
                      href="#depoimentos-rubsax"
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-studio-900/90 border border-sax-500/30 text-xs text-zinc-200 hover:border-sax-400 transition"
                    >
                      <span className="inline-flex items-center gap-0.5 text-sax-400">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3 h-3 ${
                              s <= Math.round(testimonials.averageRating)
                                ? 'fill-sax-400'
                                : 'text-zinc-600'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-extrabold text-white">
                        {testimonials.averageRating.toLocaleString('pt-BR')}
                      </span>
                      <span className="text-zinc-400">
                        • Avaliado por músicos reais
                      </span>
                    </a>
                  </div>
                )}
              </div>

              {/* Card visual flutuante com resumo de valor */}
              <div className="lg:col-span-5">
                <div
                  onMouseMove={handleSpotlightMove}
                  className="rubsax-float rubsax-spotlight-card relative rounded-3xl bg-gradient-to-br from-studio-900/95 via-studio-900 to-sax-500/10 border border-sax-500/35 p-6 shadow-2xl space-y-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-sax-300">
                      Resumo da Assinatura
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold">
                      A partir de {formatCentsToBRL(lowestMonthlyCents)}/mês
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-left">
                    <div className="rounded-2xl bg-studio-950/90 border border-zinc-800 p-3.5 space-y-1 transition hover:border-sax-500/40">
                      <div className="flex items-center justify-between">
                        <p className="text-xl font-black text-sax-400">3</p>
                        <FolderOpen className="w-4 h-4 text-sax-400/60" />
                      </div>
                      <p className="text-[11px] font-bold text-zinc-200 leading-tight">
                        Coleções Oficiais
                      </p>
                      <p className="text-[10px] text-zinc-400 leading-snug">
                        Harpa, Gospel e Repertório Geral
                      </p>
                    </div>
                    <div className="rounded-2xl bg-studio-950/90 border border-zinc-800 p-3.5 space-y-1 transition hover:border-emerald-500/40">
                      <div className="flex items-center justify-between">
                        <p className="text-xl font-black text-emerald-400">4</p>
                        <Music className="w-4 h-4 text-emerald-400/60" />
                      </div>
                      <p className="text-[11px] font-bold text-zinc-200 leading-tight">
                        Afinações Prontas
                      </p>
                      <p className="text-[10px] text-zinc-400 leading-snug">
                        Dó, Sib, Mib e Sib Clave de Fá
                      </p>
                    </div>
                    <div className="rounded-2xl bg-studio-950/90 border border-zinc-800 p-3.5 space-y-1 transition hover:border-sky-500/40">
                      <div className="flex items-center justify-between">
                        <p className="text-xl font-black text-sky-400">3 em 1</p>
                        <Layers className="w-4 h-4 text-sky-400/60" />
                      </div>
                      <p className="text-[11px] font-bold text-zinc-200 leading-tight">
                        Formatos na Pasta
                      </p>
                      <p className="text-[10px] text-zinc-400 leading-snug">
                        PDF + MP3 + .mscz
                      </p>
                    </div>
                    <div className="rounded-2xl bg-gradient-to-br from-sax-500/20 via-studio-950 to-amber-500/10 border border-sax-500/50 p-3.5 space-y-1 shadow-inner shadow-sax-500/10">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xl font-black text-amber-300">PRO</p>
                        <span className="px-1.5 py-0.5 rounded-full bg-sax-500/25 border border-sax-400/40 text-[9px] font-black uppercase tracking-wider text-sax-200">
                          Bônus
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-white leading-tight">
                        Transposer Incluso
                      </p>
                      <p className="text-[10px] text-amber-100/80 leading-snug">
                        Transponha tons, cifras + PDF limpo
                      </p>
                    </div>
                  </div>

                  {/* Mini-animação mostrando o ecossistema em ação (zero carga no servidor) */}
                  <div className="rounded-2xl bg-studio-950/90 border border-zinc-800/90 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-400 font-semibold truncate">
                      Transposição ao vivo:
                    </span>
                    <div
                      key={demoKeys[previewKeyIdx].tuning}
                      className="animate-fadeIn inline-flex items-center gap-1.5 font-extrabold"
                    >
                      <span className="px-2 py-0.5 rounded-md bg-sax-500/20 text-sax-300 border border-sax-500/40">
                        {demoKeys[previewKeyIdx].tuning}
                      </span>
                      <ArrowRight className="w-3 h-3 text-zinc-500" />
                      <span className="text-emerald-300">
                        {demoKeys[previewKeyIdx].key}
                      </span>
                      <span className="hidden sm:inline text-[10px] text-zinc-500 font-medium">
                        ({demoKeys[previewKeyIdx].label})
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-zinc-400 text-center inline-flex items-center justify-center gap-2 w-full">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 rubsax-live-dot shrink-0" />
                    <span>Liberação automática no Google Drive após confirmação.</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCO 2 — VÍDEO DINÂMICO (SE CONFIGURADO) + OS 3 CARDS DE PILARES SEMPRE VISÍVEIS */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
          {showcaseVideoId && (
            <div
              data-reveal
              className="rubsax-reveal rounded-3xl bg-gradient-to-b from-sax-500/15 via-studio-900 to-studio-900 border border-sax-500/40 p-5 sm:p-7 shadow-2xl space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PlayCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <h2 className="text-base sm:text-xl font-extrabold text-white">
                    Assista e conheça o Ecossistema Rubsax por dentro
                  </h2>
                </div>
                <a
                  href={getYouTubeWatchUrl(showcaseVideoId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-sax-400 hover:text-sax-300"
                >
                  <span>Assistir no YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="aspect-video w-full rounded-2xl overflow-hidden border border-zinc-800 bg-black shadow-inner">
                <iframe
                  src={getYouTubeEmbedUrl(showcaseVideoId)}
                  title="Apresentação do Ecossistema Rubsax"
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </div>
          )}

          {/* Os 3 cards de pilares ficam SEMPRE visíveis (com ou sem vídeo) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            <article
              data-reveal
              onMouseMove={handleSpotlightMove}
              className="rubsax-reveal rubsax-delay-1 rubsax-spotlight-card group rounded-3xl bg-studio-900/90 border border-zinc-800 hover:border-sax-500/50 p-6 space-y-3 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-sax-500/10"
            >
              <div className="w-12 h-12 rounded-2xl bg-sax-500/15 border border-sax-500/40 flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                <FileText className="w-5 h-5 text-sax-400" />
              </div>
              <h2 className="text-base font-extrabold text-white">
                1. PDF pronto para tocar
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Pastas organizadas por pacote e afinação (Dó, Sib, Mib e Sib Clave de Fá) para você
                abrir no tablet, celular ou imprimir na hora do ensaio.
              </p>
            </article>

            <article
              data-reveal
              onMouseMove={handleSpotlightMove}
              className="rubsax-reveal rubsax-delay-2 rubsax-spotlight-card group rounded-3xl bg-studio-900/90 border border-zinc-800 hover:border-emerald-500/50 p-6 space-y-3 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-emerald-500/10"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center transition-transform duration-300 group-hover:scale-110">
                  <FileAudio className="w-5 h-5 text-emerald-400" />
                </div>
                <div
                  className="flex items-end gap-1 h-6 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25"
                  aria-hidden="true"
                >
                  <span className="w-1 h-full rounded-full bg-emerald-400 rubsax-eq-bar" />
                  <span className="w-1 h-full rounded-full bg-emerald-300 rubsax-eq-bar" />
                  <span className="w-1 h-full rounded-full bg-emerald-400 rubsax-eq-bar" />
                </div>
              </div>
              <h2 className="text-base font-extrabold text-white">
                2. Playback MP3 para ensaio
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Estude no andamento certo e ganhe segurança na leitura com bases de apoio em MP3
                (áudio guia), organizadas na mesma pasta das suas partituras no Google Drive.
              </p>
            </article>

            <article
              data-reveal
              onMouseMove={handleSpotlightMove}
              className="rubsax-reveal rubsax-delay-3 rubsax-spotlight-card group rounded-3xl bg-studio-900/90 border border-zinc-800 hover:border-sky-500/50 p-6 space-y-3 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl hover:shadow-sky-500/10"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center transition-transform duration-300 group-hover:scale-110">
                  <Sliders className="w-5 h-5 text-sky-400" />
                </div>
                <div
                  className="flex flex-col gap-1.5 w-10 px-1.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25"
                  aria-hidden="true"
                >
                  <span className="relative h-0.5 w-full rounded bg-sky-500/40">
                    <span className="absolute -top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-sky-300 rubsax-slider-knob-1" />
                  </span>
                  <span className="relative h-0.5 w-full rounded bg-sky-500/40">
                    <span className="absolute -top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-sky-400 rubsax-slider-knob-2" />
                  </span>
                </div>
              </div>
              <h2 className="text-base font-extrabold text-white">
                3. Editável .mscz + Transposer PRO
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Precisa mudar o tom para o vocalista ou extrair outra voz? Use o arquivo{' '}
                <code className="text-sax-300">.mscz</code> no{' '}
                <strong className="text-zinc-200">Rubsax Transposer PRO</strong> já incluso.
              </p>
            </article>
          </div>
        </section>

        {/* BLOCO INTERATIVO 1 — TOQUE NO SEU INSTRUMENTO */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
          <div
            data-reveal
            className="rubsax-reveal rounded-3xl bg-studio-900/80 border border-zinc-800 p-6 sm:p-8 shadow-2xl space-y-6"
          >
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                <Users className="w-3.5 h-3.5" />
                <span>Simulação Interativa</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Qual é o seu instrumento? Veja o que você recebe pronto
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Toque em uma opção abaixo para ver a afinação entregue e o plano ideal para você.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {INSTRUMENT_OPTIONS.map((opt) => {
                const active = opt.id === selectedInstrumentId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedInstrumentId(opt.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all duration-200 active:scale-[0.97] ${
                      active
                        ? 'bg-gradient-to-r from-sax-500 to-sax-600 text-studio-950 border-sax-400 shadow-lg shadow-sax-500/20'
                        : 'bg-studio-950 text-zinc-300 border-zinc-700 hover:border-sax-500/50 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div
              key={selectedInstrument.id}
              className="animate-fadeIn rounded-2xl bg-studio-950/90 border border-sax-500/35 p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-center"
            >
              <div className="md:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-sax-500/20 border border-sax-500/45 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                    {selectedInstrument.tuningBadge}
                  </span>
                  <span className="text-xs font-semibold text-zinc-400">
                    {selectedInstrument.instrumentsList}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold text-white">
                  {selectedInstrument.deliveredTuning}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  <strong>No Transposer PRO incluso:</strong>{' '}
                  {selectedInstrument.transposerBenefit}
                </p>
                <p className="text-xs text-emerald-300 font-semibold">
                  Recomendação: {selectedInstrument.recommendedLabel} —{' '}
                  <span className="text-zinc-400 font-normal">
                    {selectedInstrument.recommendedReason}
                  </span>
                </p>
              </div>

              <div className="md:col-span-4 flex flex-col gap-2.5">
                <Link
                  href={`/acervo?plan=${selectedInstrument.recommendedPlan}`}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-sax-500 hover:bg-sax-400 text-studio-950 text-xs sm:text-sm font-extrabold shadow-lg transition hover:-translate-y-0.5"
                >
                  <span>Ir para este plano</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/editor"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold transition"
                >
                  <Sliders className="w-3.5 h-3.5 text-sax-400" />
                  <span>Testar no Transposer</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCO INTERATIVO 2 — EXPLORADOR POR ABAS DO ACERVO */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 sm:pb-16">
          <div data-reveal className="rubsax-reveal space-y-5">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                <Layers className="w-3.5 h-3.5" />
                <span>Explore o Conteúdo</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                O que você encontra dentro do Acervo Rubsax
              </h2>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {EXPLORER_TABS.map((tab) => {
                const isActive = tab.id === activeExplorerTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveExplorerTabId(tab.id)}
                    className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold border transition-all duration-200 ${
                      isActive
                        ? 'bg-studio-900 border-sax-500 text-sax-300 shadow-lg shadow-sax-500/15'
                        : 'bg-studio-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              key={activeExplorerTab.id}
              className="animate-fadeIn rounded-3xl bg-gradient-to-br from-studio-900 via-studio-900 to-sax-500/5 border border-zinc-800 p-6 sm:p-8 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
              <div className="lg:col-span-7 space-y-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                  {activeExplorerTab.badge}
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  {activeExplorerTab.title}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {activeExplorerTab.description}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <Link
                    href={activeExplorerTab.ctaHref}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sax-500 hover:bg-sax-400 text-studio-950 text-xs sm:text-sm font-extrabold transition hover:-translate-y-0.5"
                  >
                    <span>{activeExplorerTab.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <a
                    href={buildCatalogCollectionUrl(
                      settings.support_links.catalog_url,
                      activeExplorerTab.catalogCollection
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold transition"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-sax-400" />
                    <span>{activeExplorerTab.catalogLabel || 'Ver lista no Catálogo'}</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl bg-studio-950/90 border border-zinc-800 p-5 space-y-2.5">
                {activeExplorerTab.highlights.map((h, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* PROVA SOCIAL — DEPOIMENTOS APROVADOS (EXIBIDO APENAS QUANDO HOUVER ITENS) */}
        {testimonials.items.length > 0 && (
          <section
            id="depoimentos-rubsax"
            className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 sm:pb-16 scroll-mt-24 space-y-6"
          >
            <div data-reveal className="rubsax-reveal text-center max-w-2xl mx-auto space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                <Star className="w-3.5 h-3.5 fill-sax-400 text-sax-400" />
                <span>
                  Avaliação média {testimonials.averageRating.toLocaleString('pt-BR')} / 5
                </span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                O que os músicos estão dizendo
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Depoimentos reais enviados diretamente pelos usuários dentro da plataforma.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {testimonials.items.slice(0, 6).map((item, idx) => (
                <article
                  key={item.id}
                  data-reveal
                  onMouseMove={handleSpotlightMove}
                  className={`rubsax-reveal rubsax-spotlight-card rounded-3xl bg-studio-900/90 border border-zinc-800 hover:border-sax-500/40 p-5 sm:p-6 flex flex-col justify-between gap-4 transition-all duration-300 hover:-translate-y-1 ${
                    idx % 3 === 1
                      ? 'rubsax-delay-1'
                      : idx % 3 === 2
                      ? 'rubsax-delay-2'
                      : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5 text-sax-400">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= item.rating ? 'fill-sax-400' : 'text-zinc-700'
                            }`}
                          />
                        ))}
                      </div>
                      <Quote className="w-4 h-4 text-sax-500/35 shrink-0" />
                    </div>
                    <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                      &ldquo;{item.comment}&rdquo;
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80 text-xs">
                    <div className="min-w-0">
                      <p className="font-extrabold text-white truncate">
                        {item.display_name}
                      </p>
                      {item.instrument && (
                        <p className="text-[11px] text-zinc-400 truncate">
                          {item.instrument}
                        </p>
                      )}
                    </div>
                    {item.is_verified_subscriber && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold shrink-0">
                        <ShieldCheck className="w-3 h-3" />
                        Verificado
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* BLOCO 3 — OS 3 PLANOS MENSAIS DO ACERVO (DINÂMICOS DO SUPABASE) */}
        <section
          id="planos-acervo"
          className="scroll-mt-24 border-y border-zinc-800/80 bg-studio-900/35"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
            <div data-reveal className="rubsax-reveal text-center max-w-2xl mx-auto space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/40 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                <Crown className="w-3.5 h-3.5" />
                <span>
                  {annualEnabled
                    ? 'Assinatura Mensal ou Anual • Sem Fidelidade no Mensal'
                    : 'Assinatura Mensal • Sem Fidelidade'}
                </span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Escolha o nível do seu Acervo Rubsax
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {pixEnabled
                  ? 'Pague com Cartão ou Pix.'
                  : 'Pague com segurança via Mercado Pago.'}{' '}
                Todos os 3 níveis liberam o <strong>Rubsax Transposer PRO</strong> sem custo extra.
              </p>

              {annualEnabled && (
                <div className="pt-3 flex justify-center">
                  <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-studio-950 border border-zinc-700 text-xs font-extrabold">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-4 py-2 rounded-xl transition ${
                        effectiveCycle === 'monthly'
                          ? 'bg-sax-500 text-studio-950 shadow'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      Mensal
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={`px-4 py-2 rounded-xl transition inline-flex items-center gap-1.5 ${
                        effectiveCycle === 'annual'
                          ? 'bg-emerald-500 text-studio-950 shadow'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      <span>Anual (12 meses)</span>
                      {maxAnnualDiscountPct > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                            effectiveCycle === 'annual'
                              ? 'bg-studio-950/20 text-studio-950'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          -{maxAnnualDiscountPct}%
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan, index) => {
                const isRecommended = plan.slug === 'completo';
                const isMaster = plan.slug === 'master';
                const highlight = PLAN_HIGHLIGHTS[plan.slug];
                const annualCents = getAnnualPriceCents(plan.slug, settings.acervo_config);
                const annualMonthlyEquiv = getAnnualMonthlyEquivalentCents(annualCents);
                const annualDiscount = getAnnualDiscountPercent(
                  plan.price_cents,
                  annualCents
                );
                const delayClass =
                  index === 0
                    ? 'rubsax-delay-1'
                    : index === 1
                    ? 'rubsax-delay-2'
                    : 'rubsax-delay-3';

                return (
                  <article
                    key={plan.slug}
                    data-reveal
                    onMouseMove={handleSpotlightMove}
                    className={`rubsax-reveal rubsax-spotlight-card ${delayClass} rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 transition-all duration-300 hover:-translate-y-1.5 ${
                      isRecommended
                        ? 'rubsax-border-beam bg-gradient-to-b from-sax-500/15 to-studio-900 border-2 border-sax-500 shadow-2xl shadow-sax-500/15'
                        : isMaster
                        ? 'bg-gradient-to-b from-studio-900 to-emerald-950/25 border-2 border-emerald-500/45 shadow-xl hover:shadow-emerald-500/15'
                        : 'bg-studio-900 border border-zinc-800 shadow-xl hover:border-zinc-700'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isRecommended
                              ? 'rubsax-shimmer bg-sax-500 text-studio-950'
                              : isMaster
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                              : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                          }`}
                        >
                          {isRecommended && <Sparkles className="w-3 h-3" />}
                          <span>{highlight?.badge || 'Mensal'}</span>
                        </span>
                        <span className="text-[11px] font-semibold text-zinc-400">
                          {effectiveCycle === 'annual' && annualDiscount > 0
                            ? `${annualDiscount}% de economia`
                            : 'Sem fidelidade'}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-2xl font-extrabold text-white">{plan.name}</h3>
                        <p className="text-3xl sm:text-4xl font-black text-sax-400 mt-1.5">
                          {formatCentsToBRL(
                            effectiveCycle === 'annual'
                              ? annualMonthlyEquiv
                              : plan.price_cents
                          )}
                          <span className="text-xs font-semibold text-zinc-400"> / mês</span>
                        </p>
                        {effectiveCycle === 'annual' && (
                          <p className="text-[11px] text-emerald-300 font-semibold mt-1 leading-snug">
                            Cobrado anualmente em parcela única de{' '}
                            <strong>{formatCentsToBRL(annualCents)}</strong> (12 meses).
                          </p>
                        )}
                        <p className="text-xs text-zinc-400 mt-1.5">
                          {highlight?.subtitle || plan.description}
                        </p>
                      </div>

                      <ul className="space-y-2.5 text-xs sm:text-sm text-zinc-200 pt-4 border-t border-zinc-800/90">
                        {(highlight?.bullets || [plan.description]).map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-sax-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                        <li className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>
                            Acesso no Google Drive (<strong>PDF + MP3 + .mscz</strong>)
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>
                            <strong>
                              {effectiveCycle === 'annual'
                                ? 'Anual (12 meses)'
                                : 'Mensal (sem fidelidade)'}
                            </strong>{' '}
                            •{' '}
                            {pixEnabled
                              ? effectiveCycle === 'annual'
                                ? 'Cartão ou Pix anual'
                                : 'Cartão recorrente ou Pix 30 dias'
                              : 'Cartão'}
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-sax-400 shrink-0 mt-0.5" />
                          <span className="font-bold text-sax-200">
                            Rubsax Transposer PRO incluso
                          </span>
                        </li>
                      </ul>
                    </div>

                    <Link
                      href={
                        effectiveCycle === 'annual'
                          ? `/acervo?plan=${plan.slug}&cycle=annual`
                          : `/acervo?plan=${plan.slug}`
                      }
                      className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs sm:text-sm font-extrabold transition active:scale-[0.98] ${
                        isRecommended
                          ? 'rubsax-shimmer bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 shadow-lg shadow-sax-500/25'
                          : isMaster
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-studio-950 shadow-lg'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700'
                      }`}
                    >
                      <span>Escolher Plano {plan.name}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </article>
                );
              })}
            </div>

            {/* Faixa de redução de risco + único link limpo para o Catálogo Oficial */}
            <div data-reveal className="rubsax-reveal space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs text-zinc-300 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Pagamento seguro via Mercado Pago
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Garantia legal de 7 dias
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sax-400" />
                  Cancele em 1 clique em Minha Conta
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sax-400" />
                  Liberação automática no Drive
                </span>
              </div>

              <div className="rounded-2xl bg-studio-900/80 border border-zinc-800 p-4 flex flex-col items-center gap-3">
                <p className="text-xs text-zinc-300 font-semibold text-center inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-sax-400 shrink-0" />
                  <span>Quer conferir as músicas antes de assinar? Abra direto a coleção no Catálogo Oficial:</span>
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
                  <a
                    href={buildCatalogCollectionUrl(settings.support_links.catalog_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-950 hover:bg-zinc-800 border border-zinc-700 hover:border-sax-500/50 text-zinc-100 transition"
                  >
                    <span>Catálogo Completo</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                  <a
                    href={buildCatalogCollectionUrl(settings.support_links.catalog_url, 'harpa')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-950 hover:bg-zinc-800 border border-zinc-700 hover:border-sax-500/50 text-sax-300 transition"
                  >
                    <span>Harpa Cristã</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                  <a
                    href={buildCatalogCollectionUrl(settings.support_links.catalog_url, 'gospel')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-950 hover:bg-zinc-800 border border-zinc-700 hover:border-sax-500/50 text-sax-300 transition"
                  >
                    <span>Coleção Gospel</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                  <a
                    href={buildCatalogCollectionUrl(settings.support_links.catalog_url, 'geral')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-studio-950 hover:bg-zinc-800 border border-zinc-700 hover:border-sax-500/50 text-sax-300 transition"
                  >
                    <span>Repertório Geral</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCO 4 — COMPARATIVO HONESTO: ASSINATURA MENSAL VS PACOTES VITALÍCIOS */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div
            data-reveal
            className="rubsax-reveal rounded-3xl bg-studio-900/90 border border-zinc-800 p-6 sm:p-8 shadow-2xl space-y-6"
          >
            <div className="space-y-2 max-w-3xl">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-sax-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Transparência Total</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Prefere pagar uma única vez e ter acesso vitalício sem mensalidade?
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                A assinatura mensal é uma alternativa acessível para quem quer entrar com valor
                baixo, receber novas partituras e já usar o Transposer PRO. Mas se você prefere
                comprar uma única vez e ficar com o pacote para sempre, os pacotes vitalícios
                continuam disponíveis na nossa Loja Oficial:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-studio-950/90 border border-sax-500/35 p-5 space-y-2.5">
                <p className="text-xs font-black uppercase tracking-wider text-sax-400">
                  Assinatura Mensal (neste app)
                </p>
                <ul className="space-y-2 text-xs text-zinc-300">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-sax-400 shrink-0 mt-0.5" />
                    <span>
                      Baixo investimento mensal a partir de {formatCentsToBRL(lowestMonthlyCents)}
                      /mês, sem fidelidade.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-sax-400 shrink-0 mt-0.5" />
                    <span>Inclui acesso PRO ao Rubsax Transposer enquanto estiver ativa.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-sax-400 shrink-0 mt-0.5" />
                    <span>Ideal para testar diferentes repertórios e trocar a cada 30 dias.</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl bg-studio-950/90 border border-zinc-700 p-5 space-y-2.5">
                <p className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  Pacotes Vitalícios (rubsax.com.br)
                </p>
                <ul className="space-y-2 text-xs text-zinc-300">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Pagamento único sem mensalidade para os pacotes oficiais:</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Harpa Cristã</strong>, <strong>Coleção Gospel</strong>,{' '}
                      <strong>Repertório Geral</strong> e <strong>Biblioteca Master</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Consulte também cada música individual no Catálogo Oficial.</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={LIFETIME_PACKAGES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sax-500/20 hover:bg-sax-500/30 border border-sax-500/50 text-sax-300 text-xs sm:text-sm font-extrabold transition hover:-translate-y-0.5"
              >
                <ShoppingCart className="w-4 h-4 text-sax-400" />
                <span>Ver Pacotes Vitalícios na Loja Oficial</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={buildCatalogCollectionUrl(settings.support_links.catalog_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs sm:text-sm font-bold transition"
              >
                <BookOpen className="w-4 h-4 text-sax-400" />
                <span>Explorar Catálogo Oficial</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>

        {/* BLOCO 5 — DESTAQUE DA PORTA DE ENTRADA GRATUITA (RUBSAX TRANSPOSER) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
          <div
            data-reveal
            className="rubsax-reveal rounded-3xl bg-gradient-to-br from-studio-900 via-studio-900 to-sky-950/30 border border-sky-500/35 p-6 sm:p-8 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="space-y-3 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-black uppercase tracking-wider">
                <Music className="w-3.5 h-3.5" />
                <span>Porta de Entrada Gratuita</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Ainda não conhece nosso trabalho? Teste o Rubsax Transposer grátis agora!
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Abra o editor online <strong>Rubsax Transposer</strong> e experimente livremente{' '}
                <strong>sem cadastro</strong> com a partitura demo completa{' '}
                <em>&ldquo;Parabéns pra Você&rdquo;</em> (todas as ferramentas de edição, 10
                instrumentos e Tela Cheia). Ou crie sua conta gratuita para enviar seus próprios
                arquivos e transpor{' '}
                <strong>
                  1 música grátis a cada {freeCooldownDays}{' '}
                  {freeCooldownDays === 1 ? 'dia' : 'dias'}
                </strong>{' '}
                ({freeUnlockHours}h para editar e baixar o PDF).
              </p>
              {activeSubscription && !activeAcervoSubscription && (
                <p className="text-xs text-emerald-300 font-semibold">
                  Sua conta já possui assinatura ativa do Rubsax Transposer PRO!
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-2.5 shrink-0">
              <Link
                href="/editor"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-studio-950 text-sm font-extrabold shadow-lg transition hover:-translate-y-0.5 active:scale-[0.98]"
              >
                <Sliders className="w-4 h-4" />
                <span>Abrir Transposer Grátis</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/planos"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold transition"
              >
                <span>Ver planos só do Transposer</span>
              </Link>
            </div>
          </div>
        </section>

        {/* BLOCO 6 — FAQ CURTO DA ASSINATURA */}
        <section
          data-reveal
          className="rubsax-reveal max-w-4xl mx-auto px-4 sm:px-6 pb-16 space-y-5"
        >
          <div className="text-center space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Perguntas Frequentes sobre a Assinatura
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400">
              Tudo direto ao ponto antes de assinar o Acervo Rubsax.
            </p>
          </div>
          <HelpAccordion items={faqItems} />
        </section>
      </main>

      <EcosystemFooter supportLinks={settings.support_links} />

      {/* Barra fixa discreta no mobile ao rolar */}
      {showMobileStickyCta && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-studio-950/92 backdrop-blur-md border-t border-sax-500/40 shadow-[0_-10px_30px_rgba(0,0,0,0.65)] animate-fadeIn">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-sax-300 truncate">
                Acervo + Transposer PRO
              </p>
              <p className="text-xs font-extrabold text-white truncate">
                A partir de {formatCentsToBRL(lowestMonthlyCents)}/mês
              </p>
            </div>
            <button
              type="button"
              onClick={scrollToPlans}
              className="rubsax-shimmer inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sax-500 to-sax-600 text-studio-950 text-xs font-extrabold shadow-lg shrink-0 active:scale-[0.97]"
            >
              <span>Ver Planos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        googleNextPath="/"
        onAuthenticated={(u) => {
          setAuthUserImmediate(u);
          void refreshAuth();
        }}
      />
    </div>
  );
}
