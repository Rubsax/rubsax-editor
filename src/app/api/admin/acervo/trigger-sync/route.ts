import { NextResponse } from 'next/server';
import {
  getAppsScriptEnvStatus,
  triggerAppsScriptSyncInteractive,
} from '@/lib/acervo-server';
import { getServerSessionUser, isAdminEmail } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    envStatus: getAppsScriptEnvStatus(),
  });
}

export async function POST() {
  const adminUser = await getServerSessionUser();
  if (!adminUser || !isAdminEmail(adminUser.email)) {
    return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 });
  }

  const result = await triggerAppsScriptSyncInteractive('admin_manual_sync');
  return NextResponse.json({
    ...result,
    envStatus: getAppsScriptEnvStatus(),
  });
}
