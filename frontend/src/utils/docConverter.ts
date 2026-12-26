import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface PdfTextItemLike {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  hasEOL?: boolean;
}

export interface ExtractedDocBlock {
  type: 'heading1' | 'heading2' | 'paragraph';
  text: string;
}

export interface ExtractedPdfPage {
  pageNumber: number;
  blocks: ExtractedDocBlock[];
  plainText: string;
}

export interface RenderedPageImage {
  pageNumber: number;
  imageBytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  widthPx: number;
  heightPx: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function replaceFileExtension(filename: string, newExt: string): string {
  const cleanExt = newExt.startsWith('.') ? newExt : `.${newExt}`;
  const base = filename.replace(/\.[^.]+$/, '');
  return `${base || 'document'}${cleanExt}`;
}

export function isLegacyDocFile(filename: string): boolean {
  return /\.doc$/i.test(filename.trim());
}

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = rangeStr.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all' || trimmed === '*') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pageSet = new Set<number>();
  const tokens = trimmed.split(/[,，;\s]+/).filter(Boolean);

  for (const tok of tokens) {
    const rangeMatch = tok.match(/^(\d+)\s*[-~–]\s*(\d+)$/);
    if (rangeMatch) {
      let a = Math.max(1, Math.min(totalPages, Number(rangeMatch[1])));
      let b = Math.max(1, Math.min(totalPages, Number(rangeMatch[2])));
      if (a > b) [a, b] = [b, a];
      for (let p = a; p <= b; p++) {
        pageSet.add(p);
      }
      continue;
    }

    if (/^\d+$/.test(tok)) {
      const p = Math.max(1, Math.min(totalPages, Number(tok)));
      pageSet.add(p);
    }
  }

  if (pageSet.size === 0) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  return Array.from(pageSet).sort((a, b) => a - b);
}

function isCjkChar(ch: string): boolean {
  return /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch);
}

function joinLineTokens(prev: string, next: string): string {
  if (!prev) return next;
  if (!next) return prev;
  const lastCh = prev[prev.length - 1];
  const firstCh = next[0];
  if (isCjkChar(lastCh) && isCjkChar(firstCh)) {
    return `${prev}${next}`;
  }
  return `${prev} ${next}`;
}

export function groupPdfTextItemsToBlocks(items: PdfTextItemLike[]): ExtractedDocBlock[] {
  const valid = items.filter((it) => it.str.replace(/\u00a0/g, ' ').trim().length > 0);
  if (valid.length === 0) return [];

  // Compute median font size for heading detection
  const sizes = valid
    .map((it) => it.fontSize || it.height || 11)
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  const medianSize = sizes.length > 0 ? sizes[Math.floor(sizes.length / 2)] : 11;

  // Group into visual lines by Y coordinate (PDF Y grows upwards)
  const sortedByY = [...valid].sort((a, b) => b.y - a.y || a.x - b.x);
  interface LineBucket {
    y: number;
    avgSize: number;
    items: PdfTextItemLike[];
  }
  const lines: LineBucket[] = [];

  for (const item of sortedByY) {
    const itemSize = item.fontSize || item.height || medianSize;
    const tol = Math.max(3, itemSize * 0.48);
    let targetLine: LineBucket | null = null;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (Math.abs(lines[i].y - item.y) <= tol) {
        targetLine = lines[i];
        break;
      }
      if (lines[i].y - item.y > tol * 2) break;
    }

    if (targetLine) {
      targetLine.items.push(item);
      const count = targetLine.items.length;
      targetLine.avgSize = (targetLine.avgSize * (count - 1) + itemSize) / count;
    } else {
      lines.push({ y: item.y, avgSize: itemSize, items: [item] });
    }
  }

  // Reconstruct text for each line ordered left-to-right
  const formattedLines = lines
    .map((line) => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEndX = -Infinity;
      for (const it of line.items) {
        const piece = it.str.replace(/\u00a0/g, ' ').trim();
        if (!piece) continue;
        if (!text) {
          text = piece;
        } else {
          const gap = it.x - prevEndX;
          const sz = it.fontSize || line.avgSize || 11;
          if (gap > sz * 0.9) {
            text += `  ${piece}`;
          } else if (gap > sz * 0.16) {
            text += ` ${piece}`;
          } else {
            text += piece;
          }
        }
        prevEndX = Math.max(prevEndX, it.x + (it.width || piece.length * (it.fontSize || 10) * 0.5));
      }
      return {
        y: line.y,
        fontSize: line.avgSize,
        text: text.trim(),
      };
    })
    .filter((l) => l.text.length > 0);

  // Merge consecutive paragraph lines unless vertical gap or heading threshold breaks them
  const blocks: ExtractedDocBlock[] = [];
  let currentPara: { text: string; lastY: number; fontSize: number } | null = null;

  const flushPara = () => {
    if (currentPara && currentPara.text.trim()) {
      blocks.push({ type: 'paragraph', text: currentPara.text.trim() });
    }
    currentPara = null;
  };

  for (const line of formattedLines) {
    const isH1 = line.fontSize >= medianSize * 1.45 && line.text.length <= 120;
    const isH2 = !isH1 && line.fontSize >= medianSize * 1.2 && line.text.length <= 120;

    if (isH1 || isH2) {
      flushPara();
      blocks.push({ type: isH1 ? 'heading1' : 'heading2', text: line.text });
      continue;
    }

    if (!currentPara) {
      currentPara = { text: line.text, lastY: line.y, fontSize: line.fontSize };
      continue;
    }

    const vGap = currentPara.lastY - line.y;
    const maxLineSpacing = Math.max(line.fontSize, currentPara.fontSize) * 1.65;

    if (vGap > maxLineSpacing || vGap < 0) {
      flushPara();
      currentPara = { text: line.text, lastY: line.y, fontSize: line.fontSize };
    } else {
      currentPara.text = joinLineTokens(currentPara.text, line.text);
      currentPara.lastY = line.y;
      currentPara.fontSize = (currentPara.fontSize + line.fontSize) / 2;
    }
  }

  flushPara();
  return blocks;
}

async function packDocxToUint8Array(doc: Document): Promise<Uint8Array> {
  const b64 = await Packer.toBase64String(doc);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function buildDocxFromPages(
  pages: ExtractedPdfPage[],
  options: {
    title?: string;
    insertPageBreaks: boolean;
    includePageNumbers: boolean;
  },
): Promise<Uint8Array> {
  const children: Paragraph[] = [];

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0 && options.insertPageBreaks) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    if (page.blocks.length === 0) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[Page ${page.pageNumber}: no selectable text detected — likely a scanned page. Try High-Fidelity Layout mode.]`,
              italics: true,
              color: '64748B',
            }),
          ],
          spacing: { after: 160 },
        }),
      );
      return;
    }

    for (const block of page.blocks) {
      if (block.type === 'heading1') {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 220, after: 120 },
            children: [
              new TextRun({
                text: block.text,
                bold: true,
                size: 32, // 16pt
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
        );
      } else if (block.type === 'heading2') {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 180, after: 100 },
            children: [
              new TextRun({
                text: block.text,
                bold: true,
                size: 26, // 13pt
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
        );
      } else {
        children.push(
          new Paragraph({
            spacing: { after: 140, line: 300 },
            children: [
              new TextRun({
                text: block.text,
                size: 22, // 11pt
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
        );
      }
    }
  });

  if (children.length === 0) {
    children.push(new Paragraph({ text: '' }));
  }

  const footers = options.includePageNumbers
    ? {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: 'Page ', size: 18, color: '64748B' }),
                new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '64748B' }),
                new TextRun({ text: ' / ', size: 18, color: '64748B' }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: '64748B' }),
              ],
            }),
          ],
        }),
      }
    : undefined;

  const doc = new Document({
    title: options.title || 'Converted from PDF',
    creator: 'EmbedBox DocConverter',
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 }, // ~2cm
          },
        },
        footers,
        children,
      },
    ],
  });

  return packDocxToUint8Array(doc);
}

export async function buildDocxFromPageImages(
  pages: RenderedPageImage[],
  options: { title?: string } = {},
): Promise<Uint8Array> {
  const sections = pages.map((p) => {
    const isLandscape = p.widthPx > p.heightPx;
    // Target Word content box in pixels at 96 DPI (leaving ~4.2mm margin)
    const maxWidthPx = isLandscape ? 1050 : 730;
    const maxHeightPx = isLandscape ? 730 : 1050;
    const scale = Math.min(maxWidthPx / p.widthPx, maxHeightPx / p.heightPx, 1);
    const targetW = Math.max(100, Math.round(p.widthPx * scale));
    const targetH = Math.max(100, Math.round(p.heightPx * scale));

    return {
      properties: {
        page: {
          size: {
            orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
          },
          margin: { top: 240, right: 240, bottom: 240, left: 240 },
        },
      },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              data: p.imageBytes,
              transformation: {
                width: targetW,
                height: targetH,
              },
            }),
          ],
        }),
      ],
    };
  });

  const doc = new Document({
    title: options.title || 'High-Fidelity PDF to Word',
    creator: 'EmbedBox DocConverter',
    sections: sections.length > 0 ? sections : [{ children: [new Paragraph({ text: '' })] }],
  });

  return packDocxToUint8Array(doc);
}

export async function buildPdfFromPageImages(
  pages: RenderedPageImage[],
  options: { title?: string } = {},
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  if (options.title) {
    pdfDoc.setTitle(options.title);
  }
  pdfDoc.setCreator('EmbedBox DocConverter');

  for (const pageImg of pages) {
    const embedded =
      pageImg.mimeType === 'image/png'
        ? await pdfDoc.embedPng(pageImg.imageBytes)
        : await pdfDoc.embedJpg(pageImg.imageBytes);

    // Normalize width around A4 (595.28 pt) while preserving exact aspect ratio
    const isLandscape = pageImg.widthPx > pageImg.heightPx;
    const targetWidthPt = isLandscape ? 841.89 : 595.28;
    const targetHeightPt = (pageImg.heightPx / Math.max(1, pageImg.widthPx)) * targetWidthPt;

    const page = pdfDoc.addPage([targetWidthPt, targetHeightPt]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: targetWidthPt,
      height: targetHeightPt,
    });
  }

  return pdfDoc.save();
}

export async function createSampleDocx(): Promise<Uint8Array> {
  const doc = new Document({
    title: 'EmbedBox_Word_to_PDF_Sample',
    creator: 'EmbedBox',
    sections: [
      {
        properties: {
          page: { margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: 'Vehicle Controller Hardware Interface Specification (Sample)',
                bold: true,
                size: 34,
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160, line: 320 },
            children: [
              new TextRun({
                text: 'This document is generated locally by the EmbedBox Document Converter to demonstrate browser-side Word (.docx) preview, table layout rendering, and high-DPI PDF export without uploading any data to a server.',
                size: 22,
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 160, after: 120 },
            children: [
              new TextRun({
                text: '1. Core Bus & Electrical Parameters',
                bold: true,
                size: 26,
                font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' },
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Interface Item', bold: true })] })] }),
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Typical Spec', bold: true })] })] }),
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Notes', bold: true })] })] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('CAN-FD Nominal / Data Bitrate')] }),
                  new TableCell({ children: [new Paragraph('500 kbps / 2 Mbps')] }),
                  new TableCell({ children: [new Paragraph('Supports 64-byte extended data frames')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Supply Voltage Range')] }),
                  new TableCell({ children: [new Paragraph('9 V - 32 V DC')] }),
                  new TableCell({ children: [new Paragraph('Compatible with 12V passenger and 24V commercial vehicles')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return packDocxToUint8Array(doc);
}

export async function createSamplePdf(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const page1 = pdfDoc.addPage([595.28, 841.89]);
  page1.drawText('EmbedBox MCU Interface Specification', {
    x: 56,
    y: 770,
    size: 20,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText('1. System Clock & Power Architecture', {
    x: 56,
    y: 726,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.35, 0.28),
  });
  page1.drawText(
    'The STM32H743 microcontroller operates up to 480 MHz with dual-bank flash',
    { x: 56, y: 700, size: 11, font: fontRegular, color: rgb(0.2, 0.25, 0.33) },
  );
  page1.drawText(
    'and hardware FPU/DSP extensions for real-time automotive CAN-FD control.',
    { x: 56, y: 684, size: 11, font: fontRegular, color: rgb(0.2, 0.25, 0.33) },
  );
  page1.drawText('2. Communication Peripherals', {
    x: 56,
    y: 642,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.35, 0.28),
  });
  page1.drawText(
    'FDCAN1 runs at 500 kbps nominal / 2 Mbps data phase with hardware CRC.',
    { x: 56, y: 616, size: 11, font: fontRegular, color: rgb(0.2, 0.25, 0.33) },
  );

  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawText('3. Bootloader & OTA Diagnostics', {
    x: 56,
    y: 770,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.35, 0.28),
  });
  page2.drawText(
    'UDS ISO 14229 diagnostic services (0x10, 0x22, 0x2E, 0x34, 0x36, 0x37)',
    { x: 56, y: 742, size: 11, font: fontRegular, color: rgb(0.2, 0.25, 0.33) },
  );
  page2.drawText(
    'are verified locally before committing the active application bank.',
    { x: 56, y: 726, size: 11, font: fontRegular, color: rgb(0.2, 0.25, 0.33) },
  );

  return pdfDoc.save();
}
