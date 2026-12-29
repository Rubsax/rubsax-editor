'use client';

import React, { useEffect, useState } from 'react';
import {
  FEEDBACK_RATING_LABELS,
  type PlatformFeedbackRow,
  formatTestimonialAuthor,
} from '@/lib/feedbacks';
import {
  CheckCircle2,
  Loader2,
  Lock,
  MessageSquareHeart,
  Send,
  Star,
} from 'lucide-react';

interface FeedbackFormPanelProps {
  userName?: string | null;
  isVerifiedSubscriber?: boolean;
  readOnlyPreview?: boolean;
  previewFeedback?: PlatformFeedbackRow | null;
}

export default function FeedbackFormPanel({
  userName,
  isVerifiedSubscriber = false,
  readOnlyPreview = false,
  previewFeedback = null,
}: FeedbackFormPanelProps) {
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [existing, setExisting] = useState<PlatformFeedbackRow | null>(null);

  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [instrument, setInstrument] = useState<string>('');
  const [comment, setComment] = useState<string>('');
  const [allowPublic, setAllowPublic] = useState<boolean>(false);
  const [displayAnonymous, setDisplayAnonymous] = useState<boolean>(false);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (readOnlyPreview) {
      setTableMissing(false);
      if (previewFeedback) {
        setExisting(previewFeedback);
        setRating(previewFeedback.rating || 0);
        setInstrument(previewFeedback.instrument || '');
        setComment(previewFeedback.comment || '');
        setAllowPublic(Boolean(previewFeedback.allow_public));
        setDisplayAnonymous(Boolean(previewFeedback.display_anonymous));
      } else {
        setExisting(null);
        setRating(0);
        setInstrument('');
        setComment('');
        setAllowPublic(false);
        setDisplayAnonymous(false);
      }
      setLoading(false);
      return;
    }

    let active = true;
    const loadExisting = async () => {
      setLoading(true);
      try {
        const res = await fetch('/api/feedback', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          feedback: PlatformFeedbackRow | null;
          tableMissing?: boolean;
        };
        if (!active) return;
        setTableMissing(Boolean(data.tableMissing));
        if (data.feedback) {
          setExisting(data.feedback);
          setRating(data.feedback.rating || 0);
          setInstrument(data.feedback.instrument || '');
          setComment(data.feedback.comment || '');
          setAllowPublic(Boolean(data.feedback.allow_public));
          setDisplayAnonymous(Boolean(data.feedback.display_anonymous));
        }
      } catch {
        // Silencioso
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadExisting();
    return () => {
      active = false;
    };
  }, [readOnlyPreview, previewFeedback]);

  const effectiveDisplayRating = hoverRating || rating;
  const isEligibleForPublic = rating >= 3;

  const previewAuthorName = formatTestimonialAuthor(
    userName || existing?.author_name || 'Músico Rubsax',
    displayAnonymous,
    isVerifiedSubscriber || Boolean(existing?.is_verified_subscriber)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnlyPreview) return;
    setStatusMsg(null);

    if (rating < 1 || rating > 5) {
      setStatusMsg({
        type: 'err',
        text: 'Selecione uma nota de 1 a 5 estrelas antes de enviar.',
      });
      return;
    }

    const trimmed = comment.trim();
    if (trimmed.length < 5) {
      setStatusMsg({
        type: 'err',
        text: 'Escreva um comentário com pelo menos 5 caracteres.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          instrument: instrument.trim(),
          comment: trimmed,
          allow_public: isEligibleForPublic ? allowPublic : false,
          display_anonymous: isEligibleForPublic && allowPublic ? displayAnonymous : false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg({
          type: 'err',
          text: data.error || 'Não foi possível enviar sua avaliação.',
        });
        return;
      }

      if (data.feedback) {
        setExisting(data.feedback as PlatformFeedbackRow);
      }

      setStatusMsg({
        type: 'ok',
        text:
          rating >= 3 && allowPublic
            ? 'Obrigado pela avaliação! Sua autorização foi registrada — após revisão da equipe, ela poderá aparecer na página inicial.'
            : 'Muito obrigado pelo seu feedback! Sua mensagem foi enviada diretamente para nossa equipe melhorar cada vez mais a plataforma.',
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Falha de conexão ao enviar. Tente novamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-10 flex items-center justify-center gap-2 text-zinc-400 text-xs">
        <Loader2 className="w-4 h-4 animate-spin text-sax-400" />
        <span>Carregando avaliação...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 text-xs sm:text-sm">
      <div className="p-4 rounded-2xl bg-studio-950 border border-zinc-800 space-y-1.5">
        <div className="flex items-center gap-2 text-white font-extrabold">
          <MessageSquareHeart className="w-4 h-4 text-sax-400 shrink-0" />
          <span>Conte como está sendo sua experiência no Rubsax</span>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Sua opinião ajuda outros músicos a conhecerem nosso trabalho e orienta nossas próximas
          melhorias no Acervo e no Transposer.
        </p>
        {existing?.is_approved_for_home && existing.allow_public && existing.rating >= 3 && (
          <p className="inline-flex items-center gap-1.5 pt-1 text-[11px] font-bold text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Sua avaliação está publicada na página inicial! Você pode editá-la abaixo quando quiser.</span>
          </p>
        )}
      </div>

      {readOnlyPreview && (
        <div className="p-3.5 rounded-xl bg-sky-950/50 border border-sky-500/40 text-sky-200 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 text-sky-400 shrink-0" />
          <span>
            Modo visualização Admin (somente leitura) — exibindo exatamente como este assinante
            vê a seção de avaliação.
            {!previewFeedback ? ' (Este assinante ainda não enviou uma avaliação.)' : ''}
          </span>
        </div>
      )}

      {tableMissing && (
        <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs">
          O sistema de avaliações está sendo preparado no banco de dados. Assim que ativado, você
          poderá enviar sua avaliação por aqui.
        </div>
      )}

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}
        >
          {statusMsg.type === 'ok' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Seletor de 5 estrelas */}
      <div className="space-y-2">
        <label className="block text-xs font-extrabold uppercase tracking-wider text-sax-400">
          Sua nota geral
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1.5"
            onMouseLeave={() => setHoverRating(0)}
          >
            {[1, 2, 3, 4, 5].map((starValue) => {
              const filled = starValue <= effectiveDisplayRating;
              return (
                <button
                  key={starValue}
                  type="button"
                  disabled={readOnlyPreview}
                  onMouseEnter={() => {
                    if (!readOnlyPreview) setHoverRating(starValue);
                  }}
                  onClick={() => {
                    if (readOnlyPreview) return;
                    setRating(starValue);
                    if (starValue < 3) {
                      setAllowPublic(false);
                      setDisplayAnonymous(false);
                    }
                  }}
                  className="p-1.5 rounded-xl hover:bg-zinc-800/70 transition-transform active:scale-90 focus:outline-none focus:ring-2 focus:ring-sax-500/60 disabled:cursor-not-allowed disabled:opacity-75"
                  aria-label={`${starValue} ${starValue === 1 ? 'estrela' : 'estrelas'} - ${FEEDBACK_RATING_LABELS[starValue]}`}
                >
                  <Star
                    className={`w-7 h-7 transition-colors ${
                      filled
                        ? 'text-sax-400 fill-sax-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.45)]'
                        : 'text-zinc-600'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          {effectiveDisplayRating > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-sax-500/15 border border-sax-500/40 text-sax-300 text-xs font-extrabold">
              {effectiveDisplayRating}★ • {FEEDBACK_RATING_LABELS[effectiveDisplayRating]}
            </span>
          )}
        </div>
      </div>

      {/* Instrumento opcional */}
      <label className="block space-y-1.5">
        <span className="text-xs font-bold text-zinc-200">
          Qual instrumento você toca? <span className="text-zinc-500 font-normal">(opcional)</span>
        </span>
        <input
          type="text"
          maxLength={60}
          disabled={readOnlyPreview}
          value={instrument}
          onChange={(e) => setInstrument(e.target.value)}
          placeholder="Ex.: Sax Alto, Trompete, Flauta Transversal, Trombone..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-zinc-700 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-sax-500 disabled:opacity-60 disabled:cursor-not-allowed"
        />
      </label>

      {/* Mensagem */}
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-zinc-200">
            Sua mensagem, elogio ou sugestão
          </span>
          <span className="text-[11px] text-zinc-500 font-mono">
            {comment.length}/600
          </span>
        </div>
        <textarea
          rows={4}
          maxLength={600}
          disabled={readOnlyPreview}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Conte o que você achou das partituras, do Transposer ou o que podemos melhorar..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-studio-950 border border-zinc-700 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-sax-500 resize-y disabled:opacity-60 disabled:cursor-not-allowed"
        />
      </label>

      {/* Regra condicional LGPD: feedback privado para notas 1-2; permissão de publicação para notas 3-5 */}
      {rating > 0 && rating < 3 && (
        <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-700 text-zinc-300 text-xs flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Feedback 100% privado:</strong> sua mensagem vai direto para nossa equipe
            analisar e melhorar a plataforma. Ela não será exibida publicamente.
          </p>
        </div>
      )}

      {rating >= 3 && (
        <div className="p-4 rounded-2xl bg-sax-500/5 border border-sax-500/35 space-y-3 text-xs">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              disabled={readOnlyPreview}
              checked={allowPublic}
              onChange={(e) => setAllowPublic(e.target.checked)}
              className="mt-0.5 accent-[#D97706] w-4 h-4 shrink-0 disabled:cursor-not-allowed"
            />
            <span className="text-zinc-200 leading-relaxed">
              <strong>Autorizo exibir minha avaliação na página inicial do Rubsax</strong> para
              ajudar outros músicos (passa por aprovação da equipe).
            </span>
          </label>

          {allowPublic && (
            <div className="pl-6 space-y-2.5 pt-1 border-t border-sax-500/20">
              <p className="text-[11px] font-bold text-sax-300">
                Como você prefere aparecer?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                    !displayAnonymous
                      ? 'bg-sax-500/15 border-sax-500 text-white'
                      : 'bg-studio-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="feedback-visibility"
                    disabled={readOnlyPreview}
                    checked={!displayAnonymous}
                    onChange={() => setDisplayAnonymous(false)}
                    className="accent-[#D97706] disabled:cursor-not-allowed"
                  />
                  <span>Exibir meu nome</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                    displayAnonymous
                      ? 'bg-sax-500/15 border-sax-500 text-white'
                      : 'bg-studio-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="feedback-visibility"
                    disabled={readOnlyPreview}
                    checked={displayAnonymous}
                    onChange={() => setDisplayAnonymous(true)}
                    className="accent-[#D97706] disabled:cursor-not-allowed"
                  />
                  <span>Publicar como anônimo</span>
                </label>
              </div>
              <p className="text-[11px] text-zinc-400">
                Prévia de como aparecerá:{' '}
                <strong className="text-zinc-200">{previewAuthorName}</strong>
                {instrument.trim() ? ` • ${instrument.trim()}` : ''}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={readOnlyPreview || saving || tableMissing}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sax-500 to-sax-600 hover:from-sax-400 hover:to-sax-500 text-studio-950 text-xs sm:text-sm font-extrabold shadow-lg disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.97] transition"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span>{existing ? 'Atualizar Avaliação' : 'Enviar Avaliação'}</span>
        </button>
      </div>
    </form>
  );
}
