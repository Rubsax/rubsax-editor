import { NextRequest, NextResponse } from 'next/server';
import type { AcervoConfig } from '@/lib/acervo';
import { getAppSettings, saveAcervoConfig } from '@/lib/settings';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const settings = await getAppSettings();
  return NextResponse.json({ acervoConfig: settings.acervo_config });
}

export async function POST(req: NextRequest) {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<AcervoConfig>;
    const updated = await saveAcervoConfig(body, adminUser.email);
    return NextResponse.json({
      ok: true,
      acervoConfig: updated,
      message: 'Configurações do Acervo salvas e cache invalidado imediatamente!',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao salvar configurações do Acervo.',
      },
      { status: 500 }
    );
  }
}
