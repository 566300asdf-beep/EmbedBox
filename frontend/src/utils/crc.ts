export type CrcWidth = 8 | 16 | 32;

export interface CrcConfig {
  name: string;
  width: CrcWidth;
  poly: number;
  init: number;
  refIn: boolean;
  refOut: boolean;
  xorOut: number;
  description?: string;
}

export const CRC_PRESETS: CrcConfig[] = [
  {
    name: 'CRC-16/MODBUS',
    width: 16,
    poly: 0x8005,
    init: 0xffff,
    refIn: true,
    refOut: true,
    xorOut: 0x0000,
    description: 'Industrial Modbus RTU standard (typically transmitted LSB first)',
  },
  {
    name: 'CRC-16/CCITT-FALSE',
    width: 16,
    poly: 0x1021,
    init: 0xffff,
    refIn: false,
    refOut: false,
    xorOut: 0x0000,
    description: 'BLE / wireless modules and common embedded custom frames',
  },
  {
    name: 'CRC-16/XMODEM',
    width: 16,
    poly: 0x1021,
    init: 0x0000,
    refIn: false,
    refOut: false,
    xorOut: 0x0000,
    description: 'XMODEM / YMODEM serial bootloader firmware updates',
  },
  {
    name: 'CRC-16/IBM (ARC)',
    width: 16,
    poly: 0x8005,
    init: 0x0000,
    refIn: true,
    refOut: true,
    xorOut: 0x0000,
    description: 'USB / LHA / classic reflected CRC-16',
  },
  {
    name: 'CRC-16/KERMIT',
    width: 16,
    poly: 0x1021,
    init: 0x0000,
    refIn: true,
    refOut: true,
    xorOut: 0x0000,
    description: 'CRC-16/CCITT-TRUE (reflected input and output)',
  },
  {
    name: 'CRC-8',
    width: 8,
    poly: 0x07,
    init: 0x00,
    refIn: false,
    refOut: false,
    xorOut: 0x00,
    description: 'Standard SMBus / I2C PEC CRC-8',
  },
  {
    name: 'CRC-8/MAXIM (1-Wire)',
    width: 8,
    poly: 0x31,
    init: 0x00,
    refIn: true,
    refOut: true,
    xorOut: 0x00,
    description: 'DS18B20 temperature sensors and Dallas 1-Wire bus',
  },
  {
    name: 'CRC-8/SENSIRION',
    width: 8,
    poly: 0x31,
    init: 0xff,
    refIn: false,
    refOut: false,
    xorOut: 0x00,
    description: 'Sensirion SHT30 / SHT40 / SGP30 environmental sensors',
  },
  {
    name: 'CRC-8/ROHC',
    width: 8,
    poly: 0x07,
    init: 0xff,
    refIn: true,
    refOut: true,
    xorOut: 0x00,
    description: 'Robust Header Compression wireless CRC-8',
  },
  {
    name: 'CRC-32 (IEEE 802.3)',
    width: 32,
    poly: 0x04c11db7,
    init: 0xffffffff,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffff,
    description: 'Ethernet / ZIP / PNG / OTA firmware integrity standard',
  },
  {
    name: 'CRC-32/MPEG-2 (STM32 Hardware)',
    width: 32,
    poly: 0x04c11db7,
    init: 0xffffffff,
    refIn: false,
    refOut: false,
    xorOut: 0x00000000,
    description: 'STM32 hardware CRC peripheral default polynomial (non-reflected)',
  },
  {
    name: 'CRC-32C (Castagnoli)',
    width: 32,
    poly: 0x1edc6f41,
    init: 0xffffffff,
    refIn: true,
    refOut: true,
    xorOut: 0xffffffff,
    description: 'iSCSI / ext4 / SCTP / hardware-accelerated CRC-32C',
  },
];

export function reflectBits(val: number, bits: number): number {
  let res = 0;
  let v = val >>> 0;
  for (let i = 0; i < bits; i++) {
    res = ((res << 1) | (v & 1)) >>> 0;
    v >>>= 1;
  }
  return res >>> 0;
}

export function maskForWidth(width: CrcWidth): number {
  if (width === 8) return 0xff;
  if (width === 16) return 0xffff;
  return 0xffffffff;
}

export function computeCrc(bytes: Uint8Array, cfg: CrcConfig): number {
  const mask = maskForWidth(cfg.width);
  const topBit = (1 << (cfg.width - 1)) >>> 0;
  const poly = (cfg.poly & mask) >>> 0;
  let crc = (cfg.init & mask) >>> 0;

  for (let i = 0; i < bytes.length; i++) {
    let b = bytes[i] & 0xff;
    if (cfg.refIn) {
      b = reflectBits(b, 8);
    }
    crc = (crc ^ ((b << (cfg.width - 8)) >>> 0)) >>> 0;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & topBit) !== 0) {
        crc = (((crc << 1) >>> 0) ^ poly) >>> 0;
      } else {
        crc = (crc << 1) >>> 0;
      }
      crc = (crc & mask) >>> 0;
    }
  }

  if (cfg.refOut) {
    crc = reflectBits(crc, cfg.width);
  }
  crc = ((crc ^ (cfg.xorOut & mask)) & mask) >>> 0;
  return crc;
}

export interface ChecksumResults {
  sum8: number;
  twosComp8: number;
  onesComp8: number;
  xor8: number;
  sum16: number;
  fletcher16: number;
}

export function computeChecksums(bytes: Uint8Array): ChecksumResults {
  let sum = 0;
  let xor = 0;
  let f1 = 0;
  let f2 = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    sum += b;
    xor ^= b;
    f1 = (f1 + b) % 255;
    f2 = (f2 + f1) % 255;
  }
  const sum8 = sum & 0xff;
  const twosComp8 = (0x100 - sum8) & 0xff;
  const onesComp8 = (~sum8) & 0xff;
  const sum16 = sum & 0xffff;
  const fletcher16 = ((f2 << 8) | f1) & 0xffff;
  return { sum8, twosComp8, onesComp8, xor8: xor & 0xff, sum16, fletcher16 };
}

export function parseInputData(
  raw: string,
  mode: 'hex' | 'ascii',
): { bytes: Uint8Array; error: string | null } {
  if (mode === 'ascii') {
    const encoder = new TextEncoder();
    return { bytes: encoder.encode(raw), error: null };
  }

  // Hex mode: support "01 03 00 00 00 0A", "0x01, 0x03", "01030000"
  const normalized = raw
    .replace(/0x/gi, ' ')
    .replace(/[,;:\-\r\n\t]+/g, ' ')
    .trim();

  if (!normalized) {
    return { bytes: new Uint8Array(0), error: null };
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const out: number[] = [];

  for (const tok of tokens) {
    if (!/^[0-9a-fA-F]+$/.test(tok)) {
      return { bytes: new Uint8Array(0), error: `Invalid hex token: "${tok}"` };
    }
    if (tok.length <= 2) {
      out.push(parseInt(tok, 16));
    } else {
      if (tok.length % 2 !== 0) {
        return {
          bytes: new Uint8Array(0),
          error: `Odd-length hex segment "${tok}". Pad with a leading 0 or separate bytes with spaces.`,
        };
      }
      for (let i = 0; i < tok.length; i += 2) {
        out.push(parseInt(tok.slice(i, i + 2), 16));
      }
    }
  }

  return { bytes: new Uint8Array(out), error: null };
}

export function formatCrcHex(val: number, width: CrcWidth): string {
  const digits = width / 4;
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(digits, '0');
}

export function generateCrcTable(cfg: CrcConfig): number[] {
  const mask = maskForWidth(cfg.width);
  const topBit = (1 << (cfg.width - 1)) >>> 0;
  const poly = (cfg.poly & mask) >>> 0;
  const table: number[] = [];

  if (cfg.refIn) {
    const rPoly = reflectBits(poly, cfg.width);
    for (let i = 0; i < 256; i++) {
      let crc = i;
      for (let bit = 0; bit < 8; bit++) {
        if ((crc & 1) !== 0) {
          crc = ((crc >>> 1) ^ rPoly) >>> 0;
        } else {
          crc = crc >>> 1;
        }
      }
      table.push((crc & mask) >>> 0);
    }
  } else {
    for (let i = 0; i < 256; i++) {
      let crc = (i << (cfg.width - 8)) >>> 0;
      for (let bit = 0; bit < 8; bit++) {
        if ((crc & topBit) !== 0) {
          crc = (((crc << 1) >>> 0) ^ poly) >>> 0;
        } else {
          crc = (crc << 1) >>> 0;
        }
      }
      table.push((crc & mask) >>> 0);
    }
  }
  return table;
}

export function generateCrcCCode(cfg: CrcConfig, style: 'table' | 'bitwise'): string {
  const cType = cfg.width === 8 ? 'uint8_t' : cfg.width === 16 ? 'uint16_t' : 'uint32_t';
  const suffix = cfg.width === 32 ? 'UL' : 'U';
  const digits = cfg.width / 4;
  const fmt = (n: number) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(digits, '0')}${suffix}`;
  const fnBase =
    cfg.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `crc${cfg.width}_custom`;
  const mask = maskForWidth(cfg.width);
  const poly = (cfg.poly & mask) >>> 0;
  const init = (cfg.init & mask) >>> 0;
  const xorOut = (cfg.xorOut & mask) >>> 0;

  const header = `/*
 * Generated by EmbedBox CRC Calculator
 * Algorithm : ${cfg.name}
 * Width     : ${cfg.width}-bit
 * Poly      : ${fmt(poly)}
 * Init      : ${fmt(init)}
 * RefIn     : ${cfg.refIn ? 'true' : 'false'}
 * RefOut    : ${cfg.refOut ? 'true' : 'false'}
 * XorOut    : ${fmt(xorOut)}
 */
#include <stddef.h>
#include <stdint.h>
`;

  const reflectHelper =
    cfg.refIn !== cfg.refOut
      ? `
static ${cType} reflect_${cfg.width}(${cType} val)
{
    ${cType} res = 0;
    for (int i = 0; i < ${cfg.width}; i++) {
        res = (${cType})((res << 1) | (val & 1${suffix}));
        val >>= 1;
    }
    return res;
}
`
      : '';

  if (style === 'bitwise') {
    if (cfg.refIn) {
      const rPoly = reflectBits(poly, cfg.width);
      const rInit = reflectBits(init, cfg.width);
      const postReflect = !cfg.refOut ? `    crc = reflect_${cfg.width}(crc);\n` : '';
      return `${header}${reflectHelper}
${cType} ${fnBase}_calc(const uint8_t *data, size_t len)
{
    ${cType} crc = ${fmt(rInit)};
    for (size_t i = 0; i < len; i++) {
        crc ^= (${cType})data[i];
        for (uint8_t bit = 0; bit < 8; bit++) {
            if (crc & 1${suffix}) {
                crc = (${cType})((crc >> 1) ^ ${fmt(rPoly)});
            } else {
                crc >>= 1;
            }
        }
    }
${postReflect}    return (${cType})(crc ^ ${fmt(xorOut)});
}`;
    } else {
      const topBit = (1 << (cfg.width - 1)) >>> 0;
      const shiftExpr = cfg.width === 8 ? '(${cType})data[i]' : `((${cType})data[i] << ${cfg.width - 8})`;
      const postReflect = cfg.refOut ? `    crc = reflect_${cfg.width}(crc);\n` : '';
      return `${header}${reflectHelper}
${cType} ${fnBase}_calc(const uint8_t *data, size_t len)
{
    ${cType} crc = ${fmt(init)};
    for (size_t i = 0; i < len; i++) {
        crc ^= ${shiftExpr.replace('${cType}', cType)};
        for (uint8_t bit = 0; bit < 8; bit++) {
            if (crc & ${fmt(topBit)}) {
                crc = (${cType})((crc << 1) ^ ${fmt(poly)});
            } else {
                crc = (${cType})(crc << 1);
            }
        }
    }
${postReflect}    return (${cType})(crc ^ ${fmt(xorOut)});
}`;
    }
  }

  // Lookup Table implementation (256 entries)
  const table = generateCrcTable(cfg);
  const perRow = cfg.width === 32 ? 8 : 12;
  const rows: string[] = [];
  for (let i = 0; i < 256; i += perRow) {
    const slice = table
      .slice(i, i + perRow)
      .map((v) => fmt(v))
      .join(', ');
    rows.push(`    ${slice}${i + perRow < 256 ? ',' : ''}`);
  }

  let body: string;
  if (cfg.refIn) {
    const rInit = reflectBits(init, cfg.width);
    const updateLine =
      cfg.width === 8
        ? `crc = ${fnBase}_table[crc ^ data[i]];`
        : `crc = (${cType})((crc >> 8) ^ ${fnBase}_table[(crc ^ data[i]) & 0xFFU]);`;
    const postReflect = !cfg.refOut ? `    crc = reflect_${cfg.width}(crc);\n` : '';
    body = `${cType} ${fnBase}_calc(const uint8_t *data, size_t len)
{
    ${cType} crc = ${fmt(rInit)};
    for (size_t i = 0; i < len; i++) {
        ${updateLine}
    }
${postReflect}    return (${cType})(crc ^ ${fmt(xorOut)});
}`;
  } else {
    const updateLine =
      cfg.width === 8
        ? `crc = ${fnBase}_table[crc ^ data[i]];`
        : `crc = (${cType})((crc << 8) ^ ${fnBase}_table[((crc >> ${cfg.width - 8}) ^ data[i]) & 0xFFU]);`;
    const postReflect = cfg.refOut ? `    crc = reflect_${cfg.width}(crc);\n` : '';
    body = `${cType} ${fnBase}_calc(const uint8_t *data, size_t len)
{
    ${cType} crc = ${fmt(init)};
    for (size_t i = 0; i < len; i++) {
        ${updateLine}
    }
${postReflect}    return (${cType})(crc ^ ${fmt(xorOut)});
}`;
  }

  return `${header}${reflectHelper}
static const ${cType} ${fnBase}_table[256] = {
${rows.join('\n')}
};

${body}`;
}
