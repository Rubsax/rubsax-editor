import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { FloatingTextBox } from '@/lib/music/mscz-engine';

/**
 * Converte texto para caracteres compatíveis com WinAnsi (StandardFonts)
 * preservando acentuação em português (ex.: ã, ç, é, ô) sem falhar com emojis.
 */
function sanitizeWinAnsiLine(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    // ASCII imprimível + bloco Latin-1 (U+00A0..U+00FF)
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += input[i];
    }
  }
  return out;
}

/**
 * Estampa caixas de texto flutuantes diretamente sobre as páginas correspondentes do PDF
 * gerado pelo MuseScore 3, permitindo posicionamento livre em qualquer página (1, 2, 3...).
 */
export async function applyFloatingTextsToPdf(
  pdfBuffer: Buffer,
  floatingTexts: FloatingTextBox[]
): Promise<Buffer> {
  const validBoxes = (floatingTexts || []).filter((ft) => ft && ft.text && ft.text.trim());
  if (validBoxes.length === 0) {
    return pdfBuffer;
  }

  const pdfDoc = await PDFDocument.load(pdfBuffer);
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    return pdfBuffer;
  }

  const font = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const textColor = rgb(0.08, 0.08, 0.08);

  for (const ft of validBoxes) {
    const rawPageIdx = Number.isFinite(ft.pageIndex) ? Math.floor(ft.pageIndex) : 0;
    const clampedPageIdx = Math.max(0, Math.min(pages.length - 1, rawPageIdx));
    const page = pages[clampedPageIdx];
    const { width, height } = page.getSize();

    const fontSize = Math.max(8, Math.min(48, Number(ft.fontSize) || 12));
    const xPct = Math.max(0, Math.min(98, Number(ft.xPercent) || 0));
    const yPct = Math.max(0, Math.min(98, Number(ft.yPercent) || 0));

    // Mesmo alinhamento proporcional da pré-visualização na tela A4
    const x = Math.max(4, Math.min(width - 12, (xPct / 100) * width));
    const startY = height - (yPct / 100) * height - fontSize * 0.88 - 3;
    const lineHeight = fontSize * 1.15;

    const rawLines = ft.text.split(/\r?\n/);
    for (let i = 0; i < rawLines.length; i++) {
      const safeLine = sanitizeWinAnsiLine(rawLines[i]);
      if (!safeLine) continue;
      const lineY = startY - i * lineHeight;
      if (lineY < 6) break;
      page.drawText(safeLine, {
        x,
        y: lineY,
        size: fontSize,
        font,
        color: textColor,
      });
    }
  }

  const savedBytes = await pdfDoc.save();
  return Buffer.from(savedBytes);
}
