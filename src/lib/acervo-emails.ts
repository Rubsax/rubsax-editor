import {
  type AcervoBillingCycle,
  type AcervoSelectedPackSlug,
  type AcervoTuningSlug,
  type AuthorizedAcervoFolder,
  formatCentsToBRL,
  getPackLabel,
  getTuningLabel,
} from './acervo';

const RESEND_API_URL = 'https://api.resend.com/emails';

function getAppBaseUrl(): string {
  return (
    (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '') ||
    'https://app.rubsax.com.br'
  );
}

function getResendFromEmail(): string {
  return (
    (process.env.RESEND_FROM_EMAIL || '').trim() ||
    'Rubsax Partituras <contato@rubsax.com.br>'
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDatePtBr(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export interface EmailSendResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

async function sendResendEmail(params: {
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const recipients = Array.from(
    new Set(
      params.to
        .map((e) => (e || '').trim().toLowerCase())
        .filter((e) => e.includes('@'))
    )
  );

  if (recipients.length === 0) {
    return { sent: false, skipped: true, error: 'Nenhum destinatário válido.' };
  }

  if (!apiKey) {
    console.warn(
      `[Acervo Email] RESEND_API_KEY ausente; envio ignorado (${params.subject} -> ${recipients.join(', ')}).`
    );
    return { sent: false, skipped: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: getResendFromEmail(),
        reply_to: 'contato@rubsax.com.br',
        to: recipients,
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`[Acervo Email] Resend HTTP ${res.status}:`, errText);
      return { sent: false, error: errText || `HTTP ${res.status}` };
    }

    return { sent: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar e-mail.';
    console.error('[Acervo Email] Falha no envio via Resend:', msg);
    return { sent: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function buildEmailLayout(params: {
  badge: string;
  title: string;
  greeting: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#090d16;color:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#090d16;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#0f172a;border:1px solid #27272a;border-radius:18px;overflow:hidden;">
          <tr>
            <td style="padding:24px 24px 18px 24px;border-bottom:1px solid #1e293b;background:linear-gradient(135deg,#162036 0%,#0f172a 100%);">
              <div style="font-size:12px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase;color:#f59e0b;margin-bottom:8px;">
                ${escapeHtml(params.badge)}
              </div>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#ffffff;font-weight:800;">
                ${escapeHtml(params.title)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;font-size:14px;line-height:1.65;color:#e4e4e7;">
              <p style="margin:0 0 14px 0;color:#ffffff;font-weight:600;">${escapeHtml(params.greeting)}</p>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;background-color:#090d16;border-top:1px solid #1e293b;font-size:12px;line-height:1.5;color:#a1a1aa;text-align:center;">
              ${params.footerNote ? `<p style="margin:0 0 8px 0;color:#a1a1aa;">${params.footerNote}</p>` : ''}
              <p style="margin:0;color:#71717a;">
                Rubsax Partituras • Dúvidas? Responda este e-mail ou fale em <a href="mailto:contato@rubsax.com.br" style="color:#f59e0b;text-decoration:none;">contato@rubsax.com.br</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendAcervoWelcomeOrRenewalEmail(params: {
  toEmails: string[];
  userName?: string | null;
  planName: string;
  selectedPack: AcervoSelectedPackSlug;
  selectedTuning: AcervoTuningSlug;
  googleDriveEmail: string;
  validUntilIso: string | null;
  authorizedFolders: AuthorizedAcervoFolder[];
  isRenewal?: boolean;
  billingCycle?: AcervoBillingCycle;
}): Promise<EmailSendResult> {
  const baseUrl = getAppBaseUrl();
  const acervoUrl = `${baseUrl}/acervo`;
  const editorUrl = `${baseUrl}/editor`;
  const greeting = params.userName ? `Olá, ${params.userName}!` : 'Olá!';
  const validUntilStr = formatDatePtBr(params.validUntilIso);
  const packStr = getPackLabel(params.selectedPack);
  const tuningStr = getTuningLabel(params.selectedTuning);
  const cycleSuffix = params.billingCycle === 'annual' ? ' (Anual - 12 meses)' : '';

  const subject = params.isRenewal
    ? `Renovação confirmada — Acervo Rubsax ${params.planName}${cycleSuffix}`
    : `Bem-vindo(a) ao Acervo Rubsax ${params.planName}${cycleSuffix} + Transposer PRO!`;

  const folderButtonsHtml = params.authorizedFolders
    .filter((f) => Boolean(f.drive_folder_url))
    .map(
      (f) => `
      <div style="margin:0 0 10px 0;">
        <a href="${escapeHtml(f.drive_folder_url!)}" style="display:inline-block;padding:12px 20px;background-color:#f59e0b;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;">
          Abrir ${escapeHtml(f.label)} no Drive
        </a>
      </div>`
    )
    .join('');

  const folderTextLines = params.authorizedFolders
    .filter((f) => Boolean(f.drive_folder_url))
    .map((f) => `- ${f.label}: ${f.drive_folder_url}`)
    .join('\n');

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">
      ${
        params.isRenewal
          ? 'Sua renovação foi confirmada com sucesso e seu acesso ao Acervo Rubsax e ao Rubsax Transposer PRO segue 100% liberado!'
          : 'Sua assinatura do <strong>Acervo Rubsax</strong> foi ativada! Você também ganhou acesso completo ao <strong>Rubsax Transposer PRO</strong> sem custo extra.'
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#090d16;border:1px solid #27272a;border-radius:12px;margin:0 0 18px 0;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#d4d4d8;">
          <div><strong style="color:#f59e0b;">Plano:</strong> ${escapeHtml(params.planName)}</div>
          <div><strong style="color:#f59e0b;">Pacote:</strong> ${escapeHtml(packStr)}</div>
          <div><strong style="color:#f59e0b;">Afinação:</strong> ${escapeHtml(tuningStr)}</div>
          <div><strong style="color:#f59e0b;">E-mail Google (Drive):</strong> ${escapeHtml(params.googleDriveEmail)}</div>
          <div><strong style="color:#f59e0b;">Válido até:</strong> ${escapeHtml(validUntilStr)}</div>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 12px 0;font-size:13px;color:#d4d4d8;">
      O compartilhamento no Google Drive é liberado em <strong>modo somente leitura (Leitor)</strong> exclusivamente para a sua conta Google acima. Você pode baixar PDFs, playbacks MP3 e editáveis <code>.mscz</code> normalmente, mas não alterar os arquivos do cofre. Caso a permissão ainda esteja sincronizando, aguarde alguns instantes e atualize sua pasta.
    </p>
    ${
      folderButtonsHtml
        ? `<div style="margin:18px 0;">${folderButtonsHtml}</div>`
        : ''
    }
    <div style="margin:20px 0 12px 0;">
      <a href="${escapeHtml(acervoUrl)}" style="display:inline-block;padding:11px 18px;background-color:#d97706;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;margin-right:8px;margin-bottom:8px;">
        Minha Área do Acervo
      </a>
      <a href="${escapeHtml(editorUrl)}" style="display:inline-block;padding:11px 18px;background-color:#1e293b;color:#fcd34d;font-weight:700;font-size:13px;text-decoration:none;border-radius:10px;border:1px solid #3f3f46;margin-bottom:8px;">
        Abrir Transposer PRO
      </a>
    </div>
    <p style="margin:18px 0 0 0;padding:12px 14px;background-color:#111827;border-left:3px solid #f59e0b;border-radius:6px;font-size:12px;color:#a1a1aa;">
      <strong style="color:#e4e4e7;">Uso pessoal e intransferível:</strong> este acesso é exclusivo da sua conta Google. Não repasse os arquivos a terceiros — assim você apoia as atualizações contínuas do Acervo Rubsax.
    </p>
  `;

  const text = `${greeting}

${params.isRenewal ? 'Renovação confirmada' : 'Sua assinatura está ativa'} — Acervo Rubsax ${params.planName} + Transposer PRO!

Plano: ${params.planName}
Pacote: ${packStr}
Afinação: ${tuningStr}
E-mail Google (Drive): ${params.googleDriveEmail}
Válido até: ${validUntilStr}

O acesso no Google Drive é liberado em modo somente leitura (Leitor) para a sua conta Google.
${folderTextLines ? `\nPasta(s) liberada(s):\n${folderTextLines}\n` : ''}
Área do Assinante: ${acervoUrl}
Rubsax Transposer PRO: ${editorUrl}

Uso pessoal e intransferível — não repasse os arquivos a terceiros.`;

  return sendResendEmail({
    to: params.toEmails,
    subject,
    html: buildEmailLayout({
      badge: params.isRenewal ? 'Renovação Confirmada' : 'Assinatura Ativa',
      title: subject,
      greeting,
      bodyHtml,
    }),
    text,
  });
}

export async function sendAcervoPastDueEmail(params: {
  toEmails: string[];
  userName?: string | null;
  planName: string;
  graceUntilIso: string;
}): Promise<EmailSendResult> {
  const baseUrl = getAppBaseUrl();
  const acervoUrl = `${baseUrl}/acervo`;
  const greeting = params.userName ? `Olá, ${params.userName}!` : 'Olá!';
  const graceDateStr = formatDatePtBr(params.graceUntilIso);
  const subject = `Atenção: pendência na renovação do Acervo Rubsax ${params.planName}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">
      Não conseguimos confirmar a renovação automática do seu plano <strong>${escapeHtml(params.planName)}</strong> no Mercado Pago.
    </p>
    <p style="margin:0 0 18px 0;padding:14px 16px;background-color:#451a03;border:1px solid #d97706;border-radius:12px;color:#fef3c7;font-size:13px;">
      Seu acesso ao <strong>Google Drive</strong> e ao <strong>Rubsax Transposer PRO</strong> continua liberado em período de tolerância até <strong>${escapeHtml(graceDateStr)}</strong> para você regularizar sem interrupção.
    </p>
    <div style="margin:20px 0;">
      <a href="${escapeHtml(acervoUrl)}" style="display:inline-block;padding:12px 22px;background-color:#f59e0b;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;">
        Regularizar Minha Assinatura
      </a>
    </div>
    <p style="margin:0;font-size:12px;color:#a1a1aa;">
      Caso prefira, você também pode renovar por mais 30 dias via Pix diretamente na área do assinante.
    </p>
  `;

  const text = `${greeting}

Não conseguimos confirmar a renovação automática do seu plano Acervo Rubsax ${params.planName}.
Seu acesso ao Google Drive e ao Rubsax Transposer PRO continua liberado em tolerância até ${graceDateStr}.

Regularize agora em: ${acervoUrl}`;

  return sendResendEmail({
    to: params.toEmails,
    subject,
    html: buildEmailLayout({
      badge: 'Aviso de Tolerância',
      title: 'Pendência na renovação da sua assinatura',
      greeting,
      bodyHtml,
    }),
    text,
  });
}

export async function sendAcervoPixReminderEmail(params: {
  toEmails: string[];
  userName?: string | null;
  planName: string;
  dueDateIso: string;
  kind: '3d' | '0d';
  billingCycle?: AcervoBillingCycle;
}): Promise<EmailSendResult> {
  const baseUrl = getAppBaseUrl();
  const acervoUrl = `${baseUrl}/acervo`;
  const greeting = params.userName ? `Olá, ${params.userName}!` : 'Olá!';
  const dueDateStr = formatDatePtBr(params.dueDateIso);
  const periodLabel = params.billingCycle === 'annual' ? '12 meses' : '30 dias';
  const subject =
    params.kind === '0d'
      ? `Seu acesso ao Acervo Rubsax ${params.planName} vence hoje!`
      : `Lembrete: seu Acervo Rubsax ${params.planName} vence em ${dueDateStr}`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">
      ${
        params.kind === '0d'
          ? `Seu ciclo de ${periodLabel} via Pix do plano <strong>${escapeHtml(params.planName)}</strong> vence <strong>hoje (${escapeHtml(dueDateStr)})</strong>.`
          : `Seu ciclo de ${periodLabel} via Pix do plano <strong>${escapeHtml(params.planName)}</strong> está próximo do vencimento (<strong>${escapeHtml(dueDateStr)}</strong>).`
      }
    </p>
    <p style="margin:0 0 18px 0;color:#d4d4d8;font-size:13px;">
      Como o pagamento via Pix não possui débito automático, clique no botão abaixo para renovar por mais ${periodLabel} e manter suas pastas do Google Drive e o Rubsax Transposer PRO ativos sem interrupção.
    </p>
    <div style="margin:20px 0;">
      <a href="${escapeHtml(acervoUrl)}" style="display:inline-block;padding:12px 22px;background-color:#f59e0b;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;">
        Renovar por +${periodLabel} via Pix
      </a>
    </div>
  `;

  const text = `${greeting}

${
  params.kind === '0d'
    ? `Seu ciclo de ${periodLabel} via Pix do Acervo Rubsax ${params.planName} vence hoje (${dueDateStr}).`
    : `Seu ciclo de ${periodLabel} via Pix do Acervo Rubsax ${params.planName} vence em ${dueDateStr}.`
}

Renove por mais ${periodLabel} sem perder o acesso em: ${acervoUrl}`;

  return sendResendEmail({
    to: params.toEmails,
    subject,
    html: buildEmailLayout({
      badge: params.kind === '0d' ? 'Vence Hoje' : 'Lembrete de Renovação',
      title: subject,
      greeting,
      bodyHtml,
    }),
    text,
  });
}

export async function sendAcervoExpiredEmail(params: {
  toEmails: string[];
  userName?: string | null;
  planName: string;
}): Promise<EmailSendResult> {
  const baseUrl = getAppBaseUrl();
  const acervoUrl = `${baseUrl}/acervo`;
  const editorUrl = `${baseUrl}/editor`;
  const greeting = params.userName ? `Olá, ${params.userName}!` : 'Olá!';
  const subject = `Sua assinatura do Acervo Rubsax ${params.planName} foi encerrada`;

  const bodyHtml = `
    <p style="margin:0 0 14px 0;">
      O ciclo da sua assinatura <strong>${escapeHtml(params.planName)}</strong> chegou ao fim. Por isso, a permissão de leitura nas pastas do Google Drive foi colocada na fila de revogação automática e o acesso PRO do Transposer foi encerrado.
    </p>
    <p style="margin:0 0 18px 0;color:#d4d4d8;font-size:13px;">
      Quando quiser voltar a acessar todas as partituras, playbacks MP3, editáveis <code>.mscz</code> e o Rubsax Transposer PRO, você pode reativar em poucos cliques (sem fidelidade). O modo gratuito do Transposer continua sempre aberto para você!
    </p>
    <div style="margin:20px 0;">
      <a href="${escapeHtml(acervoUrl)}" style="display:inline-block;padding:12px 22px;background-color:#f59e0b;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;margin-right:8px;margin-bottom:8px;">
        Reativar Minha Assinatura
      </a>
      <a href="${escapeHtml(editorUrl)}" style="display:inline-block;padding:11px 18px;background-color:#1e293b;color:#e4e4e7;font-weight:700;font-size:13px;text-decoration:none;border-radius:10px;border:1px solid #3f3f46;margin-bottom:8px;">
        Usar Transposer Gratuito
      </a>
    </div>
  `;

  const text = `${greeting}

O ciclo da sua assinatura Acervo Rubsax ${params.planName} chegou ao fim e a permissão de leitura no Google Drive será revogada automaticamente.

Você pode reativar quando quiser em: ${acervoUrl}
O modo gratuito do Rubsax Transposer continua disponível em: ${editorUrl}`;

  return sendResendEmail({
    to: params.toEmails,
    subject,
    html: buildEmailLayout({
      badge: 'Assinatura Encerrada',
      title: subject,
      greeting,
      bodyHtml,
    }),
    text,
  });
}

export async function sendAcervoAdminSaleAlertEmail(params: {
  customerName?: string | null;
  customerEmail?: string | null;
  googleDriveEmail: string;
  userId: string;
  planName: string;
  selectedPack: AcervoSelectedPackSlug;
  selectedTuning: AcervoTuningSlug;
  paymentMethod: 'card_recurring' | 'pix_30d';
  billingCycle?: AcervoBillingCycle;
  amountCents: number;
  validUntilIso: string | null;
  isRenewal?: boolean;
}): Promise<EmailSendResult> {
  const adminRecipients = Array.from(
    new Set(
      [
        (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
        'contato@rubsax.com.br',
      ].filter((e) => e.includes('@'))
    )
  );

  const baseUrl = getAppBaseUrl();
  const adminUrl = `${baseUrl}/admin`;
  const previewUrl = `${baseUrl}/acervo?previewAs=${encodeURIComponent(params.userId)}`;

  const isAnnual = params.billingCycle === 'annual';
  const paymentLabel =
    params.paymentMethod === 'pix_30d'
      ? isAnnual
        ? 'Pix Anual'
        : 'Pix 30 dias'
      : isAnnual
      ? 'Cartão Anual'
      : 'Cartão Recorrente';
  const amountFormatted = formatCentsToBRL(params.amountCents);
  const packStr = getPackLabel(params.selectedPack);
  const tuningStr = getTuningLabel(params.selectedTuning);
  const validUntilStr = formatDatePtBr(params.validUntilIso);
  const displayCustomer =
    params.customerName?.trim() || params.customerEmail?.trim() || params.googleDriveEmail;

  const subject = params.isRenewal
    ? `[Renovação] Acervo ${params.planName} (${paymentLabel}) — ${amountFormatted}`
    : `[Nova Assinatura] Acervo ${params.planName} (${paymentLabel}) — ${amountFormatted}`;

  const bodyHtml = `
    <p style="margin:0 0 16px 0;">
      ${
        params.isRenewal
          ? 'Uma assinatura do Acervo Rubsax acabou de ser <strong>renovada</strong> com pagamento confirmado!'
          : 'Boa notícia! Um novo cliente acabou de assinar o <strong>Acervo Rubsax</strong> com pagamento confirmado!'
      }
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#090d16;border:1px solid #27272a;border-radius:12px;margin:0 0 18px 0;">
      <tr>
        <td style="padding:14px 16px;font-size:13px;line-height:1.65;color:#d4d4d8;">
          <div><strong style="color:#f59e0b;">Cliente:</strong> ${escapeHtml(displayCustomer)}${
    params.customerEmail ? ` (${escapeHtml(params.customerEmail)})` : ''
  }</div>
          <div><strong style="color:#f59e0b;">E-mail Google Drive:</strong> ${escapeHtml(params.googleDriveEmail)}</div>
          <div><strong style="color:#f59e0b;">Plano:</strong> ${escapeHtml(params.planName)}${
    isAnnual ? ' (Anual — 12 meses)' : ' (Mensal)'
  }</div>
          <div><strong style="color:#f59e0b;">Pacote / Afinação:</strong> ${escapeHtml(packStr)} • ${escapeHtml(tuningStr)}</div>
          <div><strong style="color:#f59e0b;">Forma de Pagamento:</strong> ${escapeHtml(paymentLabel)}</div>
          <div><strong style="color:#f59e0b;">Valor:</strong> <span style="color:#34d399;font-weight:800;">${escapeHtml(amountFormatted)}</span></div>
          <div><strong style="color:#f59e0b;">Válido até:</strong> ${escapeHtml(validUntilStr)}</div>
        </td>
      </tr>
    </table>
    <div style="margin:20px 0 8px 0;">
      <a href="${escapeHtml(adminUrl)}" style="display:inline-block;padding:11px 18px;background-color:#f59e0b;color:#090d16;font-weight:800;font-size:13px;text-decoration:none;border-radius:10px;margin-right:8px;margin-bottom:8px;">
        Abrir Painel /admin
      </a>
      <a href="${escapeHtml(previewUrl)}" style="display:inline-block;padding:11px 18px;background-color:#1e293b;color:#fcd34d;font-weight:700;font-size:13px;text-decoration:none;border-radius:10px;border:1px solid #3f3f46;margin-bottom:8px;">
        Ver área do cliente
      </a>
    </div>
  `;

  const text = `${params.isRenewal ? 'Renovação confirmada' : 'Nova assinatura confirmada'}!

Cliente: ${displayCustomer}${params.customerEmail ? ` (${params.customerEmail})` : ''}
E-mail Google Drive: ${params.googleDriveEmail}
Plano: ${params.planName}${isAnnual ? ' (Anual — 12 meses)' : ' (Mensal)'}
Pacote / Afinação: ${packStr} • ${tuningStr}
Forma de Pagamento: ${paymentLabel}
Valor: ${amountFormatted}
Válido até: ${validUntilStr}

Painel /admin: ${adminUrl}
Ver área do cliente: ${previewUrl}`;

  return sendResendEmail({
    to: adminRecipients,
    subject,
    html: buildEmailLayout({
      badge: params.isRenewal ? 'Alerta Admin • Renovação' : 'Alerta Admin • Nova Venda',
      title: subject,
      greeting: 'Resumo da operação:',
      bodyHtml,
    }),
    text,
  });
}
