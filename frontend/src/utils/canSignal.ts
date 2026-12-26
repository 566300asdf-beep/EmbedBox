export type CanByteOrder = 'intel' | 'motorola';
export type CanDlc = 8 | 12 | 16 | 20 | 24 | 32 | 48 | 64;

export const CAN_DLC_OPTIONS: CanDlc[] = [8, 12, 16, 20, 24, 32, 48, 64];

export interface CanSignal {
  id: string;
  name: string;
  startBit: number;
  length: number;
  byteOrder: CanByteOrder;
  isSigned: boolean;
  factor: number;
  offset: number;
  min: number;
  max: number;
  unit: string;
  comment?: string;
  valueTable?: Record<number, string>;
}

export interface CanMessagePreset {
  id: string;
  name: string;
  canId: number;
  isExtended: boolean;
  isFd: boolean;
  dlc: CanDlc;
  sender: string;
  defaultHex: string;
  description: string;
  signals: CanSignal[];
}

export interface SignalBitPos {
  signalBit: number; // 0 = LSB, length - 1 = MSB
  byteIdx: number;
  bitInByte: number; // 7 = MSB of byte, 0 = LSB of byte
  dbcBit: number; // byteIdx * 8 + bitInByte
}

export interface SignalLayout {
  positions: SignalBitPos[]; // ordered from signalBit 0 (LSB) to length-1 (MSB)
  msbBit: number;
  lsbBit: number;
  outOfBounds: boolean;
}

export interface DecodedSignalResult {
  rawUnsigned: bigint;
  rawValue: bigint;
  physicalValue: number;
  enumLabel: string | null;
  outOfRange: boolean;
  outOfBounds: boolean;
  msbBit: number;
  lsbBit: number;
}

export const CAN_SIGNAL_COLORS = [
  { bg: 'bg-emerald-500/25', border: 'border-emerald-500/70', text: 'text-emerald-300', dot: 'bg-emerald-400', hex: '#10b981' },
  { bg: 'bg-cyan-500/25', border: 'border-cyan-500/70', text: 'text-cyan-300', dot: 'bg-cyan-400', hex: '#06b6d4' },
  { bg: 'bg-amber-500/25', border: 'border-amber-500/70', text: 'text-amber-300', dot: 'bg-amber-400', hex: '#f59e0b' },
  { bg: 'bg-violet-500/25', border: 'border-violet-500/70', text: 'text-violet-300', dot: 'bg-violet-400', hex: '#8b5cf6' },
  { bg: 'bg-sky-500/25', border: 'border-sky-500/70', text: 'text-sky-300', dot: 'bg-sky-400', hex: '#0ea5e9' },
  { bg: 'bg-lime-500/25', border: 'border-lime-500/70', text: 'text-lime-300', dot: 'bg-lime-400', hex: '#84cc16' },
  { bg: 'bg-fuchsia-500/25', border: 'border-fuchsia-500/70', text: 'text-fuchsia-300', dot: 'bg-fuchsia-400', hex: '#d946ef' },
  { bg: 'bg-orange-500/25', border: 'border-orange-500/70', text: 'text-orange-300', dot: 'bg-orange-400', hex: '#f97316' },
];

export function normalizeDlc(len: number): CanDlc {
  for (const d of CAN_DLC_OPTIONS) {
    if (len <= d) return d;
  }
  return 64;
}

export function getSignalBitPositions(
  startBit: number,
  length: number,
  byteOrder: CanByteOrder,
  dlc: number = 8,
): SignalLayout {
  const safeLen = Math.max(1, Math.min(64, Math.floor(length)));
  const safeStart = Math.max(0, Math.floor(startBit));
  const positions: SignalBitPos[] = [];
  let outOfBounds = false;

  if (byteOrder === 'intel') {
    for (let i = 0; i < safeLen; i++) {
      const p = safeStart + i;
      const byteIdx = Math.floor(p / 8);
      const bitInByte = p % 8;
      if (byteIdx < 0 || byteIdx >= dlc) outOfBounds = true;
      positions.push({ signalBit: i, byteIdx, bitInByte, dbcBit: p });
    }
  } else {
    // Motorola (Vector DBC MSB convention): startBit is MSB (signalBit = safeLen - 1)
    let byteIdx = Math.floor(safeStart / 8);
    let bitInByte = safeStart % 8;
    const descPositions: SignalBitPos[] = [];
    for (let k = 0; k < safeLen; k++) {
      const signalBit = safeLen - 1 - k;
      if (byteIdx < 0 || byteIdx >= dlc) outOfBounds = true;
      descPositions.push({
        signalBit,
        byteIdx,
        bitInByte,
        dbcBit: byteIdx * 8 + bitInByte,
      });
      if (bitInByte > 0) {
        bitInByte -= 1;
      } else {
        byteIdx += 1;
        bitInByte = 7;
      }
    }
    // Reverse to store signalBit 0 (LSB) -> safeLen - 1 (MSB)
    for (let i = descPositions.length - 1; i >= 0; i--) {
      positions.push(descPositions[i]);
    }
  }

  return {
    positions,
    lsbBit: positions[0].dbcBit,
    msbBit: positions[positions.length - 1].dbcBit,
    outOfBounds,
  };
}

export function getRawBounds(length: number, isSigned: boolean): { minRaw: bigint; maxRaw: bigint } {
  const safeLen = Math.max(1, Math.min(64, Math.floor(length)));
  if (isSigned) {
    const half = 1n << BigInt(safeLen - 1);
    return { minRaw: -half, maxRaw: half - 1n };
  }
  return { minRaw: 0n, maxRaw: (1n << BigInt(safeLen)) - 1n };
}

export function decodeSignal(bytes: Uint8Array, sig: CanSignal): DecodedSignalResult {
  const safeLen = Math.max(1, Math.min(64, Math.floor(sig.length)));
  const layout = getSignalBitPositions(sig.startBit, safeLen, sig.byteOrder, bytes.length);

  let rawUnsigned = 0n;
  for (const pos of layout.positions) {
    if (pos.byteIdx >= 0 && pos.byteIdx < bytes.length) {
      const bit = (bytes[pos.byteIdx] >> pos.bitInByte) & 1;
      if (bit === 1) {
        rawUnsigned |= 1n << BigInt(pos.signalBit);
      }
    }
  }

  let rawValue = rawUnsigned;
  if (sig.isSigned) {
    const signBit = 1n << BigInt(safeLen - 1);
    if ((rawUnsigned & signBit) !== 0n) {
      rawValue = rawUnsigned - (1n << BigInt(safeLen));
    }
  }

  const physicalValue = Number(rawValue) * sig.factor + sig.offset;
  const numRaw = Number(rawValue);
  const enumLabel =
    sig.valueTable && Object.prototype.hasOwnProperty.call(sig.valueTable, numRaw)
      ? sig.valueTable[numRaw]
      : null;

  const hasRange = Number.isFinite(sig.min) && Number.isFinite(sig.max) && sig.max > sig.min;
  const outOfRange = hasRange && (physicalValue < sig.min - 1e-9 || physicalValue > sig.max + 1e-9);

  return {
    rawUnsigned,
    rawValue,
    physicalValue,
    enumLabel,
    outOfRange,
    outOfBounds: layout.outOfBounds,
    msbBit: layout.msbBit,
    lsbBit: layout.lsbBit,
  };
}

export function encodeSignal(bytes: Uint8Array, sig: CanSignal, rawValue: bigint): Uint8Array {
  const safeLen = Math.max(1, Math.min(64, Math.floor(sig.length)));
  const { minRaw, maxRaw } = getRawBounds(safeLen, sig.isSigned);
  let clamped = rawValue;
  if (clamped < minRaw) clamped = minRaw;
  if (clamped > maxRaw) clamped = maxRaw;

  const mask = (1n << BigInt(safeLen)) - 1n;
  const uVal = clamped & mask;
  const out = new Uint8Array(bytes);
  const layout = getSignalBitPositions(sig.startBit, safeLen, sig.byteOrder, out.length);

  for (const pos of layout.positions) {
    if (pos.byteIdx >= 0 && pos.byteIdx < out.length) {
      const bit = Number((uVal >> BigInt(pos.signalBit)) & 1n);
      if (bit === 1) {
        out[pos.byteIdx] |= 1 << pos.bitInByte;
      } else {
        out[pos.byteIdx] &= ~(1 << pos.bitInByte);
      }
    }
  }
  return out;
}

export function physicalToRaw(physicalValue: number, sig: CanSignal): bigint {
  const safeFactor = sig.factor === 0 ? 1 : sig.factor;
  const rawFloat = (physicalValue - sig.offset) / safeFactor;
  const rounded = BigInt(Math.round(rawFloat));
  const { minRaw, maxRaw } = getRawBounds(sig.length, sig.isSigned);
  if (rounded < minRaw) return minRaw;
  if (rounded > maxRaw) return maxRaw;
  return rounded;
}

export interface BitOccupancyEntry {
  signal: CanSignal;
  colorIndex: number;
  signalBit: number;
  isMsb: boolean;
  isLsb: boolean;
}

export interface ConflictSummary {
  cellMap: Map<number, BitOccupancyEntry[]>; // key = dbcBit (byteIdx * 8 + bitInByte)
  conflictBits: number[];
  conflictSignals: string[];
}

export function detectBitConflicts(signals: CanSignal[], dlc: number): ConflictSummary {
  const cellMap = new Map<number, BitOccupancyEntry[]>();
  const conflictBitsSet = new Set<number>();
  const conflictSigSet = new Set<string>();

  signals.forEach((sig, idx) => {
    const layout = getSignalBitPositions(sig.startBit, sig.length, sig.byteOrder, dlc);
    layout.positions.forEach((pos) => {
      if (pos.byteIdx < 0 || pos.byteIdx >= dlc) return;
      const list = cellMap.get(pos.dbcBit) || [];
      list.push({
        signal: sig,
        colorIndex: idx % CAN_SIGNAL_COLORS.length,
        signalBit: pos.signalBit,
        isMsb: pos.signalBit === sig.length - 1,
        isLsb: pos.signalBit === 0,
      });
      cellMap.set(pos.dbcBit, list);
      if (list.length > 1) {
        conflictBitsSet.add(pos.dbcBit);
        list.forEach((entry) => conflictSigSet.add(entry.signal.name));
      }
    });
  });

  return {
    cellMap,
    conflictBits: Array.from(conflictBitsSet).sort((a, b) => a - b),
    conflictSignals: Array.from(conflictSigSet),
  };
}

export function parseCanPayloadHex(hexStr: string, dlc: CanDlc): { bytes: Uint8Array; error: string | null } {
  const cleaned = hexStr
    .replace(/0x/gi, ' ')
    .replace(/[,;:\-\r\n\t#]+/g, ' ')
    .trim();

  const out = new Uint8Array(dlc);
  if (!cleaned) return { bytes: out, error: null };

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const parsed: number[] = [];

  for (const tok of tokens) {
    if (!/^[0-9a-fA-F]+$/.test(tok)) {
      return { bytes: out, error: `Invalid hex token: "${tok}"` };
    }
    if (tok.length <= 2) {
      parsed.push(parseInt(tok, 16));
    } else {
      if (tok.length % 2 !== 0) {
        return { bytes: out, error: `Odd-length hex segment "${tok}". Pad with a leading 0.` };
      }
      for (let i = 0; i < tok.length; i += 2) {
        parsed.push(parseInt(tok.slice(i, i + 2), 16));
      }
    }
  }

  for (let i = 0; i < Math.min(dlc, parsed.length); i++) {
    out[i] = parsed[i];
  }
  return { bytes: out, error: null };
}

export function formatCanPayloadHex(bytes: Uint8Array, separator: string = ' '): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(separator);
}

export function formatCanIdHex(canId: number, isExtended: boolean): string {
  const masked = isExtended ? (canId & 0x1fffffff) >>> 0 : canId & 0x7ff;
  return '0x' + masked.toString(16).toUpperCase().padStart(isExtended ? 8 : 3, '0');
}

export function parseDbcSnippet(text: string): { message: CanMessagePreset | null; error: string | null } {
  const lines = text.split(/\r?\n/);
  let msgName = '';
  let canId = 0x100;
  let isExtended = false;
  let dlc: CanDlc = 8;
  let sender = 'ECU';
  const signals: CanSignal[] = [];

  const boRegex = /^\s*BO_\s+(\d+)\s+([A-Za-z0-9_]+)\s*:\s*(\d+)\s+([A-Za-z0-9_]+)/;
  const sgRegex =
    /^\s*SG_\s+([A-Za-z0-9_]+)(?:\s+(?:M|m\d+))?\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)\s*\[\s*([^|]+)\|([^\]]+)\s*\]\s*"([^"]*)"/;
  const valRegex = /^\s*VAL_\s+(\d+)\s+([A-Za-z0-9_]+)\s+(.+?)\s*;\s*$/;
  const cmSgRegex = /^\s*CM_\s+SG_\s+(\d+)\s+([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*;\s*$/;

  let foundBo = false;
  let rawBoId = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const boMatch = line.match(boRegex);
    if (boMatch && !foundBo) {
      foundBo = true;
      rawBoId = Number(boMatch[1]);
      if (rawBoId >= 0x80000000) {
        isExtended = true;
        canId = (rawBoId & 0x1fffffff) >>> 0;
      } else {
        isExtended = false;
        canId = rawBoId & 0x7ff;
      }
      msgName = boMatch[2];
      dlc = normalizeDlc(Number(boMatch[3]));
      sender = boMatch[4];
      continue;
    }

    const sgMatch = line.match(sgRegex);
    if (sgMatch) {
      const length = Math.max(1, Math.min(64, Number(sgMatch[3])));
      signals.push({
        id: `sig_${signals.length}_${sgMatch[1]}`,
        name: sgMatch[1],
        startBit: Number(sgMatch[2]),
        length,
        byteOrder: sgMatch[4] === '0' ? 'motorola' : 'intel',
        isSigned: sgMatch[5] === '-',
        factor: Number(sgMatch[6]) || 1,
        offset: Number(sgMatch[7]) || 0,
        min: Number(sgMatch[8]) || 0,
        max: Number(sgMatch[9]) || 0,
        unit: sgMatch[10] || '',
      });
      continue;
    }

    const valMatch = line.match(valRegex);
    if (valMatch) {
      const targetId = Number(valMatch[1]);
      const sigName = valMatch[2];
      if (!foundBo || targetId === rawBoId || (targetId & 0x1fffffff) === canId) {
        const sig = signals.find((s) => s.name === sigName);
        if (sig) {
          const table: Record<number, string> = {};
          const pairRegex = /(-?\d+)\s+"([^"]*)"/g;
          let m: RegExpExecArray | null;
          while ((m = pairRegex.exec(valMatch[3])) !== null) {
            table[Number(m[1])] = m[2];
          }
          if (Object.keys(table).length > 0) {
            sig.valueTable = table;
          }
        }
      }
      continue;
    }

    const cmMatch = line.match(cmSgRegex);
    if (cmMatch) {
      const targetId = Number(cmMatch[1]);
      const sigName = cmMatch[2];
      if (!foundBo || targetId === rawBoId || (targetId & 0x1fffffff) === canId) {
        const sig = signals.find((s) => s.name === sigName);
        if (sig) {
          sig.comment = cmMatch[3].replace(/\\"/g, '"');
        }
      }
    }
  }

  if (signals.length === 0 && !foundBo) {
    return {
      message: null,
      error: 'No valid DBC BO_ or SG_ definitions found. Expected format: SG_ SigName : 7|16@0+ (0.1,0) [0|1000] "V" Vector__XXX',
    };
  }

  const zeroBytes = new Uint8Array(dlc);
  return {
    message: {
      id: `dbc_${Date.now().toString(36)}`,
      name: msgName || 'Custom_DBC_Msg',
      canId,
      isExtended,
      isFd: dlc > 8,
      dlc,
      sender,
      defaultHex: formatCanPayloadHex(zeroBytes),
      description: `Imported from DBC (${signals.length} signals, ${dlc} bytes)`,
      signals,
    },
    error: null,
  };
}

export function exportDbcSnippet(msg: {
  name: string;
  canId: number;
  isExtended: boolean;
  dlc: CanDlc;
  sender: string;
  signals: CanSignal[];
}): string {
  const safeMsg = msg.name.replace(/[^A-Za-z0-9_]/g, '_') || 'CAN_MSG';
  const safeSender = msg.sender.replace(/[^A-Za-z0-9_]/g, '_') || 'ECU';
  const dbcId = msg.isExtended ? ((msg.canId & 0x1fffffff) | 0x80000000) >>> 0 : msg.canId & 0x7ff;

  const lines: string[] = [
    `BO_ ${dbcId} ${safeMsg}: ${msg.dlc} ${safeSender}`,
  ];

  for (const s of msg.signals) {
    const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'Signal';
    const endianChar = s.byteOrder === 'motorola' ? '0' : '1';
    const signChar = s.isSigned ? '-' : '+';
    lines.push(
      ` SG_ ${sName} : ${s.startBit}|${s.length}@${endianChar}${signChar} (${s.factor},${s.offset}) [${s.min}|${s.max}] "${s.unit}" Vector__XXX`,
    );
  }

  for (const s of msg.signals) {
    if (s.comment) {
      const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'Signal';
      lines.push(`CM_ SG_ ${dbcId} ${sName} "${s.comment.replace(/"/g, '\\"')}";`);
    }
  }

  for (const s of msg.signals) {
    if (s.valueTable && Object.keys(s.valueTable).length > 0) {
      const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'Signal';
      const pairs = Object.entries(s.valueTable)
        .map(([k, v]) => `${k} "${v}"`)
        .join(' ');
      lines.push(`VAL_ ${dbcId} ${sName} ${pairs} ;`);
    }
  }

  return lines.join('\n');
}

export function generateCanCCode(msg: {
  name: string;
  canId: number;
  isExtended: boolean;
  isFd: boolean;
  dlc: CanDlc;
  signals: CanSignal[];
}): string {
  const safeMsg = msg.name.replace(/[^A-Za-z0-9_]/g, '_') || 'can_msg';
  const upperMsg = safeMsg.toUpperCase();
  const idHex = formatCanIdHex(msg.canId, msg.isExtended);

  const lines: string[] = [
    `/*`,
    ` * Auto-generated by EmbedBox CAN / CAN-FD Signal Codec`,
    ` * Message : ${safeMsg} (${idHex}, ${msg.isExtended ? '29-bit Ext' : '11-bit Std'}, ${msg.isFd ? 'CAN-FD' : 'Classic CAN'}, DLC=${msg.dlc})`,
    ` */`,
    `#ifndef ${upperMsg}_CODEC_H`,
    `#define ${upperMsg}_CODEC_H`,
    ``,
    `#include <stdint.h>`,
    `#include <string.h>`,
    ``,
    `#define ${upperMsg}_CAN_ID      (${idHex}UL)`,
    `#define ${upperMsg}_IS_EXT      (${msg.isExtended ? 1 : 0})`,
    `#define ${upperMsg}_IS_FD       (${msg.isFd ? 1 : 0})`,
    `#define ${upperMsg}_DLC         (${msg.dlc}U)`,
    ``,
    `typedef struct {`,
  ];

  for (const s of msg.signals) {
    const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'sig';
    const rawType = s.isSigned
      ? s.length <= 8
        ? 'int8_t'
        : s.length <= 16
          ? 'int16_t'
          : s.length <= 32
            ? 'int32_t'
            : 'int64_t'
      : s.length <= 8
        ? 'uint8_t'
        : s.length <= 16
          ? 'uint16_t'
          : s.length <= 32
            ? 'uint32_t'
            : 'uint64_t';
    lines.push(
      `    ${rawType.padEnd(9)} ${sName}; /* [${s.startBit}|${s.length}@${s.byteOrder === 'motorola' ? '0' : '1'}${s.isSigned ? '-' : '+'}] factor=${s.factor}, offset=${s.offset} ${s.unit} */`,
    );
  }
  lines.push(`} ${safeMsg}_raw_t;`);
  lines.push(``);

  // Bit-level portable helpers (works on any MCU endianness)
  lines.push(`static inline uint64_t ${safeMsg}_extract_bits(const uint8_t *buf, uint16_t start_bit, uint8_t len, uint8_t is_motorola)`);
  lines.push(`{`);
  lines.push(`    uint64_t val = 0ULL;`);
  lines.push(`    if (!is_motorola) {`);
  lines.push(`        for (uint8_t i = 0; i < len; i++) {`);
  lines.push(`            uint16_t p = start_bit + i;`);
  lines.push(`            if ((buf[p >> 3] >> (p & 7U)) & 1U) {`);
  lines.push(`                val |= (1ULL << i);`);
  lines.push(`            }`);
  lines.push(`        }`);
  lines.push(`    } else {`);
  lines.push(`        uint16_t byte_idx = start_bit >> 3;`);
  lines.push(`        uint8_t bit_in_byte = (uint8_t)(start_bit & 7U);`);
  lines.push(`        for (uint8_t k = 0; k < len; k++) {`);
  lines.push(`            uint8_t sig_bit = (uint8_t)(len - 1U - k);`);
  lines.push(`            if ((buf[byte_idx] >> bit_in_byte) & 1U) {`);
  lines.push(`                val |= (1ULL << sig_bit);`);
  lines.push(`            }`);
  lines.push(`            if (bit_in_byte > 0U) { bit_in_byte--; } else { byte_idx++; bit_in_byte = 7U; }`);
  lines.push(`        }`);
  lines.push(`    }`);
  lines.push(`    return val;`);
  lines.push(`}`);
  lines.push(``);
  lines.push(`static inline void ${safeMsg}_insert_bits(uint8_t *buf, uint16_t start_bit, uint8_t len, uint8_t is_motorola, uint64_t val)`);
  lines.push(`{`);
  lines.push(`    if (!is_motorola) {`);
  lines.push(`        for (uint8_t i = 0; i < len; i++) {`);
  lines.push(`            uint16_t p = start_bit + i;`);
  lines.push(`            if ((val >> i) & 1ULL) { buf[p >> 3] |= (uint8_t)(1U << (p & 7U)); }`);
  lines.push(`            else { buf[p >> 3] &= (uint8_t)~(1U << (p & 7U)); }`);
  lines.push(`        }`);
  lines.push(`    } else {`);
  lines.push(`        uint16_t byte_idx = start_bit >> 3;`);
  lines.push(`        uint8_t bit_in_byte = (uint8_t)(start_bit & 7U);`);
  lines.push(`        for (uint8_t k = 0; k < len; k++) {`);
  lines.push(`            uint8_t sig_bit = (uint8_t)(len - 1U - k);`);
  lines.push(`            if ((val >> sig_bit) & 1ULL) { buf[byte_idx] |= (uint8_t)(1U << bit_in_byte); }`);
  lines.push(`            else { buf[byte_idx] &= (uint8_t)~(1U << bit_in_byte); }`);
  lines.push(`            if (bit_in_byte > 0U) { bit_in_byte--; } else { byte_idx++; bit_in_byte = 7U; }`);
  lines.push(`        }`);
  lines.push(`    }`);
  lines.push(`}`);
  lines.push(``);
  lines.push(`static inline int64_t ${safeMsg}_sign_extend(uint64_t uval, uint8_t len)`);
  lines.push(`{`);
  lines.push(`    uint64_t sign_bit = 1ULL << (len - 1U);`);
  lines.push(`    return (uval & sign_bit) ? (int64_t)(uval | (~((1ULL << len) - 1ULL))) : (int64_t)uval;`);
  lines.push(`}`);
  lines.push(``);

  // Decode function
  lines.push(`static inline void ${safeMsg}_decode(const uint8_t data[${msg.dlc}], ${safeMsg}_raw_t *out)`);
  lines.push(`{`);
  for (const s of msg.signals) {
    const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'sig';
    const isMot = s.byteOrder === 'motorola' ? 1 : 0;
    const rawType = s.isSigned
      ? s.length <= 8
        ? 'int8_t'
        : s.length <= 16
          ? 'int16_t'
          : s.length <= 32
            ? 'int32_t'
            : 'int64_t'
      : s.length <= 8
        ? 'uint8_t'
        : s.length <= 16
          ? 'uint16_t'
          : s.length <= 32
            ? 'uint32_t'
            : 'uint64_t';
    if (s.isSigned) {
      lines.push(
        `    out->${sName} = (${rawType})${safeMsg}_sign_extend(${safeMsg}_extract_bits(data, ${s.startBit}U, ${s.length}U, ${isMot}U), ${s.length}U);`,
      );
    } else {
      lines.push(
        `    out->${sName} = (${rawType})${safeMsg}_extract_bits(data, ${s.startBit}U, ${s.length}U, ${isMot}U);`,
      );
    }
  }
  lines.push(`}`);
  lines.push(``);

  // Encode function
  lines.push(`static inline void ${safeMsg}_encode(const ${safeMsg}_raw_t *in, uint8_t data[${msg.dlc}])`);
  lines.push(`{`);
  lines.push(`    memset(data, 0, ${msg.dlc}U);`);
  for (const s of msg.signals) {
    const sName = s.name.replace(/[^A-Za-z0-9_]/g, '_') || 'sig';
    const isMot = s.byteOrder === 'motorola' ? 1 : 0;
    lines.push(
      `    ${safeMsg}_insert_bits(data, ${s.startBit}U, ${s.length}U, ${isMot}U, (uint64_t)in->${sName});`,
    );
  }
  lines.push(`}`);
  lines.push(``);
  lines.push(`#endif /* ${upperMsg}_CODEC_H */`);

  return lines.join('\n');
}

export const BUILTIN_CAN_PRESETS: CanMessagePreset[] = [
  {
    id: 'builtin-bms-status',
    name: 'BMS_CellStatus',
    canId: 0x180,
    isExtended: false,
    isFd: false,
    dlc: 8,
    sender: 'BMS',
    defaultHex: '0E 10 28 0A A4 46 39 1B',
    description: 'EV battery pack status frame (Motorola Pack V/I + Intel SOC/temps + fault level)',
    signals: [
      {
        id: 'bms-pack-v',
        name: 'PackVoltage',
        startBit: 7,
        length: 16,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 0.1,
        offset: 0,
        min: 0,
        max: 1000,
        unit: 'V',
        comment: 'Battery pack total voltage (0.1 V/bit)',
      },
      {
        id: 'bms-pack-i',
        name: 'PackCurrent',
        startBit: 23,
        length: 16,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 0.1,
        offset: -1000,
        min: -1000,
        max: 1000,
        unit: 'A',
        comment: 'HV bus current (+ discharge, - charge)',
      },
      {
        id: 'bms-soc',
        name: 'SOC',
        startBit: 32,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 0.5,
        offset: 0,
        min: 0,
        max: 100,
        unit: '%',
        comment: 'State of charge',
      },
      {
        id: 'bms-tmax',
        name: 'MaxCellTemp',
        startBit: 40,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: -40,
        min: -40,
        max: 150,
        unit: '°C',
      },
      {
        id: 'bms-tmin',
        name: 'MinCellTemp',
        startBit: 48,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: -40,
        min: -40,
        max: 150,
        unit: '°C',
      },
      {
        id: 'bms-fault',
        name: 'FaultLevel',
        startBit: 56,
        length: 3,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 7,
        unit: '',
        valueTable: {
          0: 'Normal',
          1: 'Level 1 Warning',
          2: 'Level 2 Derating',
          3: 'Level 3 HV Shutdown',
        },
      },
      {
        id: 'bms-alive',
        name: 'AliveCounter',
        startBit: 60,
        length: 4,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 15,
        unit: '',
      },
    ],
  },
  {
    id: 'builtin-vcu-drive',
    name: 'VCU_DriveCmd',
    canId: 0x211,
    isExtended: false,
    isFd: false,
    dlc: 8,
    sender: 'VCU',
    defaultHex: '09 C3 30 00 00 00 00 05',
    description: 'VCU torque command frame (cross-byte signed 12-bit Motorola torque & gear enum)',
    signals: [
      {
        id: 'vcu-trq',
        name: 'TargetTorque',
        startBit: 7,
        length: 12,
        byteOrder: 'motorola',
        isSigned: true,
        factor: 0.1,
        offset: 0,
        min: -200,
        max: 200,
        unit: 'Nm',
        comment: 'Motor target torque request (signed 12-bit)',
      },
      {
        id: 'vcu-gear',
        name: 'GearPos',
        startBit: 11,
        length: 4,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 15,
        unit: '',
        valueTable: { 0: 'P (Park)', 1: 'R (Reverse)', 2: 'N (Neutral)', 3: 'D (Drive)' },
      },
      {
        id: 'vcu-mode',
        name: 'DriveMode',
        startBit: 23,
        length: 3,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 7,
        unit: '',
        valueTable: { 0: 'Standby', 1: 'Torque', 2: 'Speed', 3: 'ActiveDischarge' },
      },
      {
        id: 'vcu-en',
        name: 'InverterEnable',
        startBit: 20,
        length: 1,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 1,
        unit: '',
        valueTable: { 0: 'Disable', 1: 'Enable' },
      },
      {
        id: 'vcu-roll',
        name: 'RollingCounter',
        startBit: 59,
        length: 4,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 15,
        unit: '',
      },
    ],
  },
  {
    id: 'builtin-adas-fd',
    name: 'ADAS_ObjFrame_FD',
    canId: 0x305,
    isExtended: false,
    isFd: true,
    dlc: 16,
    sender: 'RADAR_FC',
    defaultHex: '03 20 FF CE FF EC 62 12 00 64 00 00 00 00 00 A1',
    description: 'Forward mmWave radar 16-byte CAN-FD object frame (longitudinal/lateral distance, relative velocity, class)',
    signals: [
      {
        id: 'adas-dx',
        name: 'ObjDistLong',
        startBit: 7,
        length: 13,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 0.05,
        offset: 0,
        min: 0,
        max: 250,
        unit: 'm',
      },
      {
        id: 'adas-dy',
        name: 'ObjDistLat',
        startBit: 23,
        length: 12,
        byteOrder: 'motorola',
        isSigned: true,
        factor: 0.05,
        offset: 0,
        min: -100,
        max: 100,
        unit: 'm',
      },
      {
        id: 'adas-vrel',
        name: 'ObjVelRelLong',
        startBit: 39,
        length: 12,
        byteOrder: 'motorola',
        isSigned: true,
        factor: 0.1,
        offset: 0,
        min: -120,
        max: 120,
        unit: 'm/s',
      },
      {
        id: 'adas-cls',
        name: 'ObjClass',
        startBit: 55,
        length: 3,
        byteOrder: 'motorola',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 7,
        unit: '',
        valueTable: { 0: 'Unknown', 1: 'Car', 2: 'Truck', 3: 'Pedestrian', 4: 'Cyclist' },
      },
      {
        id: 'adas-conf',
        name: 'Confidence',
        startBit: 64,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 0.5,
        offset: 0,
        min: 0,
        max: 100,
        unit: '%',
      },
      {
        id: 'adas-ts',
        name: 'FrameSeq',
        startBit: 120,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 255,
        unit: '',
      },
    ],
  },
  {
    id: 'builtin-j1939-eec1',
    name: 'J1939_EEC1',
    canId: 0x0cf00400,
    isExtended: true,
    isFd: false,
    dlc: 8,
    sender: 'EMS',
    defaultHex: 'F3 91 96 A0 1F 00 FF FF',
    description: 'SAE J1939 29-bit extended frame PGN 61444 Electronic Engine Controller 1 (Intel byte order)',
    signals: [
      {
        id: 'eec1-mode',
        name: 'EngTorqueMode',
        startBit: 0,
        length: 4,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: 0,
        min: 0,
        max: 15,
        unit: '',
      },
      {
        id: 'eec1-drv',
        name: 'DriverDemandPctTrq',
        startBit: 8,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: -125,
        min: -125,
        max: 125,
        unit: '%',
      },
      {
        id: 'eec1-act',
        name: 'ActualEngPctTrq',
        startBit: 16,
        length: 8,
        byteOrder: 'intel',
        isSigned: false,
        factor: 1,
        offset: -125,
        min: -125,
        max: 125,
        unit: '%',
      },
      {
        id: 'eec1-rpm',
        name: 'EngineSpeed',
        startBit: 24,
        length: 16,
        byteOrder: 'intel',
        isSigned: false,
        factor: 0.125,
        offset: 0,
        min: 0,
        max: 8031.875,
        unit: 'rpm',
      },
    ],
  },
];
