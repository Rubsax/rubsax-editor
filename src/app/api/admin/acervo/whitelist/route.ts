import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface WhitelistEntry {
  email: string;
  origin: string;
  addedAt: string;
  notes: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeWhitelistEntries(raw: unknown): WhitelistEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: WhitelistEntry[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const email = item.trim().toLowerCase();
      if (email) {
        entries.push({ email, origin: 'Planilha', addedAt: '', notes: '' });
      }
      continue;
    }
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const email =
        typeof obj.email === 'string' ? obj.email.trim().toLowerCase() : '';
      if (!email) continue;
      entries.push({
        email,
        origin: typeof obj.origin === 'string' ? obj.origin.trim() : 'Planilha',
        addedAt: typeof obj.addedAt === 'string' ? obj.addedAt.trim() : '',
        notes: typeof obj.notes === 'string' ? obj.notes.trim() : '',
      });
    }
  }
  return entries;
}

async function callAppsScriptWhitelist(
  payload: Record<string, unknown>
): Promise<{
  ok: boolean;
  configured: boolean;
  httpStatus?: number;
  data?: Record<string, unknown>;
  error?: string;
}> {
  const url = (process.env.APPS_SCRIPT_SYNC_URL || '').trim();
  const secret = (process.env.APPS_SCRIPT_SECRET || '').trim();

  if (!url || !secret) {
    return {
      ok: false,
      configured: false,
      error:
        'APPS_SCRIPT_SYNC_URL e/ou APPS_SCRIPT_SECRET ainda não estão configuradas no Coolify.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, ...payload }),
      signal: controller.signal,
      cache: 'no-store',
    });

    const text = await res.text().catch(() => '');
    let parsed: Record<string, unknown> | undefined;
    try {
      const maybe = text ? JSON.parse(text) : undefined;
      if (maybe && typeof maybe === 'object') {
        parsed = maybe as Record<string, unknown>;
      }
    } catch {
      parsed = undefined;
    }

    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        httpStatus: res.status,
        error: `Apps Script retornou HTTP ${res.status}.`,
      };
    }

    return { ok: true, configured: true, httpStatus: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error:
        err instanceof Error
          ? err.message
          : 'Erro ao consultar o Google Apps Script.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const result = await callAppsScriptWhitelist({
    action: 'list_whitelist',
    source: 'admin_whitelist_view',
  });

  if (!result.configured) {
    return NextResponse.json({
      ok: false,
      configured: false,
      supported: false,
      emails: [],
      message: result.error,
    });
  }

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        supported: false,
        emails: [],
        message: result.error,
      },
      { status: 502 }
    );
  }

  if (!result.data || !Array.isArray(result.data.emails)) {
    return NextResponse.json({
      ok: true,
      configured: true,
      supported: false,
      emails: [],
      message:
        'O Web App do Apps Script ainda não possui o comando list_whitelist. Cole o bloco atualizado da Etapa 3B no seu Apps Script para listar e adicionar e-mails da aba Vitalicios_Whitelist direto aqui no /admin.',
    });
  }

  const emails = normalizeWhitelistEntries(result.data.emails);
  return NextResponse.json({
    ok: true,
    configured: true,
    supported: true,
    total: emails.length,
    emails,
  });
}

export async function POST(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  let body: { email?: string; origin?: string; notes?: string };
  try {
    body = (await req.json()) as { email?: string; origin?: string; notes?: string };
  } catch {
    return NextResponse.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  const email = (body.email || '').trim().toLowerCase();
  if (!email || !SIMPLE_EMAIL_REGEX.test(email)) {
    return NextResponse.json(
      { error: 'Informe um e-mail válido para adicionar na Whitelist.' },
      { status: 400 }
    );
  }

  const origin = (body.origin || 'Manual Admin').trim().slice(0, 80);
  const notes = (body.notes || '').trim().slice(0, 200);

  const result = await callAppsScriptWhitelist({
    action: 'add_whitelist',
    email,
    origin,
    notes,
    source: 'admin_whitelist_add',
  });

  if (!result.configured) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: 503 }
    );
  }

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error || 'Falha ao comunicar com o Apps Script.' },
      { status: 502 }
    );
  }

  if (result.data && result.data.added === undefined && result.data.alreadyExists === undefined) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'O Web App do Apps Script ainda não possui o comando add_whitelist. Atualize o código com o bloco da Etapa 3B.',
      },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    alreadyExists: Boolean(result.data?.alreadyExists),
    message: result.data?.alreadyExists
      ? `${email} já estava registrado na aba Vitalicios_Whitelist.`
      : `${email} adicionado na aba Vitalicios_Whitelist com sucesso!`,
  });
}
