import React from 'react';
import Link from 'next/link';
import AcervoClient from '@/components/AcervoClient';
import EcosystemFooter from '@/components/EcosystemFooter';
import SmartBackButton from '@/components/SmartBackButton';
import {
  type AcervoPlanoRow,
  DEFAULT_ACERVO_PLANS_FALLBACK,
} from '@/lib/acervo';
import { getAppSettings } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';
import { BookOpen, FolderOpen, HelpCircle, ShoppingCart, Sliders } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Acervo Rubsax | Área de Assinantes e Planos Mensais',
  description:
    'Assine o Acervo Rubsax (Essencial, Completo ou Master) com partituras em PDF, playback MP3, editável .mscz e Rubsax Transposer PRO incluso.',
  alternates: {
    canonical: 'https://app.rubsax.com.br/acervo',
  },
};

async function fetchActivePlans(): Promise<AcervoPlanoRow[]> {
  if (!isSupabaseConfigured()) return DEFAULT_ACERVO_PLANS_FALLBACK;
  try {
    const res = await supabaseAdminFetch(
      '/rest/v1/acervo_planos?select=*&active=eq.true&order=sort_order.asc',
      { method: 'GET' }
    );
    if (!res.ok) return DEFAULT_ACERVO_PLANS_FALLBACK;
    const rows = (await res.json()) as AcervoPlanoRow[];
    return Array.isArray(rows) && rows.length > 0
      ? rows
      : DEFAULT_ACERVO_PLANS_FALLBACK;
  } catch {
    return DEFAULT_ACERVO_PLANS_FALLBACK;
  }
}

export default async function AcervoPage() {
  const [settings, plans] = await Promise.all([
    getAppSettings(),
    fetchActivePlans(),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-studio-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-studio-900/95 backdrop-blur-md px-4 sm:px-6 py-4 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SmartBackButton
              currentPath="/acervo"
              label="Voltar"
              fallbackHref="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold border border-zinc-700"
            />
            <Link
              href="/"
              title="Ir para a Página Inicial Rubsax"
              className="flex items-center gap-2.5 hover:opacity-90 transition"
            >
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-sax-400 to-sax-600 p-0.5 flex items-center justify-center overflow-hidden shadow">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/icon.png"
                  alt="Rubsax Logo"
                  className="w-full h-full object-contain rounded"
                />
              </span>
              <div>
                <h1 className="text-sm sm:text-base font-extrabold text-white leading-tight">
                  ACERVO <span className="text-sax-400">RUBSAX</span>
                </h1>
                <p className="text-[11px] text-zinc-400">
                  Área de Assinantes • Planos Mensais sem fidelidade
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <Link
              href="/"
              className="hidden md:inline-flex items-center px-3 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-bold border border-zinc-700 transition"
            >
              Início
            </Link>
            <Link
              href="/ajuda"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-bold border border-zinc-700 transition"
            >
              <HelpCircle className="w-3.5 h-3.5 text-sax-400" />
              <span>Ajuda</span>
            </Link>
            <a
              href={settings.support_links.catalog_url}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200 text-xs font-bold border border-zinc-700 transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-sax-400" />
              <span>Catálogo</span>
            </a>
            <a
              href={settings.support_links.store_url}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sax-500/15 hover:bg-sax-500/25 text-sax-300 text-xs font-bold border border-sax-500/40 transition"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-sax-400" />
              <span>Loja Oficial</span>
            </a>
            <Link
              href="/editor"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D97706] hover:bg-sax-400 text-studio-950 text-xs font-extrabold shadow-sm"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Abrir Transposer</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <section className="rounded-3xl bg-gradient-to-br from-studio-900 via-studio-900 to-sax-500/10 border border-zinc-800 p-6 sm:p-8 shadow-2xl space-y-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300 text-[10px] font-bold uppercase tracking-wider">
            <FolderOpen className="w-3 h-3" />
            <span>Assinatura Mensal • Transposer PRO Incluso</span>
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Partituras organizadas por pacote e afinação + Rubsax Transposer PRO
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-3xl">
            Escolha entre os planos <strong>Essencial</strong>, <strong>Completo</strong> ou{' '}
            <strong>Master</strong> (sem fidelidade). Todas as assinaturas incluem acesso completo
            ao <strong>Rubsax Transposer PRO</strong> sem custo extra.
          </p>
        </section>

        <AcervoClient
          initialPlans={plans}
          initialConfig={settings.acervo_config}
        />
      </main>

      <EcosystemFooter supportLinks={settings.support_links} />
    </div>
  );
}
