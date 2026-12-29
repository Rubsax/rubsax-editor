'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FEEDBACK_RATING_LABELS,
  type PlatformFeedbackRow,
  formatTestimonialAuthor,
} from '@/lib/feedbacks';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';

type FilterMode = 'all' | 'published' | 'eligible' | 'private';

const MIGRATION_SQL_SNIPPET = `CREATE TABLE IF NOT EXISTS public.platform_feedbacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  user_email text,
  author_name text NOT NULL,
  instrument text,
  rating smallint NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text NOT NULL,
  allow_public boolean NOT NULL DEFAULT false,
  display_anonymous boolean NOT NULL DEFAULT false,
  is_approved_for_home boolean NOT NULL DEFAULT false,
  is_verified_subscriber boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_feedbacks_public
  ON public.platform_feedbacks (is_approved_for_home, allow_public, rating, updated_at DESC);
ALTER TABLE public.platform_feedbacks ENABLE ROW LEVEL SECURITY;`;

export default function AdminFeedbacksTab() {
  const [feedbacks, setFeedbacks] = useState<PlatformFeedbackRow[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/feedbacks', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        feedbacks: PlatformFeedbackRow[];
        tableMissing?: boolean;
      };
      setTableMissing(Boolean(data.tableMissing));
      setFeedbacks(Array.isArray(data.feedbacks) ? data.feedbacks : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeedbacks();
  }, [loadFeedbacks]);

  const stats = useMemo(() => {
    const total = feedbacks.length;
    const avg =
      total > 0
        ? (
            feedbacks.reduce((sum, f) => sum + Number(f.rating || 0), 0) / total
          ).toFixed(1)
        : '—';
    const published = feedbacks.filter(
      (f) => f.is_approved_for_home && f.allow_public && f.rating >= 3
    ).length;
    const privateLow = feedbacks.filter((f) => f.rating < 3 || !f.allow_public).length;
    const eligiblePending = feedbacks.filter(
      (f) => f.rating >= 3 && f.allow_public && !f.is_approved_for_home
    ).length;
    return { total, avg, published, privateLow, eligiblePending };
  }, [feedbacks]);

  const filtered = useMemo(() => {
    return feedbacks.filter((f) => {
      if (filter === 'published') {
        return f.is_approved_for_home && f.allow_public && f.rating >= 3;
      }
      if (filter === 'eligible') {
        return f.rating >= 3 && f.allow_public;
      }
      if (filter === 'private') {
        return f.rating < 3 || !f.allow_public;
      }
      return true;
    });
  }, [feedbacks, filter]);

  const handleToggleHome = async (row: PlatformFeedbackRow) => {
    setBusyId(row.id);
    setMsg(null);
    const nextApprove = !row.is_approved_for_home;
    try {
      const res = await fetch('/api/admin/feedbacks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: row.id,
          is_approved_for_home: nextApprove,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg({ type: 'err', text: data.error || 'Erro ao atualizar exibição.' });
        return;
      }
      setFeedbacks((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? { ...item, is_approved_for_home: nextApprove }
            : item
        )
      );
      setMsg({
        type: 'ok',
        text: nextApprove
          ? 'Avaliação aprovada e publicada na página inicial!'
          : 'Avaliação removida da página inicial.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Excluir permanentemente esta avaliação?')) return;
    setBusyId(id);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/feedbacks?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMsg({ type: 'err', text: data.error || 'Erro ao excluir avaliação.' });
        return;
      }
      setFeedbacks((prev) => prev.filter((item) => item.id !== id));
      setMsg({ type: 'ok', text: 'Avaliação excluída.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {tableMissing && (
        <div className="p-4 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-amber-100 text-xs space-y-2">
          <p className="font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              A tabela <code>public.platform_feedbacks</code> ainda não foi criada no Supabase.
              Execute este SQL no SQL Editor do Supabase:
            </span>
          </p>
          <pre className="p-3 rounded-xl bg-black/50 font-mono text-[11px] text-amber-100 overflow-x-auto whitespace-pre-wrap">
            {MIGRATION_SQL_SNIPPET}
          </pre>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-studio-900 border border-zinc-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-zinc-400">Total</span>
          <p className="text-2xl font-black text-white">{stats.total}</p>
        </div>
        <div className="p-4 rounded-2xl bg-studio-900 border border-zinc-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-zinc-400">Nota Média</span>
          <p className="text-2xl font-black text-sax-400 flex items-center gap-1.5">
            <Star className="w-5 h-5 fill-sax-400" />
            <span>{stats.avg}</span>
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-studio-900 border border-zinc-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-zinc-400">Na Página Inicial</span>
          <p className="text-2xl font-black text-emerald-400">{stats.published}</p>
          {stats.eligiblePending > 0 && (
            <p className="text-[11px] text-amber-300 font-semibold">
              {stats.eligiblePending} aguardando aprovação
            </p>
          )}
        </div>
        <div className="p-4 rounded-2xl bg-studio-900 border border-zinc-800 space-y-1">
          <span className="text-[11px] font-bold uppercase text-zinc-400">Privadas</span>
          <p className="text-2xl font-black text-sky-400">{stats.privateLow}</p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-studio-900 border border-zinc-800 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todas (${stats.total})` },
              { id: 'published', label: `Publicadas (${stats.published})` },
              { id: 'eligible', label: 'Elegíveis (3★+ com permissão)' },
              { id: 'private', label: 'Privadas / Sem permissão' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                filter === item.id
                  ? 'bg-[#D97706] text-studio-950 border-sax-400'
                  : 'bg-studio-950 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadFeedbacks()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-sax-300 font-bold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}
        >
          {msg.type === 'ok' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Lista */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-zinc-400 text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-sax-400" />
          <span>Carregando avaliações...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 rounded-2xl bg-studio-900 border border-zinc-800 text-center text-zinc-500 text-xs">
          Nenhuma avaliação encontrada neste filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((row) => {
            const canPublish = row.allow_public && row.rating >= 3;
            const busy = busyId === row.id;
            const publicName = formatTestimonialAuthor(
              row.author_name,
              row.display_anonymous,
              row.is_verified_subscriber
            );
            return (
              <article
                key={row.id}
                className={`rounded-2xl p-4 sm:p-5 border flex flex-col justify-between gap-4 ${
                  row.is_approved_for_home && canPublish
                    ? 'bg-studio-900 border-emerald-500/45'
                    : 'bg-studio-900 border-zinc-800'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-white flex items-center gap-1.5 flex-wrap">
                        <span>{row.author_name}</span>
                        {row.is_verified_subscriber && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            Assinante
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {row.user_email || '—'}
                        {row.instrument ? ` • ${row.instrument}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= row.rating
                              ? 'text-sax-400 fill-sax-400'
                              : 'text-zinc-700'
                          }`}
                        />
                      ))}
                      <span className="ml-1.5 text-[10px] font-bold text-zinc-300">
                        {FEEDBACK_RATING_LABELS[row.rating]}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    &ldquo;{row.comment}&rdquo;
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                    {canPublish ? (
                      <span className="px-2 py-0.5 rounded-full bg-sax-500/15 border border-sax-500/35 text-sax-300">
                        Autorizado • Exibir como: {publicName}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-400">
                        <Lock className="w-3 h-3" />
                        Privado ({row.rating < 3 ? 'nota abaixo de 3★' : 'sem permissão pública'})
                      </span>
                    )}
                    <span className="text-zinc-500 font-normal">
                      {new Date(row.updated_at).toLocaleString('pt-BR')}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    disabled={busy || (!canPublish && !row.is_approved_for_home)}
                    onClick={() => void handleToggleHome(row)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition disabled:opacity-40 disabled:cursor-not-allowed ${
                      row.is_approved_for_home && canPublish
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/45 text-emerald-300'
                        : 'bg-[#D97706] hover:bg-sax-400 border-sax-400 text-studio-950'
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : row.is_approved_for_home && canPublish ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {row.is_approved_for_home && canPublish
                        ? 'Ocultar da Home'
                        : 'Exibir na Home'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(row.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-950/60 hover:bg-red-900 border border-red-500/40 text-red-200 text-xs font-bold disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
