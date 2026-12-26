import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildDocxFromPageImages,
  buildDocxFromPages,
  buildPdfFromPageImages,
  createSampleDocx,
  createSamplePdf,
  groupPdfTextItemsToBlocks,
  parsePageRange,
} from '../docConverter';

// 1x1 white PNG bytes for image-embedding tests
const TINY_PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xff, 0xff, 0x3f,
  0x00, 0x05, 0xfe, 0x02, 0xfe, 0xdc, 0xcc, 0x59, 0xe7, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('PDF <-> Word Document Converter Engine', () => {
  it('parses page range strings accurately (empty, all, ranges, reversed, out-of-bounds)', () => {
    expect(parsePageRange('', 4)).toEqual([1, 2, 3, 4]);
    expect(parsePageRange('all', 3)).toEqual([1, 2, 3]);
    expect(parsePageRange('1-3, 5, 2', 6)).toEqual([1, 2, 3, 5]);
    expect(parsePageRange('4-2', 5)).toEqual([2, 3, 4]);
    expect(parsePageRange('0-10', 3)).toEqual([1, 2, 3]);
  });

  it('groups PDF text items into headings and flowing paragraphs (CJK + English)', () => {
    const blocks = groupPdfTextItemsToBlocks([
      { str: '硬件架构设计规范', x: 50, y: 760, width: 140, height: 20, fontSize: 20 },
      { str: '1. CAN 总线说明', x: 50, y: 720, width: 110, height: 15, fontSize: 15 },
      { str: '控制器支持', x: 50, y: 690, width: 55, height: 11, fontSize: 11 },
      { str: 'CAN-FD 协议，', x: 108, y: 690, width: 70, height: 11, fontSize: 11 },
      { str: '最高速率可达 5 Mbps。', x: 50, y: 675, width: 120, height: 11, fontSize: 11 },
      { str: '第二段：电源输入范围 9V~32V。', x: 50, y: 640, width: 160, height: 11, fontSize: 11 },
    ]);

    expect(blocks.length).toBe(4);
    expect(blocks[0]).toEqual({ type: 'heading1', text: '硬件架构设计规范' });
    expect(blocks[1]).toEqual({ type: 'heading2', text: '1. CAN 总线说明' });
    expect(blocks[2].type).toBe('paragraph');
    expect(blocks[2].text).toContain('控制器支持 CAN-FD 协议，');
    expect(blocks[2].text).toContain('最高速率可达 5 Mbps。');
    expect(blocks[3]).toEqual({ type: 'paragraph', text: '第二段：电源输入范围 9V~32V。' });
  });

  it('builds a valid editable .docx archive containing Chinese text', async () => {
    const docxBytes = await buildDocxFromPages(
      [
        {
          pageNumber: 1,
          blocks: [
            { type: 'heading1', text: '嵌入式测试报告' },
            { type: 'paragraph', text: 'CRC-16/MODBUS 校验通过，波特率 115200。' },
          ],
          plainText: '嵌入式测试报告\nCRC-16/MODBUS 校验通过，波特率 115200。',
        },
      ],
      { title: 'TestDoc', insertPageBreaks: true, includePageNumbers: true },
    );

    // ZIP magic bytes PK\x03\x04
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    const zip = await JSZip.loadAsync(docxBytes);
    const docXml = await zip.file('word/document.xml')?.async('string');
    expect(docXml).toBeDefined();
    expect(docXml).toContain('嵌入式测试报告');
    expect(docXml).toContain('CRC-16/MODBUS');
  });

  it('builds a high-fidelity image-embedded .docx archive', async () => {
    const docxBytes = await buildDocxFromPageImages(
      [
        {
          pageNumber: 1,
          imageBytes: TINY_PNG_BYTES,
          mimeType: 'image/png',
          widthPx: 800,
          heightPx: 1120,
        },
      ],
      { title: 'ImageMode' },
    );

    const zip = await JSZip.loadAsync(docxBytes);
    const mediaFiles = Object.keys(zip.files).filter(
      (f) => f.startsWith('word/media/') && !zip.files[f].dir,
    );
    expect(mediaFiles.length).toBe(1);
  });

  it('builds a multi-page PDF from page images with matching aspect ratio', async () => {
    const pdfBytes = await buildPdfFromPageImages(
      [
        {
          pageNumber: 1,
          imageBytes: TINY_PNG_BYTES,
          mimeType: 'image/png',
          widthPx: 595,
          heightPx: 842,
        },
        {
          pageNumber: 2,
          imageBytes: TINY_PNG_BYTES,
          mimeType: 'image/png',
          widthPx: 1000,
          heightPx: 500,
        },
      ],
      { title: 'ExportedPDF' },
    );

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
    expect(loaded.getPage(1).getWidth()).toBeCloseTo(841.89, 1);
    expect(loaded.getPage(1).getHeight()).toBeCloseTo(420.945, 1);
  });

  it('creates valid built-in sample .docx and .pdf files', async () => {
    const sampleDocx = await createSampleDocx();
    const zip = await JSZip.loadAsync(sampleDocx);
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Vehicle Controller Hardware Interface Specification');

    const samplePdf = await createSamplePdf();
    const pdf = await PDFDocument.load(samplePdf);
    expect(pdf.getPageCount()).toBe(2);
  });
});
