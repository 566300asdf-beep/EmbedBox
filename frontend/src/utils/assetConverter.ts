// ==========================================
// 1. Image -> Embedded C Array (1-bit OLED / RGB565 LCD)
// ==========================================
export type ImageScanMode =
  | 'mono_horiz_msb'    // Horizontal scan, MSB first (common LCD / LVGL alpha / Adafruit GFX)
  | 'mono_horiz_lsb'    // Horizontal scan, LSB first (u8g2 XBM)
  | 'mono_vert_page'    // Vertical page scan, LSB at top (SSD1306 / SH1106 128x64 OLED GDDRAM)
  | 'rgb565_be'         // RGB565 Big-Endian uint8_t (SPI LCD DMA direct transfer)
  | 'rgb565_le';        // RGB565 Little-Endian uint16_t

export interface ImageConvertOptions {
  width: number;
  height: number;
  mode: ImageScanMode;
  threshold: number;     // 0..255
  invert: boolean;
  dither: boolean;
  varName: string;
}

export interface ImageConvertResult {
  bytes: Uint8Array;
  previewRgba: Uint8ClampedArray;
  cCode: string;
  byteCount: number;
}

export function convertRgbaToEmbeddedAsset(
  rgba: Uint8ClampedArray,
  opts: ImageConvertOptions,
): ImageConvertResult {
  const { width, height, mode, threshold, invert, dither } = opts;
  const safeName = opts.varName.replace(/[^a-zA-Z0-9_]/g, '_') || 'img_asset';
  const previewRgba = new Uint8ClampedArray(width * height * 4);

  if (mode === 'rgb565_be' || mode === 'rgb565_le') {
    const out = new Uint8Array(width * height * 2);
    const words: number[] = [];
    for (let i = 0; i < width * height; i++) {
      const r = rgba[i * 4];
      const g = rgba[i * 4 + 1];
      const b = rgba[i * 4 + 2];
      const r5 = (r >> 3) & 0x1f;
      const g6 = (g >> 2) & 0x3f;
      const b5 = (b >> 3) & 0x1f;
      const rgb565 = (r5 << 11) | (g6 << 5) | b5;
      words.push(rgb565);

      if (mode === 'rgb565_be') {
        out[i * 2] = (rgb565 >> 8) & 0xff;
        out[i * 2 + 1] = rgb565 & 0xff;
      } else {
        out[i * 2] = rgb565 & 0xff;
        out[i * 2 + 1] = (rgb565 >> 8) & 0xff;
      }

      // Quantized preview
      previewRgba[i * 4] = (r5 << 3) | (r5 >> 2);
      previewRgba[i * 4 + 1] = (g6 << 2) | (g6 >> 4);
      previewRgba[i * 4 + 2] = (b5 << 3) | (b5 >> 2);
      previewRgba[i * 4 + 3] = 255;
    }

    const cCode =
      mode === 'rgb565_le'
        ? formatUint16CArray(words, safeName, width, height, 'RGB565 (Little-Endian uint16_t)')
        : formatUint8CArray(out, safeName, `RGB565 Big-Endian (${width}x${height}, SPI DMA Ready)`);

    return { bytes: out, previewRgba, cCode, byteCount: out.length };
  }

  // Monochrome 1-bit conversion
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const a = rgba[i * 4 + 3] / 255;
    // Composite over black background for transparent PNGs
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) * a;
    gray[i] = lum;
  }

  const bits = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const oldVal = gray[idx];
      const isLitRaw = oldVal >= threshold;
      const newVal = isLitRaw ? 255 : 0;
      const err = oldVal - newVal;

      if (dither) {
        if (x + 1 < width) gray[idx + 1] += (err * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) gray[idx + width - 1] += (err * 3) / 16;
          gray[idx + width] += (err * 5) / 16;
          if (x + 1 < width) gray[idx + width + 1] += (err * 1) / 16;
        }
      }

      const pixelOn = invert ? !isLitRaw : isLitRaw;
      bits[idx] = pixelOn ? 1 : 0;

      // OLED cyan-green crisp pixel preview
      previewRgba[idx * 4] = pixelOn ? 16 : 9;
      previewRgba[idx * 4 + 1] = pixelOn ? 235 : 16;
      previewRgba[idx * 4 + 2] = pixelOn ? 168 : 28;
      previewRgba[idx * 4 + 3] = 255;
    }
  }

  const outBytes: number[] = [];
  let modeLabel = '';

  if (mode === 'mono_horiz_msb' || mode === 'mono_horiz_lsb') {
    const bytesPerRow = Math.ceil(width / 8);
    modeLabel =
      mode === 'mono_horiz_msb'
        ? `1-bit Horizontal MSB-First (${width}x${height})`
        : `1-bit Horizontal LSB-First / XBM (${width}x${height})`;
    for (let y = 0; y < height; y++) {
      for (let bx = 0; bx < bytesPerRow; bx++) {
        let byteVal = 0;
        for (let b = 0; b < 8; b++) {
          const x = bx * 8 + b;
          if (x < width && bits[y * width + x]) {
            if (mode === 'mono_horiz_msb') {
              byteVal |= 1 << (7 - b);
            } else {
              byteVal |= 1 << b;
            }
          }
        }
        outBytes.push(byteVal);
      }
    }
  } else {
    // Vertical Page Mode (SSD1306 / OLED): 8 vertical pixels per byte, bit0 = top row
    const pages = Math.ceil(height / 8);
    modeLabel = `1-bit Vertical Page Mode SSD1306/OLED (${width}x${height}, ${pages} pages)`;
    for (let page = 0; page < pages; page++) {
      for (let x = 0; x < width; x++) {
        let byteVal = 0;
        for (let b = 0; b < 8; b++) {
          const y = page * 8 + b;
          if (y < height && bits[y * width + x]) {
            byteVal |= 1 << b;
          }
        }
        outBytes.push(byteVal);
      }
    }
  }

  const bytes = new Uint8Array(outBytes);
  const cCode = formatUint8CArray(bytes, safeName, modeLabel);
  return { bytes, previewRgba, cCode, byteCount: bytes.length };
}

export function formatUint8CArray(
  bytes: Uint8Array,
  varName: string,
  comment: string,
  perRow: number = 16,
): string {
  const safeName = varName.replace(/[^a-zA-Z0-9_]/g, '_') || 'asset_data';
  const rows: string[] = [];
  for (let i = 0; i < bytes.length; i += perRow) {
    const chunk = Array.from(bytes.slice(i, i + perRow))
      .map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`)
      .join(', ');
    rows.push(`    ${chunk}${i + perRow < bytes.length ? ',' : ''}`);
  }
  return `/* ${comment} | Size: ${bytes.length} bytes */
#include <stdint.h>

#define ${safeName.toUpperCase()}_SIZE (${bytes.length}U)

const uint8_t ${safeName}[${bytes.length}] = {
${rows.join('\n')}
};`;
}

function formatUint16CArray(
  words: number[],
  varName: string,
  width: number,
  height: number,
  comment: string,
): string {
  const rows: string[] = [];
  for (let i = 0; i < words.length; i += 12) {
    const chunk = words
      .slice(i, i + 12)
      .map((w) => `0x${w.toString(16).toUpperCase().padStart(4, '0')}`)
      .join(', ');
    rows.push(`    ${chunk}${i + 12 < words.length ? ',' : ''}`);
  }
  return `/* ${comment} | ${width}x${height} (${words.length * 2} bytes) */
#include <stdint.h>

#define ${varName.toUpperCase()}_WIDTH  (${width}U)
#define ${varName.toUpperCase()}_HEIGHT (${height}U)

const uint16_t ${varName}[${words.length}] = {
${rows.join('\n')}
};`;
}

// ==========================================
// 2. Intel HEX <-> Binary Parser & Generator
// ==========================================
export interface ParsedHexResult {
  baseAddress: number;
  endAddress: number;
  bytes: Uint8Array;
  recordCount: number;
  error: string | null;
}

export function parseIntelHex(hexText: string, fillByte: number = 0xff): ParsedHexResult {
  const lines = hexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let extLinearAddr = 0;
  let extSegmentAddr = 0;
  const memMap = new Map<number, number>();
  let minAddr = Infinity;
  let maxAddr = -1;
  let recordCount = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    if (!line.startsWith(':')) {
      return {
        baseAddress: 0,
        endAddress: 0,
        bytes: new Uint8Array(0),
        recordCount,
        error: `Line ${lineIdx + 1}: missing Intel HEX start code ':'`,
      };
    }

    const body = line.slice(1);
    if (body.length < 10 || body.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(body)) {
      return {
        baseAddress: 0,
        endAddress: 0,
        bytes: new Uint8Array(0),
        recordCount,
        error: `Line ${lineIdx + 1}: invalid Intel HEX record syntax`,
      };
    }

    const rawBytes: number[] = [];
    let sum = 0;
    for (let i = 0; i < body.length; i += 2) {
      const val = parseInt(body.slice(i, i + 2), 16);
      rawBytes.push(val);
      sum += val;
    }

    if ((sum & 0xff) !== 0) {
      return {
        baseAddress: 0,
        endAddress: 0,
        bytes: new Uint8Array(0),
        recordCount,
        error: `Line ${lineIdx + 1}: checksum mismatch`,
      };
    }

    const byteCount = rawBytes[0];
    const addr = (rawBytes[1] << 8) | rawBytes[2];
    const recordType = rawBytes[3];
    if (rawBytes.length !== byteCount + 5) {
      return {
        baseAddress: 0,
        endAddress: 0,
        bytes: new Uint8Array(0),
        recordCount,
        error: `Line ${lineIdx + 1}: byte count does not match data length`,
      };
    }

    recordCount++;
    if (recordType === 0x00) {
      // Data record
      const base = extLinearAddr + extSegmentAddr + addr;
      for (let i = 0; i < byteCount; i++) {
        const curAddr = base + i;
        memMap.set(curAddr, rawBytes[4 + i]);
        if (curAddr < minAddr) minAddr = curAddr;
        if (curAddr > maxAddr) maxAddr = curAddr;
      }
    } else if (recordType === 0x01) {
      // EOF
      break;
    } else if (recordType === 0x02 && byteCount === 2) {
      extSegmentAddr = ((rawBytes[4] << 8) | rawBytes[5]) << 4;
      extLinearAddr = 0;
    } else if (recordType === 0x04 && byteCount === 2) {
      extLinearAddr = (((rawBytes[4] << 8) | rawBytes[5]) << 16) >>> 0;
      extSegmentAddr = 0;
    }
  }

  if (maxAddr < minAddr) {
    return {
      baseAddress: 0,
      endAddress: 0,
      bytes: new Uint8Array(0),
      recordCount,
      error: 'No valid data records found in Intel HEX input',
    };
  }

  const totalLen = maxAddr - minAddr + 1;
  if (totalLen > 4 * 1024 * 1024) {
    return {
      baseAddress: minAddr,
      endAddress: maxAddr,
      bytes: new Uint8Array(0),
      recordCount,
      error: `Address span too large (${totalLen} bytes > 4 MB). Check for separate Flash/OptionBytes regions.`,
    };
  }

  const bytes = new Uint8Array(totalLen);
  bytes.fill(fillByte & 0xff);
  for (const [addr, val] of memMap.entries()) {
    bytes[addr - minAddr] = val;
  }

  return {
    baseAddress: minAddr >>> 0,
    endAddress: maxAddr >>> 0,
    bytes,
    recordCount,
    error: null,
  };
}

export function generateIntelHex(
  bytes: Uint8Array,
  baseAddress: number = 0x08000000,
  bytesPerLine: number = 16,
): string {
  const lines: string[] = [];
  let lastUpper16 = -1;

  const makeRecord = (addr16: number, type: number, data: number[]): string => {
    const rec = [data.length, (addr16 >> 8) & 0xff, addr16 & 0xff, type, ...data];
    const sum = rec.reduce((acc, b) => (acc + b) & 0xff, 0);
    const checksum = (0x100 - sum) & 0xff;
    return (
      ':' +
      [...rec, checksum]
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join('')
    );
  };

  for (let offset = 0; offset < bytes.length; offset += bytesPerLine) {
    const absAddr = (baseAddress + offset) >>> 0;
    const upper16 = (absAddr >>> 16) & 0xffff;
    const lower16 = absAddr & 0xffff;

    if (upper16 !== lastUpper16) {
      lines.push(makeRecord(0, 0x04, [(upper16 >> 8) & 0xff, upper16 & 0xff]));
      lastUpper16 = upper16;
    }

    // Don't cross 64KB boundary within a single record
    const remainingInSegment = 0x10000 - lower16;
    const chunkLen = Math.min(bytesPerLine, bytes.length - offset, remainingInSegment);
    const data = Array.from(bytes.slice(offset, offset + chunkLen));
    lines.push(makeRecord(lower16, 0x00, data));

    if (chunkLen < bytesPerLine && offset + chunkLen < bytes.length) {
      offset -= bytesPerLine - chunkLen;
    }
  }

  lines.push(':00000001FF');
  return lines.join('\n');
}

export function formatHexDump(
  bytes: Uint8Array,
  baseAddress: number = 0,
  maxLines: number = 256,
): string {
  const lines: string[] = [];
  const limitBytes = Math.min(bytes.length, maxLines * 16);
  for (let i = 0; i < limitBytes; i += 16) {
    const addr = ((baseAddress + i) >>> 0).toString(16).toUpperCase().padStart(8, '0');
    const slice = bytes.slice(i, i + 16);
    const hexParts: string[] = [];
    let ascii = '';
    for (let j = 0; j < 16; j++) {
      if (j < slice.length) {
        hexParts.push(slice[j].toString(16).toUpperCase().padStart(2, '0'));
        const ch = slice[j];
        ascii += ch >= 0x20 && ch <= 0x7e ? String.fromCharCode(ch) : '.';
      } else {
        hexParts.push('  ');
        ascii += ' ';
      }
      if (j === 7) hexParts.push('');
    }
    lines.push(`${addr}  ${hexParts.join(' ')}  |${ascii}|`);
  }
  if (bytes.length > limitBytes) {
    lines.push(`... (${bytes.length} bytes total; previewing first ${limitBytes} bytes — export includes full data)`);
  }
  return lines.join('\n');
}
