import type { Metadata } from 'next';
import Link from 'next/link';
import EcosystemFooter from '@/components/EcosystemFooter';
import SmartBackButton from '@/components/SmartBackButton';
import { getAppSettings } from '@/lib/settings';
import { FileText } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Termos de Uso | Acervo Rubsax & Rubsax Transposer',
  description:
    'Termos de Uso, Direitos Autorais (Lei nº 9.610/98), Assinatura do Acervo Rubsax no Google Drive, Modo Gratuito, planos do Rubsax Transposer, reembolso (Art. 49 CDC) e suporte técnico.',
  alternates: {
    canonical: 'https://app.rubsax.com.br/termos',
  },
};

export default async function TermosPage() {
  const settings = await getAppSettings();
  const { cooldown_days: cooldownDays, unlock_hours: unlockHours } = settings.free_pass;
  const cooldownLabel = `${cooldownDays} ${cooldownDays === 1 ? 'dia' : 'dias'}`;
  const graceDays = settings.acervo_config.grace_days || 3;
  const emailCooldownDays = settings.acervo_config.email_change_cooldown_days || 30;
  const selectionCooldownDays =
    settings.acervo_config.selection_change_cooldown_days || 30;
  const annualEnabled = Boolean(settings.acervo_config.annual_enabled);

  return (
    <div className="min-h-screen bg-studio-950 text-zinc-200 flex flex-col">
      <header className="bg-studio-900 border-b border-zinc-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <SmartBackButton
            currentPath="/termos"
            label="Voltar"
            fallbackHref="/"
          />
          <Link
            href="/"
            className="text-[11px] font-semibold text-zinc-400 hover:text-sax-300 transition"
          >
            Rubsax Partituras • Termos
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <div className="space-y-3 border-b border-zinc-800 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sax-500/15 border border-sax-500/30 text-sax-300 text-xs font-bold">
            <FileText className="w-4 h-4" />
            <span>Condições de Uso do Serviço</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Termos de Uso — Acervo Rubsax &amp; Rubsax Transposer
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400">
            Última atualização: Dezembro de 2026 • Serviço operado por Rubsax Partituras
          </p>
        </div>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">
            1. Objeto e Funcionamento da Ferramenta
          </h2>
          <p>
            O <strong className="text-white">Rubsax Transposer</strong> é uma aplicação online
            voltada para transposição de tonalidades, seleção de pautas internas, ajuste de
            cifras/cabeçalhos, quebra de compassos e escala vetorial de partituras nos formatos
            MuseScore (<code className="text-sax-300">.mscz</code>,{' '}
            <code className="text-sax-300">.mscx</code>) e MusicXML (
            <code className="text-sax-300">.xml</code>, <code className="text-sax-300">.mxl</code>).
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">
            2. Responsabilidade sobre Direitos Autorais (Lei nº 9.610/98)
          </h2>
          <p>
            Ao enviar qualquer arquivo para processamento no Rubsax Transposer, o usuário declara
            possuir a titularidade dos direitos autorais, licença de uso ou autorização legal para
            editar e transpor a obra musical enviada, assumindo integral responsabilidade civil e
            criminal pelo material submetido nos termos da Lei nº 9.610/98. Os arquivos enviados são
            processados temporariamente sob demanda e removidos logo após a geração da visualização
            ou PDF.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">
            3. Visitante, Modo Gratuito (Passe), Plano Avulso e Assinatura Mensal
          </h2>
          <ul className="list-disc pl-6 space-y-2.5 text-zinc-400">
            <li>
              <strong className="text-zinc-200">Modo Visitante (Sem Login):</strong> permite testar
              o upload e os controles de Transposição &amp; Oitava com visualização parcial da
              primeira página. A visualização completa, demais gavetas de edição, Modo Tela Cheia e
              exportação em PDF ficam bloqueados até ativar o Passe Gratuito ou contratar um plano.
            </li>
            <li>
              <strong className="text-emerald-300">
                Modo Gratuito (Passe Gratuito Logado — 1 música a cada {cooldownLabel}):
              </strong>{' '}
              usuários autenticados com e-mail devidamente confirmado (incluindo login Google) podem
              ativar manualmente 1 (um) Passe Gratuito a cada{' '}
              <strong className="text-white">{cooldownLabel}</strong>, com janela de edição e
              download em PDF válida por{' '}
              <strong className="text-white">{unlockHours} horas</strong> exclusivamente para o
              arquivo selecionado (identificado pelo hash SHA-256). O Modo Gratuito é restrito às
              seguintes condições técnicas:
              <ul className="list-disc pl-5 mt-1.5 space-y-1 text-zinc-400">
                <li>
                  Apenas as gavetas <strong className="text-zinc-200">Transposição &amp; Oitava</strong>{' '}
                  e <strong className="text-zinc-200">Quebras de Compasso/Página</strong> (iniciando
                  em modo automático) ficam habilitadas; as gavetas de Cifras, Cabeçalho/Textos,
                  Escala e Pautas Internas são exclusivas dos planos pagos;
                </li>
                <li>
                  Na visualização e no PDF gratuito, apenas a 1ª parte (ou Piano Pauta Dupla) é
                  exibida;
                </li>
                <li>
                  Os PDFs gerados pelo Passe Gratuito incluem um{' '}
                  <strong className="text-zinc-200">rodapé discreto informativo</strong> na margem
                  inferior das páginas;
                </li>
                <li>
                  O <strong className="text-zinc-200">Modo Tela Cheia é exclusivo</strong> para
                  usuários com Plano Avulso ativo ou Assinatura Mensal;
                </li>
                <li>
                  É estritamente proibido tentar burlar a periodicidade por meio de múltiplas contas,
                  aliases de e-mail (<code className="text-sax-300">+tag</code> ou variação de
                  pontos) ou serviços de e-mail temporário/descartável, estando sujeito a bloqueio
                  automático da concessão gratuita.
                </li>
              </ul>
            </li>
            <li>
              <strong className="text-zinc-200">Desbloqueio Avulso (24 horas):</strong> libera todas
              as gavetas de edição, visualização completa, Modo Tela Cheia, quebra manual,
              reedições e exportação ilimitada em PDF sem rodapé promocional exclusivamente para o
              arquivo identificado por seu Hash SHA-256 original durante 24 horas a contar da
              confirmação do pagamento, vinculado à conta do usuário.
            </li>
            <li>
              <strong className="text-zinc-200">Assinatura Mensal Completa:</strong> libera acesso
              irrestrito a todas as ferramentas, Modo Tela Cheia e todas as partituras enviadas pelo
              usuário durante o ciclo mensal vigente,{' '}
              <strong className="text-white">sem fidelidade ou multa de cancelamento</strong>. A
              assinatura pode ser cancelada em 1 clique diretamente na área Minha Conta, mantendo o
              acesso até o último dia já pago. Conta individual sujeita a limite silencioso de uso
              justo para coibir compartilhamento abusivo de credenciais.
            </li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">
            4. Assinatura Mensal do Acervo Rubsax (Google Drive + Transposer PRO)
          </h2>
          <p>
            A assinatura do <strong className="text-white">Acervo Rubsax</strong> (níveis{' '}
            <em>Essencial</em>, <em>Completo</em> e <em>Master</em>) rege-se pelas seguintes
            condições específicas:
          </p>
          <ul className="list-disc pl-6 space-y-2 text-zinc-400">
            <li>
              <strong className="text-zinc-200">Licença Pessoal e Intransferível:</strong> o acesso
              às pastas e arquivos do acervo é estritamente individual. É expressamente proibida a
              revenda, rateio, hospedagem pública, compartilhamento ou redistribuição de PDFs,
              playbacks MP3 e arquivos <code className="text-sax-300">.mscz</code> em grupos de
              mensagens, redes sociais, fóruns ou drives de terceiros, sob pena de revogação
              imediata do acesso e responsabilização nos termos da Lei nº 9.610/98.
            </li>
            <li>
              <strong className="text-zinc-200">Entrega via Google Drive (Somente Leitura):</strong>{' '}
              os arquivos são entregues por meio de pastas restritas no Google Drive em permissão
              exclusiva de leitura (<code className="text-sax-300">reader</code>), vinculada ao{' '}
              <code className="text-sax-300">google_drive_email</code> (conta Google válida)
              informado pelo assinante no momento da contratação.
            </li>
            <li>
              <strong className="text-zinc-200">
                {annualEnabled
                  ? 'Cobrança Mensal ou Anual (12 meses), Sem Trial:'
                  : 'Cobrança Mensal, Sem Plano Anual e Sem Trial:'}
              </strong>{' '}
              {annualEnabled
                ? 'o Acervo oferece ciclos mensais sem fidelidade (Cartão recorrente ou Pix 30 dias) e ciclos anuais cobrados anualmente em parcela única referente a 12 meses de acesso (com indicação explícita do valor total anual antes da confirmação). '
                : 'o Acervo opera exclusivamente em ciclos mensais sem fidelidade, por Cartão de Crédito recorrente via Mercado Pago ou Pix avulso de 30 dias (sem débito automático). Não há plano anual ativo no momento. '}
              Não há período de teste grátis (<em>trial</em>) no Acervo; a experimentação gratuita
              do ecossistema ocorre pelo Rubsax Transposer em{' '}
              <Link href="/editor" className="text-sax-400 hover:underline">
                /editor
              </Link>
              .
            </li>
            <li>
              <strong className="text-zinc-200">
                Tolerância de Atraso, Cancelamento e Revogação Automática:
              </strong>{' '}
              em caso de falha na renovação do cartão recorrente, é concedido prazo de tolerância
              de <strong className="text-white">{graceDays} dias</strong> (<em>past_due</em>) para
              regularização sem interrupção de acesso. O assinante pode cancelar a renovação em 1
              clique pela área <Link href="/acervo" className="text-sax-400 hover:underline">/acervo</Link>,
              mantendo o acesso integral até o último dia do ciclo já pago. Encerrado o período
              pago ou a tolerância sem renovação, as permissões no Google Drive são revogadas
              automaticamente.
            </li>
            <li>
              <strong className="text-zinc-200">Intervalo (Cooldown) para Alterações:</strong>{' '}
              para manter a integridade operacional do compartilhamento no Google Drive, a troca do
              e-mail Google vinculado respeita intervalo mínimo de{' '}
              <strong className="text-white">{emailCooldownDays} dias</strong>, e a troca de
              pacote/afinação dentro do mesmo nível (nos planos Essencial e Completo) respeita
              intervalo mínimo de{' '}
              <strong className="text-white">{selectionCooldownDays} dias</strong>.
            </li>
            <li>
              <strong className="text-zinc-200">Benefício Cruzado — Transposer PRO Incluso:</strong>{' '}
              enquanto a assinatura do Acervo estiver ativa (ou dentro do ciclo pago/tolerância), o
              assinante recebe acesso PRO completo ao <strong className="text-white">Rubsax Transposer</strong>{' '}
              em <Link href="/editor" className="text-sax-400 hover:underline">/editor</Link> sem
              custo adicional.
            </li>
          </ul>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">
            5. Direito de Arrependimento e Reembolso (Art. 49 do CDC)
          </h2>
          <p>
            Garantimos o direito de arrependimento e reembolso integral dentro do prazo de{' '}
            <strong className="text-white">7 (sete) dias</strong> a contar da contratação, nos
            termos do Art. 49 do Código de Defesa do Consumidor. Ao confirmar um estorno, o acesso
            correspondente (Transposer e/ou pastas do Acervo no Google Drive) é encerrado
            automaticamente.
          </p>
        </section>

        <section className="space-y-3 text-sm leading-relaxed text-zinc-300">
          <h2 className="text-lg font-bold text-sax-400">6. Escopo do Suporte Técnico</h2>
          <p>
            Os planos oferecem suporte <strong className="text-white">estritamente técnico</strong>{' '}
            relacionado ao funcionamento da plataforma, login, pagamentos, sincronização das pastas
            do Google Drive e geração automática de arquivos. Não está incluído serviço manual ou
            personalizado de transcrição, revisão ou edição musical sob medida por parte da equipe
            Rubsax. Para atendimento técnico, entre em contato pelo e-mail{' '}
            <a
              href="mailto:contato@rubsax.com.br"
              className="text-sax-400 hover:underline font-semibold"
            >
              contato@rubsax.com.br
            </a>
            .
          </p>
        </section>
      </main>

      <EcosystemFooter supportLinks={settings.support_links} />
    </div>
  );
}
