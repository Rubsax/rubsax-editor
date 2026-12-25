'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from './AuthProvider';
import AuthModal from './AuthModal';
import EcosystemFooter from './EcosystemFooter';
import HelpAccordion, { type HelpFaqItem } from './HelpAccordion';
import {
  type AcervoPlanoRow,
  DEFAULT_ACERVO_PLANS_FALLBACK,
  formatCentsToBRL,
} from '@/lib/acervo';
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
  Crown,
  ExternalLink,
  FileAudio,
  FileText,
  FolderOpen,
  HelpCircle,
  LogIn,
  Megaphone,
  Menu,
  Music,
  PlayCircle,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Sparkles,
  User,
  X,
} from 'lucide-react';

interface HomeShowcaseClientProps {
  initialSettings: AppSettings;
  initialPlans: AcervoPlanoRow[];
  initialAuthError?: string | null;
}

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
      '1 Afinação à sua escolha (Dó, Sib, Mib ou Clave de Fá)',
    ],
  },
  completo: {
    badge: 'Mais Escolhido',
    subtitle: 'Perfeito para quem toca mais de um instrumento ou lidera equipe.',
    bullets: [
      '1 Pacote completo (Harpa Cristã, Coleção Gospel ou Repertório Geral)',
      'Todas as 4 afinações inclusas (Dó, Sib, Mib e Clave de Fá)',
    ],
  },
  master: {
    badge: 'Acervo Completo',
    subtitle: 'Acesso total a todas as pastas do ecossistema Rubsax.',
    bullets: [
      'Todos os 3 Pacotes (Harpa Cristã + Coleção Gospel + Repertório Geral)',
      'Todas as 4 afinações (Dó, Sib, Mib e Clave de Fá) em um único link',
    ],
  },
};

export default function HomeShowcaseClient({
  initialSettings,
  initialPlans,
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

  const settings = initialSettings || ctxSettings;
  const plans =
    Array.isArray(initialPlans) && initialPlans.length > 0
      ? initialPlans
      : DEFAULT_ACERVO_PLANS_FALLBACK;

  const showcaseVideoId = useMemo(
    () => extractYouTubeVideoId(settings.acervo_config.showcase_youtube_url || ''),
    [settings.acervo_config.showcase_youtube_url]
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
        'Ao assinar qualquer plano do Acervo Rubsax, você informa o seu e-mail Google (gmail.com ou conta Google válida). Assim que o pagamento é confirmado, nosso sistema libera automaticamente a pasta correspondente em modo somente leitura (reader) no Google Drive.',
        'Você encontra os links organizados dentro da sua Área de Assinantes (/acervo) e também recebe tudo por e-mail. Dentro das pastas estão os PDFs prontos para tocar, playbacks MP3 e arquivos editáveis .mscz.',
      ],
    },
    {
      id: 'plan-differences',
      category: 'Planos',
      question: 'Qual é a diferença entre Essencial, Completo e Master?',
      answer: [
        'No Essencial, você escolhe 1 pacote (Harpa Cristã, Coleção Gospel ou Repertório Geral) e 1 afinação específica (Dó, Sib, Mib ou Clave de Fá).',
        'No Completo, você escolhe 1 pacote e recebe todas as 4 afinações juntas — ideal para quem toca mais de um instrumento ou ensina alunos. Já no Master, os 3 pacotes e todas as 4 afinações ficam liberados em um único link completo no Drive.',
      ],
    },
    {
      id: 'switch-cooldown',
      category: 'Trocas',
      question: 'Posso trocar de pacote, afinação ou e-mail Google depois?',
      answer: [
        `Sim! Diretamente pela página /acervo você pode atualizar o e-mail Google vinculado (intervalo de ${emailCooldownDays} dias entre trocas) e, nos planos Essencial e Completo, trocar o pacote ou a afinação (intervalo de ${selectionCooldownDays} dias entre trocas).`,
        'Quando quiser subir ou mudar de nível (por exemplo, de Essencial para Completo ou Master), basta usar o botão de Trocar de Plano no seu painel.',
      ],
    },
    {
      id: 'cancel-no-annual',
      category: 'Cancelamento',
      question: 'Existe fidelidade, plano anual ou teste grátis no Acervo?',
      answer: [
        'Não há plano anual nem fidelidade no Acervo: todos os planos são exclusivamente mensais e podem ser cancelados em 1 clique dentro de /acervo. Ao cancelar a renovação, seu acesso ao Drive e ao Transposer PRO continua normalmente até o último dia do ciclo já pago.',
        'O Acervo não possui período de teste grátis (trial). Para conhecer nossa tecnologia antes de assinar, use o Rubsax Transposer gratuitamente em /editor com a partitura demo completa "Parabéns pra Você" ou 1 música grátis a cada 7 dias.',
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
        'Sim! Enquanto sua assinatura do Acervo Rubsax estiver ativa (ou dentro do período pago / tolerância), sua conta recebe automaticamente acesso PRO completo ao Rubsax Transposer em /editor: todas as 5 gavetas de edição, cifras transpostas, extração de todas as pautas, Modo Tela Cheia e PDF limpo sem rodapé gratuito.',
      ],
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-studio-950 text-zinc-100">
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
          {/* Logo → / */}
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

          {/* Navegação Desktop */}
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
              href={settings.support_links.catalog_url}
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

          {/* Ações direita (Mobile + Conta/Login) */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Atalhos diretos Mobile sem poluir */}
            <Link
              href="/acervo"
              className="md:hidden inline-flex items-center px-2.5 py-1.5 rounded-xl bg-zinc-800/90 border border-zinc-700 text-[11px] font-bold text-zinc-100"
            >
              Acervo
            </Link>
            <Link
              href="/editor"
              className="md:hidden inline-flex items-center px-2.5 py-1.5 rounded-xl bg-sax-500/20 border border-sax-500/40 text-[11px] font-extrabold text-sax-300"
            >
              Transposer
            </Link>

            {!user ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-white hover:bg-zinc-100 text-slate-900 text-xs font-extrabold shadow-sm active:scale-[0.97] transition"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-100"
                >
                  {user.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatar_url}
                      alt={user.full_name || user.email}
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="w-3.5 h-3.5 text-sax-400" />
                  )}
                  <span className="max-w-[100px] truncate hidden sm:inline">
                    {user.full_name?.split(' ')[0] || user.email.split('@')[0]}
                  </span>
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

        {/* Menu mobile expandido */}
        {mobileMenuOpen && (
          <div className="md:hidden mt-3 pt-3 border-t border-zinc-800 grid grid-cols-2 gap-2 text-xs font-bold">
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
              href={settings.support_links.catalog_url}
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
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sax-500/15 text-sax-300 border border-sax-500/40"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-sax-400" />
              <span>Loja Oficial</span>
              <ExternalLink className="w-3 h-3 opacity-60 ml-auto" />
            </a>
          </div>
        )}
      </header>

      <main className="flex-1 w-full">
        {/* BLOCO 1 — HERO */}
        <section className="relative overflow-hidden border-b border-zinc-800/80">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.14),_transparent_60%)] pointer-events-none" />
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-6">
            {/* Atalho rápido para quem já é assinante ativo do Acervo */}
            {user && activeAcervoSubscription && (
              <div className="flex justify-center sm:justify-start">
                <Link
                  href="/acervo"
                  className="inline-flex flex-wrap items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-950/60 hover:bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 text-xs sm:text-sm font-extrabold shadow-lg transition"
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

            <div className="max-w-3xl space-y-5 text-center sm:text-left mx-auto sm:mx-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/40 text-sax-300 text-[10px] sm:text-[11px] font-black uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ecossistema Rubsax • Partituras &amp; Transpositor Online</span>
              </span>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-[1.12]">
                Todo o <span className="text-sax-400">Acervo Rubsax</span> de partituras +{' '}
                <span className="text-sax-300">Rubsax Transposer PRO</span> em um só lugar
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-zinc-300 leading-relaxed max-w-2xl mx-auto sm:mx-0">
                Assine mensalmente (sem fidelidade) e tenha acesso imediato no Google Drive a
                partituras em <strong>PDF</strong>, <strong>playback MP3</strong> e{' '}
                <strong>editável .mscz</strong> para Dó, Sib, Mib e Clave de Fá — já com o
                transpositor online <strong>Rubsax Transposer PRO incluso</strong>.
              </p>

              {/* CTAs principais lado a lado */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={scrollToPlans}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 text-sm font-extrabold shadow-xl shadow-sax-500/25 active:scale-[0.98] transition"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Ver Planos do Acervo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <Link
                  href="/editor"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-studio-900 hover:bg-zinc-800 border border-sax-500/45 text-zinc-100 hover:text-white text-sm font-extrabold shadow-lg active:scale-[0.98] transition"
                >
                  <Sliders className="w-4 h-4 text-sax-400" />
                  <span>Abrir Rubsax Transposer (Teste Grátis)</span>
                </Link>
              </div>

              {/* Selos rápidos de confiança */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-2 pt-3 text-xs font-semibold text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Mensal sem fidelidade
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  PDF + Playback MP3 + .mscz
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Dó, Sib, Mib e Clave de Fá
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-sax-400" />
                  Transposer PRO incluso
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* BLOCO 2 — VÍDEO DE APRESENTAÇÃO DINÂMICO (ou destaques limpos se vazio) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-14">
          {showcaseVideoId ? (
            <div className="rounded-3xl bg-studio-900/90 border border-zinc-800 p-5 sm:p-7 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PlayCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <h2 className="text-base sm:text-xl font-extrabold text-white">
                    Conheça o Ecossistema Rubsax por dentro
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
              <div className="aspect-video w-full rounded-2xl overflow-hidden border border-zinc-800 bg-black">
                <iframe
                  src={getYouTubeEmbedUrl(showcaseVideoId)}
                  title="Apresentação do Ecossistema Rubsax"
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              <article className="rounded-3xl bg-studio-900/90 border border-zinc-800 p-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-sax-500/15 border border-sax-500/40 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-sax-400" />
                </div>
                <h2 className="text-base font-extrabold text-white">
                  1. PDF pronto para tocar
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  Pastas organizadas por pacote e afinação (Dó, Sib, Mib e Clave de Fá) para você
                  abrir no tablet, celular ou imprimir na hora do ensaio.
                </p>
              </article>

              <article className="rounded-3xl bg-studio-900/90 border border-zinc-800 p-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
                  <FileAudio className="w-5 h-5 text-emerald-400" />
                </div>
                <h2 className="text-base font-extrabold text-white">
                  2. Playback MP3 incluso
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  Estude e apresente acompanhado de playbacks MP3 de qualidade direto na mesma
                  pasta das suas partituras no Google Drive.
                </p>
              </article>

              <article className="rounded-3xl bg-studio-900/90 border border-zinc-800 p-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center">
                  <Sliders className="w-5 h-5 text-sky-400" />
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
          )}
        </section>

        {/* BLOCO 3 — OS 3 PLANOS MENSAIS DO ACERVO (DINÂMICOS DO SUPABASE) */}
        <section
          id="planos-acervo"
          className="scroll-mt-24 border-y border-zinc-800/80 bg-studio-900/35"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/40 text-sax-300 text-[10px] font-black uppercase tracking-wider">
                <Crown className="w-3.5 h-3.5" />
                <span>Assinatura Mensal • Sem Fidelidade</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Escolha o nível do seu Acervo Rubsax
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Sem plano anual e sem fidelidade.{' '}
                {pixEnabled
                  ? 'Pague com Cartão recorrente ou Pix 30 dias.'
                  : 'Pague com segurança via Mercado Pago.'}{' '}
                Todos os 3 níveis liberam o <strong>Rubsax Transposer PRO</strong> sem custo extra.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan) => {
                const isRecommended = plan.slug === 'completo';
                const isMaster = plan.slug === 'master';
                const highlight = PLAN_HIGHLIGHTS[plan.slug];

                return (
                  <article
                    key={plan.slug}
                    className={`rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 transition-all ${
                      isRecommended
                        ? 'bg-gradient-to-b from-sax-500/15 to-studio-900 border-2 border-sax-500 shadow-2xl shadow-sax-500/15'
                        : isMaster
                        ? 'bg-gradient-to-b from-studio-900 to-emerald-950/20 border-2 border-emerald-500/45 shadow-xl'
                        : 'bg-studio-900 border border-zinc-800 shadow-xl'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isRecommended
                              ? 'bg-sax-500 text-studio-950'
                              : isMaster
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/45'
                              : 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                          }`}
                        >
                          {isRecommended && <Sparkles className="w-3 h-3" />}
                          <span>{highlight?.badge || 'Mensal'}</span>
                        </span>
                        <span className="text-[11px] font-semibold text-zinc-400">
                          Sem fidelidade
                        </span>
                      </div>

                      <div>
                        <h3 className="text-2xl font-extrabold text-white">{plan.name}</h3>
                        <p className="text-3xl sm:text-4xl font-black text-sax-400 mt-1.5">
                          {formatCentsToBRL(plan.price_cents)}
                          <span className="text-xs font-semibold text-zinc-400"> / mês</span>
                        </p>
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
                            <strong>Mensal (sem fidelidade)</strong> •{' '}
                            {pixEnabled ? 'Cartão recorrente ou Pix 30 dias' : 'Cartão recorrente'}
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
                      href={`/acervo?plan=${plan.slug}`}
                      className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs sm:text-sm font-extrabold transition active:scale-[0.98] ${
                        isRecommended
                          ? 'bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 shadow-lg shadow-sax-500/25'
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
          </div>
        </section>

        {/* BLOCO 4 — COMPARATIVO HONESTO: ASSINATURA MENSAL VS PACOTES VITALÍCIOS */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="rounded-3xl bg-studio-900/90 border border-zinc-800 p-6 sm:p-8 shadow-2xl space-y-6">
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
                    <span>Baixo investimento mensal a partir de R$ 19,90/mês, sem fidelidade.</span>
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
                href={settings.support_links.store_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sax-500/20 hover:bg-sax-500/30 border border-sax-500/50 text-sax-300 text-xs sm:text-sm font-extrabold transition"
              >
                <ShoppingCart className="w-4 h-4 text-sax-400" />
                <span>Ver Pacotes Vitalícios na Loja Oficial</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={settings.support_links.catalog_url}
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
          <div className="rounded-3xl bg-gradient-to-br from-studio-900 via-studio-900 to-sky-950/30 border border-sky-500/35 p-6 sm:p-8 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-black uppercase tracking-wider">
                <Music className="w-3.5 h-3.5" />
                <span>Porta de Entrada Gratuita</span>
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Ainda não conhece nosso trabalho? Teste o Rubsax Transposer grátis agora!
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                Abra o editor online em <code className="text-sax-300">/editor</code> e
                experimente livremente <strong>sem cadastro</strong> com a partitura demo completa{' '}
                <em>&ldquo;Parabéns pra Você&rdquo;</em> (todas as 5 gavetas, 10 instrumentos e
                Tela Cheia). Ou crie sua conta gratuita para enviar seus próprios arquivos e
                transpor{' '}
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
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-studio-950 text-sm font-extrabold shadow-lg transition active:scale-[0.98]"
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
        <section className="max-w-4xl mx-auto px-4 sm:px-6 pb-16 space-y-5">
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
