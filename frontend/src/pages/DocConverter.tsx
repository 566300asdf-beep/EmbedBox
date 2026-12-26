/// <reference types="vite/client" />
import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import { renderAsync } from 'docx-preview';
import html2canvas from 'html2canvas';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Printer,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ExtractedPdfPage,
  RenderedPageImage,
  buildDocxFromPageImages,
  buildDocxFromPages,
  buildPdfFromPageImages,
  createSampleDocx,
  createSamplePdf,
  formatFileSize,
  groupPdfTextItemsToBlocks,
  isLegacyDocFile,
  parsePageRange,
  replaceFileExtension,
} from '../utils/docConverter';
import { SyncPresetBar } from '../components/SyncPresetBar';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type ConvertDirection = 'pdf-to-word' | 'word-to-pdf';
type PdfToWordMode = 'editable' | 'layout';
type ExportScale = 1.5 | 2 | 2.5;
type PdfImageFormat = 'jpeg' | 'png';

interface DocConvertPreferences {
  direction: ConvertDirection;
  pdfToWordMode: PdfToWordMode;
  insertPageBreaks: boolean;
  includePageNumbers: boolean;
  layoutScale: ExportScale;
  wordPdfScale: ExportScale;
  wordPdfFormat: PdfImageFormat;
}

function downloadUint8Array(bytes: Uint8Array, filename: string, mimeType: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mimeType, quality),
  );
  if (!blob) throw new Error('Failed to export canvas image');
  return new Uint8Array(await blob.arrayBuffer());
}

export const DocConverter: React.FC = () => {
  const [direction, setDirection] = useState<ConvertDirection>('pdf-to-word');

  // Shared conversion options (synced as preset)
  const [pdfToWordMode, setPdfToWordMode] = useState<PdfToWordMode>('editable');
  const [insertPageBreaks, setInsertPageBreaks] = useState(true);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [layoutScale, setLayoutScale] = useState<ExportScale>(2);
  const [wordPdfScale, setWordPdfScale] = useState<ExportScale>(2);
  const [wordPdfFormat, setWordPdfFormat] = useState<PdfImageFormat>('jpeg');

  // PDF -> Word state
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [pdfPageRange, setPdfPageRange] = useState('');
  const [pdfPreviewText, setPdfPreviewText] = useState('');
  const [pdfThumbUrl, setPdfThumbUrl] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfResult, setPdfResult] = useState<{ bytes: Uint8Array; filename: string } | null>(null);

  // Word -> PDF state
  const [docxFileName, setDocxFileName] = useState('');
  const [docxBytes, setDocxBytes] = useState<Uint8Array | null>(null);
  const [docxPageCount, setDocxPageCount] = useState(0);
  const [docxBusy, setDocxBusy] = useState(false);
  const [docxProgress, setDocxProgress] = useState('');
  const [docxError, setDocxError] = useState<string | null>(null);
  const [docxPdfResult, setDocxPdfResult] = useState<{ bytes: Uint8Array; filename: string } | null>(
    null,
  );
  const docxPreviewRef = useRef<HTMLDivElement>(null);

  const openPdfDocument = async (raw: Uint8Array) => {
    const task = pdfjsLib.getDocument({
      data: raw.slice(0),
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
    });
    return task.promise;
  };

  const loadPdfBuffer = async (bytes: Uint8Array, name: string) => {
    setPdfError(null);
    setPdfResult(null);
    setPdfBusy(true);
    setPdfProgress('Parsing PDF document structure...');
    try {
      const pdfDoc = await openPdfDocument(bytes);
      setPdfFileName(name);
      setPdfBytes(bytes);
      setPdfTotalPages(pdfDoc.numPages);
      setPdfPageRange('');

      // Render page 1 thumbnail + extract page 1 text preview
      const page1 = await pdfDoc.getPage(1);
      const viewport = page1.getViewport({ scale: 0.9 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page1.render({ canvasContext: ctx, viewport }).promise;
      setPdfThumbUrl(canvas.toDataURL('image/png'));

      const textContent = await page1.getTextContent();
      const items = textContent.items
        .filter((it): it is typeof it & { str: string; transform: number[]; width: number; height: number } =>
          'str' in it,
        )
        .map((it) => ({
          str: it.str,
          x: it.transform[4] || 0,
          y: it.transform[5] || 0,
          width: it.width || 0,
          height: it.height || 0,
          fontSize: Math.hypot(it.transform[0] || 0, it.transform[1] || 0) || it.height || 11,
        }));
      const blocks = groupPdfTextItemsToBlocks(items);
      const preview = blocks.map((b) => b.text).join('\n\n');
      setPdfPreviewText(
        preview || '(No embedded vector text found on Page 1. For scanned PDFs, use High-Fidelity Layout mode.)',
      );
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Failed to parse PDF — ensure the file is valid and unencrypted.');
      setPdfBytes(null);
      setPdfTotalPages(0);
      setPdfThumbUrl(null);
    } finally {
      setPdfBusy(false);
      setPdfProgress('');
    }
  };

  const handlePdfFileSelect = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setPdfError('Please select a valid .pdf file.');
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    await loadPdfBuffer(buf, file.name);
  };

  const handleLoadSamplePdf = async () => {
    const sample = await createSamplePdf();
    await loadPdfBuffer(sample, 'EmbedBox_MCU_Spec_Sample.pdf');
  };

  const handleConvertPdfToWord = async () => {
    if (!pdfBytes || pdfTotalPages <= 0) return;
    setPdfError(null);
    setPdfBusy(true);
    setPdfResult(null);

    try {
      const pdfDoc = await openPdfDocument(pdfBytes);
      const targetPages = parsePageRange(pdfPageRange, pdfDoc.numPages);
      const outName = replaceFileExtension(pdfFileName || 'document.pdf', '.docx');

      if (pdfToWordMode === 'editable') {
        const extractedPages: ExtractedPdfPage[] = [];
        for (let i = 0; i < targetPages.length; i++) {
          const pNum = targetPages[i];
          setPdfProgress(`Extracting text from page ${pNum} (${i + 1}/${targetPages.length})...`);
          const page = await pdfDoc.getPage(pNum);
          const tc = await page.getTextContent();
          const items = tc.items
            .filter(
              (it): it is typeof it & { str: string; transform: number[]; width: number; height: number } =>
                'str' in it,
            )
            .map((it) => ({
              str: it.str,
              x: it.transform[4] || 0,
              y: it.transform[5] || 0,
              width: it.width || 0,
              height: it.height || 0,
              fontSize: Math.hypot(it.transform[0] || 0, it.transform[1] || 0) || it.height || 11,
            }));
          const blocks = groupPdfTextItemsToBlocks(items);
          extractedPages.push({
            pageNumber: pNum,
            blocks,
            plainText: blocks.map((b) => b.text).join('\n'),
          });
        }

        setPdfProgress('Packaging editable Word (.docx)...');
        const outBytes = await buildDocxFromPages(extractedPages, {
          title: pdfFileName,
          insertPageBreaks,
          includePageNumbers,
        });
        setPdfResult({ bytes: outBytes, filename: outName });
        downloadUint8Array(
          outBytes,
          outName,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
      } else {
        const renderedPages: RenderedPageImage[] = [];
        for (let i = 0; i < targetPages.length; i++) {
          const pNum = targetPages[i];
          setPdfProgress(`Rendering page ${pNum} at high DPI (${i + 1}/${targetPages.length})...`);
          const page = await pdfDoc.getPage(pNum);
          const viewport = page.getViewport({ scale: layoutScale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          const imageBytes = await canvasToBytes(canvas, 'image/png', 1);
          renderedPages.push({
            pageNumber: pNum,
            imageBytes,
            mimeType: 'image/png',
            widthPx: canvas.width,
            heightPx: canvas.height,
          });
        }

        setPdfProgress('Writing high-fidelity Word (.docx)...');
        const outBytes = await buildDocxFromPageImages(renderedPages, { title: pdfFileName });
        setPdfResult({ bytes: outBytes, filename: outName });
        downloadUint8Array(
          outBytes,
          outName,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
      }
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'PDF to Word conversion failed');
    } finally {
      setPdfBusy(false);
      setPdfProgress('');
    }
  };

  // Render Word (.docx) preview whenever docxBytes updates and word-to-pdf tab is active
  useEffect(() => {
    if (direction !== 'word-to-pdf' || !docxBytes || !docxPreviewRef.current) return;
    let cancelled = false;
    const container = docxPreviewRef.current;
    container.innerHTML = '';

    renderAsync(docxBytes.slice(0).buffer, container, undefined, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      useBase64URL: true,
    })
      .then(() => {
        if (cancelled) return;
        const sections = container.querySelectorAll('section.docx');
        setDocxPageCount(sections.length || 1);
      })
      .catch((err) => {
        if (cancelled) return;
        setDocxError(err instanceof Error ? err.message : 'Failed to render Word document preview');
      });

    return () => {
      cancelled = true;
    };
  }, [direction, docxBytes]);

  const loadDocxBuffer = (bytes: Uint8Array, name: string) => {
    setDocxError(null);
    setDocxPdfResult(null);
    setDocxFileName(name);
    setDocxBytes(bytes);
  };

  const handleDocxFileSelect = async (file: File | undefined) => {
    if (!file) return;
    if (isLegacyDocFile(file.name)) {
      setDocxError(
        'Legacy binary .doc format detected. The browser engine only supports OOXML (.docx). Please save as .docx first.',
      );
      return;
    }
    if (!/\.docx$/i.test(file.name)) {
      setDocxError('Please select a valid .docx file.');
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    loadDocxBuffer(buf, file.name);
  };

  const handleLoadSampleDocx = async () => {
    const sample = await createSampleDocx();
    loadDocxBuffer(sample, 'Vehicle_Controller_Interface_Spec_Sample.docx');
  };

  const handleExportWordToPdf = async () => {
    const container = docxPreviewRef.current;
    if (!container || !docxBytes) return;
    setDocxError(null);
    setDocxBusy(true);
    setDocxPdfResult(null);

    try {
      const sections = Array.from(container.querySelectorAll<HTMLElement>('section.docx'));
      const targets = sections.length > 0 ? sections : [container];
      const mimeType = wordPdfFormat === 'png' ? 'image/png' : 'image/jpeg';
      const pageImages: RenderedPageImage[] = [];

      for (let i = 0; i < targets.length; i++) {
        setDocxProgress(`Rendering page ${i + 1} / ${targets.length} to PDF image...`);
        const el = targets[i];
        const canvas = await html2canvas(el, {
          scale: wordPdfScale,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
        });
        const imageBytes = await canvasToBytes(canvas, mimeType, 0.92);
        pageImages.push({
          pageNumber: i + 1,
          imageBytes,
          mimeType,
          widthPx: canvas.width,
          heightPx: canvas.height,
        });
      }

      setDocxProgress('Building .pdf file...');
      const pdfOut = await buildPdfFromPageImages(pageImages, { title: docxFileName });
      const outName = replaceFileExtension(docxFileName || 'document.docx', '.pdf');
      setDocxPdfResult({ bytes: pdfOut, filename: outName });
      downloadUint8Array(pdfOut, outName, 'application/pdf');
    } catch (err) {
      setDocxError(err instanceof Error ? err.message : 'Word to PDF export failed');
    } finally {
      setDocxBusy(false);
      setDocxProgress('');
    }
  };

  const handleNativeVectorPrintPdf = () => {
    const container = docxPreviewRef.current;
    if (!container || !docxBytes) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }

    const styles = Array.from(container.querySelectorAll('style'))
      .map((s) => s.outerHTML)
      .join('\n');

    doc.open();
    doc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${replaceFileExtension(docxFileName || 'document', '')}</title>
${styles}
<style>
  @page { margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; }
  .docx-wrapper { background: #ffffff !important; padding: 0 !important; }
  section.docx { box-shadow: none !important; margin: 0 auto !important; page-break-after: always; }
  section.docx:last-child { page-break-after: auto; }
</style>
</head>
<body>${container.innerHTML}</body>
</html>`);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 2000);
    }, 300);
  };

  return (
    <div className="space-y-5">
      <SyncPresetBar<DocConvertPreferences>
        toolId="doc-convert"
        defaultSaveName="DocConvert Default Options"
        getCurrentPayload={() => ({
          direction,
          pdfToWordMode,
          insertPageBreaks,
          includePageNumbers,
          layoutScale,
          wordPdfScale,
          wordPdfFormat,
        })}
        onApplyPreset={(p) => {
          if (p.direction) setDirection(p.direction);
          if (p.pdfToWordMode) setPdfToWordMode(p.pdfToWordMode);
          if (p.insertPageBreaks !== undefined) setInsertPageBreaks(p.insertPageBreaks);
          if (p.includePageNumbers !== undefined) setIncludePageNumbers(p.includePageNumbers);
          if (p.layoutScale) setLayoutScale(p.layoutScale);
          if (p.wordPdfScale) setWordPdfScale(p.wordPdfScale);
          if (p.wordPdfFormat) setWordPdfFormat(p.wordPdfFormat);
        }}
      />

      {/* Privacy Banner + Direction Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 gap-2.5 max-w-xl w-full">
          <button
            type="button"
            onClick={() => setDirection('pdf-to-word')}
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left transition-all ${
              direction === 'pdf-to-word'
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 shadow-sm'
                : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border hover:border-emerald-500/40'
            }`}
          >
            <FileText className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-semibold">PDF → Word (.docx)</div>
              <div className="text-[11px] text-slate-500">Editable Text &amp; High-Fidelity Layout</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDirection('word-to-pdf')}
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left transition-all ${
              direction === 'word-to-pdf'
                ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-700 dark:text-cyan-300 shadow-sm'
                : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border hover:border-cyan-500/40'
            }`}
          >
            <ArrowLeftRight className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-xs font-semibold">Word (.docx) → PDF</div>
              <div className="text-[11px] text-slate-500">WYSIWYG Image &amp; Vector Print Export</div>
            </div>
          </button>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>100% In-Browser Processing · Zero Server Uploads</span>
        </div>
      </div>

      {/* ========================================== */}
      {/* DIRECTION 1: PDF -> WORD (.docx)           */}
      {/* ========================================== */}
      {direction === 'pdf-to-word' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left Controls */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-lab-border hover:border-emerald-500/70 bg-slate-50 dark:bg-lab-bg text-xs font-medium transition-colors">
                  <Upload className="w-4 h-4 text-emerald-500" />
                  <span>{pdfFileName ? `Selected: ${pdfFileName}` : 'Choose or drop a .pdf file'}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => handlePdfFileSelect(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadSamplePdf}
                  className="px-3 py-3.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-cyan-500/60 text-xs inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-cyan-500" />
                  Sample PDF
                </button>
              </div>

              {pdfBytes && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border text-xs font-mono">
                  <span className="truncate max-w-[210px]">{pdfFileName}</span>
                  <span className="text-emerald-500">
                    {pdfTotalPages} page{pdfTotalPages === 1 ? '' : 's'} · {formatFileSize(pdfBytes.length)}
                  </span>
                </div>
              )}

              {/* Mode Cards */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Conversion Mode
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPdfToWordMode('editable')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      pdfToWordMode === 'editable'
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-lab-bg border-slate-200 dark:border-lab-border'
                    }`}
                  >
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      Editable Text Mode
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Detects headings &amp; paragraphs to create editable Word text
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPdfToWordMode('layout')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      pdfToWordMode === 'layout'
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-700 dark:text-cyan-300'
                        : 'bg-slate-50 dark:bg-lab-bg border-slate-200 dark:border-lab-border'
                    }`}
                  >
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      High-Fidelity Layout
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Best for scans, datasheets &amp; complex tables — preserves exact visual layout
                    </p>
                  </button>
                </div>
              </div>

              {/* Options */}
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Page Range (leave blank for all, e.g. 1-3, 5)
                  </label>
                  <input
                    type="text"
                    value={pdfPageRange}
                    onChange={(e) => setPdfPageRange(e.target.value)}
                    placeholder={pdfTotalPages > 0 ? `All pages (1-${pdfTotalPages})` : 'All pages'}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                  />
                </div>

                {pdfToWordMode === 'editable' ? (
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={insertPageBreaks}
                        onChange={(e) => setInsertPageBreaks(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Insert page breaks</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includePageNumbers}
                        onChange={(e) => setIncludePageNumbers(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Include footer page numbers</span>
                    </label>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Render Scale</label>
                    <select
                      value={layoutScale}
                      onChange={(e) => setLayoutScale(Number(e.target.value) as ExportScale)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                    >
                      <option value={1.5}>1.5× Standard (smallest size, fastest)</option>
                      <option value={2}>2.0× High DPI (recommended for text/diagrams)</option>
                      <option value={2.5}>2.5× Ultra Print (best for dense schematics)</option>
                    </select>
                  </div>
                )}
              </div>

              {pdfError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pdfError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!pdfBytes || pdfBusy}
                onClick={handleConvertPdfToWord}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{pdfBusy ? pdfProgress || 'Converting...' : 'Convert to Word (.docx) & Download'}</span>
              </button>

              {pdfResult && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Generated {pdfResult.filename} ({formatFileSize(pdfResult.bytes.length)})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadUint8Array(
                        pdfResult.bytes,
                        pdfResult.filename,
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      )
                    }
                    className="font-semibold underline shrink-0 ml-2"
                  >
                    Download Again
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Preview Stage */}
          <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">PDF Page 1 Preview &amp; Extracted Text Check</h3>
              <span className="text-[11px] font-mono text-slate-400">
                Offline CJK CMap Ready
              </span>
            </div>

            {!pdfBytes ? (
              <div className="min-h-[360px] rounded-xl border border-dashed border-slate-200 dark:border-lab-border flex flex-col items-center justify-center text-xs text-slate-400 gap-2 p-6 text-center">
                <FileText className="w-8 h-8 text-slate-500/60" />
                <span>Upload any PDF document or click &ldquo;Sample PDF&rdquo; on the left to test</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5 rounded-xl bg-slate-100 dark:bg-lab-bg border border-slate-200 dark:border-lab-border p-3 flex items-center justify-center">
                  {pdfThumbUrl && (
                    <img
                      src={pdfThumbUrl}
                      alt="PDF Page 1 Preview"
                      className="max-h-[380px] rounded shadow-md border border-slate-300"
                    />
                  )}
                </div>
                <div className="md:col-span-7 flex flex-col">
                  <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                    Page 1 Extracted Text Preview:
                  </div>
                  <pre className="flex-1 max-h-[360px] overflow-auto p-3.5 rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border text-xs leading-relaxed whitespace-pre-wrap font-sans">
                    {pdfPreviewText}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* DIRECTION 2: WORD (.docx) -> PDF           */}
      {/* ========================================== */}
      {direction === 'word-to-pdf' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left Controls */}
          <div className="xl:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-lab-border hover:border-cyan-500/70 bg-slate-50 dark:bg-lab-bg text-xs font-medium transition-colors">
                  <Upload className="w-4 h-4 text-cyan-500" />
                  <span>{docxFileName ? `Selected: ${docxFileName}` : 'Choose or drop a .docx file'}</span>
                  <input
                    type="file"
                    accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) => handleDocxFileSelect(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleLoadSampleDocx}
                  className="px-3 py-3.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/60 text-xs inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-emerald-500" />
                  Sample Word
                </button>
              </div>

              {docxBytes && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border text-xs font-mono">
                  <span className="truncate max-w-[180px]">{docxFileName}</span>
                  <span className="text-cyan-500">
                    {docxPageCount} page{docxPageCount === 1 ? '' : 's'} · {formatFileSize(docxBytes.length)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Export DPI Scale</label>
                  <select
                    value={wordPdfScale}
                    onChange={(e) => setWordPdfScale(Number(e.target.value) as ExportScale)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                  >
                    <option value={1.5}>1.5× Standard</option>
                    <option value={2}>2.0× High DPI</option>
                    <option value={2.5}>2.5× Ultra Sharp</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Image Format</label>
                  <select
                    value={wordPdfFormat}
                    onChange={(e) => setWordPdfFormat(e.target.value as PdfImageFormat)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                  >
                    <option value="jpeg">JPEG (Smaller)</option>
                    <option value="png">PNG (Lossless)</option>
                  </select>
                </div>
              </div>

              {docxError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{docxError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={!docxBytes || docxBusy}
                  onClick={handleExportWordToPdf}
                  className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{docxBusy ? docxProgress || 'Exporting...' : 'Export .pdf File'}</span>
                </button>

                <button
                  type="button"
                  disabled={!docxBytes || docxBusy}
                  onClick={handleNativeVectorPrintPdf}
                  className="w-full py-2 rounded-xl border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card disabled:opacity-40 text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Native Vector Print to PDF (Selectable Text)</span>
                </button>
              </div>

              {docxPdfResult && (
                <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-700 dark:text-cyan-300">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Generated {docxPdfResult.filename} ({formatFileSize(docxPdfResult.bytes.length)})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadUint8Array(
                        docxPdfResult.bytes,
                        docxPdfResult.filename,
                        'application/pdf',
                      )
                    }
                    className="font-semibold underline shrink-0 ml-2"
                  >
                    Download Again
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Live White-Paper Docx Stage */}
          <div className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-lab-border flex items-center justify-between text-xs">
              <span className="font-semibold">Live Word Document Preview</span>
              <span className="font-mono text-slate-400">
                {docxBytes ? `${docxPageCount} page${docxPageCount === 1 ? '' : 's'} rendered` : 'Waiting for .docx'}
              </span>
            </div>

            <div className="flex-1 min-h-[460px] max-h-[680px] overflow-auto bg-slate-200/90 text-slate-900 p-4">
              {!docxBytes ? (
                <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-xs text-slate-500 gap-2">
                  <FileText className="w-8 h-8 text-slate-400" />
                  <span>Upload a .docx file or click &ldquo;Sample Word&rdquo; to preview and export PDF</span>
                </div>
              ) : (
                <div ref={docxPreviewRef} className="docx-preview-host" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocConverter;
