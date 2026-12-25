import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider, type InitialAuthPayload } from '@/components/AuthProvider';
import { resolveUserAccessSnapshot } from '@/lib/access';
import { DEFAULT_APP_SETTINGS } from '@/lib/settings';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SITE_URL = 'https://app.rubsax.com.br';
const SITE_TITLE =
  'Rubsax — Acervo de Partituras por Assinatura & Rubsax Transposer';
const SITE_DESCRIPTION =
  'Assine o Acervo Rubsax no Google Drive (partituras em PDF, playback MP3 e editável .mscz para Sax, Trompete, Clarinete, Flauta, Trombone, Violino e Piano) com o Rubsax Transposer PRO incluso, ou transponha partituras online gratuitamente.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  keywords: [
    'acervo rubsax',
    'assinatura de partituras',
    'partituras gospel pdf mp3 mscz',
    'transpositor de partituras',
    'transpor partitura online',
    'mudar tom de partitura',
    'rubsax transposer',
    'rubsax partituras',
    'transpor musescore',
    'partitura sax alto',
    'partitura trompete',
    'harpa cristã partituras',
  ],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: 'Rubsax Partituras & Rubsax Transposer',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: '/icon.png?v=2',
        width: 512,
        height: 512,
        alt: 'Rubsax — Acervo de Partituras & Rubsax Transposer',
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
  },
  verification: {
    google: 'igX2wWEErtY5EWJa6IBHMsk6nSGWUvJon8qiZWmT2uM',
  },
  icons: {
    icon: [
      { url: '/icon.png?v=2', type: 'image/png' },
      { url: '/favicon.ico?v=2', type: 'image/x-icon' },
    ],
    shortcut: '/icon.png?v=2',
    apple: '/icon.png?v=2',
  },
};

const webAppStructuredData = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Rubsax — Acervo de Partituras & Rubsax Transposer',
  alternateName: 'RUBSAX TRANSPOSER',
  url: SITE_URL,
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'All',
  inLanguage: 'pt-BR',
  description:
    'Ecossistema Rubsax com assinatura mensal do Acervo de Partituras no Google Drive (PDF, MP3 e .mscz) e ferramenta online Rubsax Transposer para transposição e edição de partituras.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialAuth: InitialAuthPayload = {
    user: null,
    isDev: false,
    accessLevel: 'preview',
    activeSubscription: null,
    activeAcervoSubscription: null,
    activeSingleUnlocks: [],
    freePassStatus: null,
    settings: DEFAULT_APP_SETTINGS,
  };

  try {
    const user = await getServerSessionUser();
    const isDev = user ? isAdminEmail(user.email) : false;
    const snapshot = await resolveUserAccessSnapshot(user, null);

    initialAuth = {
      user,
      isDev,
      accessLevel: snapshot.access.level,
      activeSubscription: snapshot.activeSubscription,
      activeAcervoSubscription: snapshot.activeAcervoSubscription,
      activeSingleUnlocks: snapshot.activeSingleUnlocks,
      freePassStatus: snapshot.freePassStatus,
      settings: {
        ...DEFAULT_APP_SETTINGS,
        pricing: snapshot.settings.pricing,
        paywall: snapshot.settings.paywall,
        announcement: snapshot.settings.announcement,
        operations: {
          ...DEFAULT_APP_SETTINGS.operations,
          maintenance_mode: snapshot.settings.operations.maintenance_mode,
          maintenance_message: snapshot.settings.operations.maintenance_message,
          monthly_pdf_fair_use_limit: snapshot.settings.operations.monthly_pdf_fair_use_limit,
        },
        support_links: snapshot.settings.support_links,
        tutorial: snapshot.settings.tutorial,
        free_pass: {
          ...DEFAULT_APP_SETTINGS.free_pass,
          enabled: snapshot.settings.free_pass.enabled,
          cooldown_days: snapshot.settings.free_pass.cooldown_days,
          unlock_hours: snapshot.settings.free_pass.unlock_hours,
          pdf_watermark_enabled: snapshot.settings.free_pass.pdf_watermark_enabled,
        },
        acervo_config: snapshot.settings.acervo_config,
      },
    };
  } catch {
    // Fallback seguro mantendo default não autenticado
  }

  return (
    <html lang="pt-BR" className="dark">
      <body className="antialiased min-h-screen bg-studio-950 text-zinc-100">
        <AuthProvider initialAuth={initialAuth}>{children}</AuthProvider>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(webAppStructuredData),
          }}
        />
      </body>
    </html>
  );
}
