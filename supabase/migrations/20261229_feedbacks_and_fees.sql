-- Migração: Avaliações/Feedbacks da Plataforma + Taxas/Receita Líquida Real do Mercado Pago
-- Execute este script no SQL Editor do Supabase.

-- 1. Tabela de Avaliações / Depoimentos dos usuários
CREATE TABLE IF NOT EXISTS public.platform_feedbacks (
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

ALTER TABLE public.platform_feedbacks ENABLE ROW LEVEL SECURITY;

-- Nota: Todas as leituras e gravações ocorrem no servidor via service_role.

-- 2. Colunas opcionais para persistir taxa real e valor líquido retornados pela API do Mercado Pago
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS mp_fee_brl numeric(10,2),
  ADD COLUMN IF NOT EXISTS net_amount_brl numeric(10,2);

ALTER TABLE public.assinaturas_acervo
  ADD COLUMN IF NOT EXISTS mp_fee_brl numeric(10,2),
  ADD COLUMN IF NOT EXISTS net_amount_brl numeric(10,2);

ALTER TABLE public.eventos_pagamento_acervo
  ADD COLUMN IF NOT EXISTS mp_fee_brl numeric(10,2),
  ADD COLUMN IF NOT EXISTS net_amount_brl numeric(10,2);
