import { isSupabaseConfigured, supabaseAdminFetch } from './supabase/admin';

export interface PlatformFeedbackRow {
  id: string;
  user_id: string;
  user_email: string | null;
  author_name: string;
  instrument: string | null;
  rating: number;
  comment: string;
  allow_public: boolean;
  display_anonymous: boolean;
  is_approved_for_home: boolean;
  is_verified_subscriber: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicTestimonialItem {
  id: string;
  display_name: string;
  instrument: string | null;
  rating: number;
  comment: string;
  is_verified_subscriber: boolean;
  updated_at: string;
}

export interface PublicTestimonialsPayload {
  items: PublicTestimonialItem[];
  averageRating: number;
  totalCount: number;
}

export const FEEDBACK_RATING_LABELS: Record<number, string> = {
  1: 'Ruim',
  2: 'Regular',
  3: 'Bom',
  4: 'Muito bom',
  5: 'Excelente',
};

export function formatTestimonialAuthor(
  authorName: string,
  displayAnonymous: boolean,
  isVerifiedSubscriber: boolean
): string {
  if (displayAnonymous) {
    return isVerifiedSubscriber ? 'Assinante Rubsax' : 'Músico Verificado';
  }
  const clean = (authorName || '').trim().replace(/\s+/g, ' ');
  if (!clean) {
    return isVerifiedSubscriber ? 'Assinante Rubsax' : 'Músico Verificado';
  }
  const parts = clean.split(' ');
  if (parts.length === 1) {
    return parts[0];
  }
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() || '';
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

export function isFeedbackTableMissingError(status: number, bodyText: string): boolean {
  if (status === 404) return true;
  const lower = (bodyText || '').toLowerCase();
  return (
    lower.includes('platform_feedbacks') &&
    (lower.includes('does not exist') ||
      lower.includes('not found') ||
      lower.includes('schema cache') ||
      lower.includes('pgrst205'))
  );
}

export async function fetchApprovedPublicTestimonials(
  limit = 12
): Promise<PublicTestimonialsPayload> {
  if (!isSupabaseConfigured()) {
    return { items: [], averageRating: 0, totalCount: 0 };
  }

  try {
    const safeLimit = Math.max(1, Math.min(30, Math.round(limit)));
    const res = await supabaseAdminFetch(
      `/rest/v1/platform_feedbacks?select=id,author_name,instrument,rating,comment,display_anonymous,is_verified_subscriber,updated_at&is_approved_for_home=eq.true&allow_public=eq.true&rating=gte.3&order=updated_at.desc&limit=${safeLimit}`,
      { method: 'GET' }
    );
    if (!res.ok) {
      return { items: [], averageRating: 0, totalCount: 0 };
    }
    const rows = (await res.json()) as Array<{
      id: string;
      author_name: string;
      instrument: string | null;
      rating: number;
      comment: string;
      display_anonymous: boolean;
      is_verified_subscriber: boolean;
      updated_at: string;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) {
      return { items: [], averageRating: 0, totalCount: 0 };
    }

    const items: PublicTestimonialItem[] = rows.map((row) => ({
      id: row.id,
      display_name: formatTestimonialAuthor(
        row.author_name,
        Boolean(row.display_anonymous),
        Boolean(row.is_verified_subscriber)
      ),
      instrument: row.instrument?.trim() || null,
      rating: Math.max(3, Math.min(5, Number(row.rating) || 5)),
      comment: row.comment,
      is_verified_subscriber: Boolean(row.is_verified_subscriber),
      updated_at: row.updated_at,
    }));

    const totalCount = items.length;
    const sumRating = items.reduce((acc, item) => acc + item.rating, 0);
    const averageRating = Number((sumRating / totalCount).toFixed(1));

    return { items, averageRating, totalCount };
  } catch {
    return { items: [], averageRating: 0, totalCount: 0 };
  }
}
