import type { Metadata } from 'next';
import RubsaxWorkspace from '@/components/RubsaxWorkspace';

export const dynamic = 'force-dynamic';

const EDITOR_URL = 'https://app.rubsax.com.br/editor';
const EDITOR_TITLE =
  'Rubsax Transposer | Transpositor de Partituras Online (MuseScore e PDF)';
const EDITOR_DESCRIPTION =
  'Transpositor de partituras online profissional da Rubsax Partituras. Mude o tom de partituras (.mscz, .mscx, .xml, .mxl) para Sax Alto, Sax Tenor, Trompete, Clarinete, Flauta, Violino e Piano e baixe em PDF com fidelidade total.';

export const metadata: Metadata = {
  title: EDITOR_TITLE,
  description: EDITOR_DESCRIPTION,
  keywords: [
    'transpositor de partituras',
    'transpor partitura online',
    'mudar tom de partitura',
    'rubsax transposer',
    'rubsax partituras',
    'transpor musescore',
    'partitura sax alto',
    'partitura trompete',
    'extrator de partes musescore',
  ],
  alternates: {
    canonical: EDITOR_URL,
  },
  openGraph: {
    title: EDITOR_TITLE,
    description: EDITOR_DESCRIPTION,
    url: EDITOR_URL,
    siteName: 'Rubsax Partituras & Rubsax Transposer',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: '/icon.png?v=2',
        width: 512,
        height: 512,
        alt: 'Rubsax Transposer',
      },
    ],
  },
};

export default function EditorPage() {
  return <RubsaxWorkspace />;
}
