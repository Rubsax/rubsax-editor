import { redirect } from 'next/navigation';
import HomeShowcaseClient from '@/components/HomeShowcaseClient';
import {
  type AcervoPlanoRow,
  DEFAULT_ACERVO_PLANS_FALLBACK,
} from '@/lib/acervo';
import { fetchApprovedPublicTestimonials } from '@/lib/feedbacks';
import { getAppSettings } from '@/lib/settings';
import { isSupabaseConfigured, supabaseAdminFetch } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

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

export default async function HomePage({
  searchParams,
}: {
  searchParams?: { view?: string; auth_error?: string };
}) {
  // Preserva favoritos/links legados que apontavam para /?view=editor
  if (searchParams?.view === 'editor') {
    redirect('/editor');
  }

  const [settings, plans, testimonials] = await Promise.all([
    getAppSettings(),
    fetchActivePlans(),
    fetchApprovedPublicTestimonials(12),
  ]);

  const initialAuthError =
    typeof searchParams?.auth_error === 'string' && searchParams.auth_error.trim()
      ? searchParams.auth_error.trim()
      : null;

  return (
    <HomeShowcaseClient
      initialSettings={settings}
      initialPlans={plans}
      initialTestimonials={testimonials}
      initialAuthError={initialAuthError}
    />
  );
}
