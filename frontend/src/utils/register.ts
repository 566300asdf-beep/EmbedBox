export type BitWidth = 8 | 16 | 32 | 64;

export interface RegisterField {
  id: string;
  name: string;
  msb: number;
  lsb: number;
  access: 'RW' | 'RO' | 'WO' | 'W1C';
  description: string;
  colorIndex?: number;
  enums?: Record<number, string>;
}

export interface RegisterTemplate {
  id: string;
  name: string;
  chip: string;
  width: BitWidth;
  defaultValueHex: string;
  description: string;
  fields: RegisterField[];
}

export const FIELD_COLORS = [
  { bg: 'bg-emerald-500/20', border: 'border-emerald-500/60', text: 'text-emerald-300', dot: 'bg-emerald-400' },
  { bg: 'bg-cyan-500/20', border: 'border-cyan-500/60', text: 'text-cyan-300', dot: 'bg-cyan-400' },
  { bg: 'bg-amber-500/20', border: 'border-amber-500/60', text: 'text-amber-300', dot: 'bg-amber-400' },
  { bg: 'bg-violet-500/20', border: 'border-violet-500/60', text: 'text-violet-300', dot: 'bg-violet-400' },
  { bg: 'bg-rose-500/20', border: 'border-rose-500/60', text: 'text-rose-300', dot: 'bg-rose-400' },
  { bg: 'bg-sky-500/20', border: 'border-sky-500/60', text: 'text-sky-300', dot: 'bg-sky-400' },
  { bg: 'bg-lime-500/20', border: 'border-lime-500/60', text: 'text-lime-300', dot: 'bg-lime-400' },
  { bg: 'bg-fuchsia-500/20', border: 'border-fuchsia-500/60', text: 'text-fuchsia-300', dot: 'bg-fuchsia-400' },
];

export function widthMask(width: BitWidth): bigint {
  return (1n << BigInt(width)) - 1n;
}

export function clampToWidth(value: bigint, width: BitWidth): bigint {
  return value & widthMask(width);
}

export function getBit(value: bigint, bitIndex: number): 0 | 1 {
  return ((value >> BigInt(bitIndex)) & 1n) === 1n ? 1 : 0;
}

export function toggleBit(value: bigint, bitIndex: number, width: BitWidth): bigint {
  return clampToWidth(value ^ (1n << BigInt(bitIndex)), width);
}

export function extractBits(value: bigint, msb: number, lsb: number): bigint {
  const high = Math.max(msb, lsb);
  const low = Math.min(msb, lsb);
  const len = BigInt(high - low + 1);
  const mask = (1n << len) - 1n;
  return (value >> BigInt(low)) & mask;
}

export function insertBits(
  regValue: bigint,
  fieldValue: bigint,
  msb: number,
  lsb: number,
  width: BitWidth,
): bigint {
  const high = Math.max(msb, lsb);
  const low = Math.min(msb, lsb);
  const len = BigInt(high - low + 1);
  const mask = (1n << len) - 1n;
  const cleared = regValue & ~(mask << BigInt(low));
  const inserted = cleared | ((fieldValue & mask) << BigInt(low));
  return clampToWidth(inserted, width);
}

export function toSignedBigInt(value: bigint, width: BitWidth): bigint {
  const masked = clampToWidth(value, width);
  const signBit = 1n << BigInt(width - 1);
  if ((masked & signBit) !== 0n) {
    return masked - (1n << BigInt(width));
  }
  return masked;
}

export function parseNumericInput(input: string, width: BitWidth): bigint | null {
  const cleaned = input.trim().replace(/[_\s,]/g, '');
  if (!cleaned) return 0n;
  try {
    let val: bigint;
    if (/^-?0x[0-9a-f]+$/i.test(cleaned)) {
      const neg = cleaned.startsWith('-');
      const hex = neg ? cleaned.slice(3) : cleaned.slice(2);
      val = BigInt('0x' + hex);
      if (neg) val = -val;
    } else if (/^-?0b[01]+$/i.test(cleaned)) {
      const neg = cleaned.startsWith('-');
      const bin = neg ? cleaned.slice(3) : cleaned.slice(2);
      val = BigInt('0b' + bin);
      if (neg) val = -val;
    } else if (/^-?0o[0-7]+$/i.test(cleaned)) {
      const neg = cleaned.startsWith('-');
      const oct = neg ? cleaned.slice(3) : cleaned.slice(2);
      val = BigInt('0o' + oct);
      if (neg) val = -val;
    } else if (/^-?\d+$/.test(cleaned)) {
      val = BigInt(cleaned);
    } else if (/^[0-9a-f]+$/i.test(cleaned)) {
      // Fallback: bare hex digits
      val = BigInt('0x' + cleaned);
    } else {
      return null;
    }
    return clampToWidth(val, width);
  } catch {
    return null;
  }
}

export function formatHex(value: bigint, width: BitWidth): string {
  const digits = width / 4;
  return '0x' + clampToWidth(value, width).toString(16).toUpperCase().padStart(digits, '0');
}

export function formatBinGrouped(value: bigint, width: BitWidth): string {
  const raw = clampToWidth(value, width).toString(2).padStart(width, '0');
  const groups: string[] = [];
  for (let i = 0; i < raw.length; i += 4) {
    groups.push(raw.slice(i, i + 4));
  }
  return groups.join(' ');
}

export function getByteBreakdown(value: bigint, width: BitWidth): number[] {
  const numBytes = width / 8;
  const bytes: number[] = [];
  for (let i = 0; i < numBytes; i++) {
    bytes.push(Number((value >> BigInt(i * 8)) & 0xffn));
  }
  return bytes; // index 0 = LSB (Little-Endian order)
}

export function generateBitSliceCCode(
  regName: string,
  msb: number,
  lsb: number,
  value: bigint,
  width: BitWidth,
): string {
  const high = Math.max(msb, lsb);
  const low = Math.min(msb, lsb);
  const len = high - low + 1;
  const cType = width === 64 ? 'uint64_t' : width === 32 ? 'uint32_t' : width === 16 ? 'uint16_t' : 'uint8_t';
  const suffix = width === 64 ? 'ULL' : 'UL';
  const unshiftedMask = (1n << BigInt(len)) - 1n;
  const shiftedMask = unshiftedMask << BigInt(low);
  const extracted = extractBits(value, high, low);
  const safeName = regName.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase() || 'REG';

  return `/* Bit slice [${high}:${low}] (${len}-bit, current = 0x${extracted.toString(16).toUpperCase()} / ${extracted.toString(10)}) */
#define ${safeName}_POS   (${low}U)
#define ${safeName}_MSK   (0x${shiftedMask.toString(16).toUpperCase()}${suffix}) /* 0x${unshiftedMask.toString(16).toUpperCase()}${suffix} << ${low} */

/* Read bit slice */
${cType} field_val = (${regName} & ${safeName}_MSK) >> ${safeName}_POS;

/* Modify bit slice to new_val */
${regName} = (${regName} & ~${safeName}_MSK) | (((${cType})(new_val) << ${safeName}_POS) & ${safeName}_MSK);

/* Clear bit slice */
${regName} &= ~${safeName}_MSK;`;
}

export function generateRegisterMacrosCCode(
  regName: string,
  width: BitWidth,
  value: bigint,
  fields: RegisterField[],
): string {
  const safeReg = regName.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase() || 'REG';
  const cType = width === 64 ? 'uint64_t' : width === 32 ? 'uint32_t' : width === 16 ? 'uint16_t' : 'uint8_t';
  const suffix = width === 64 ? 'ULL' : 'UL';
  const lines: string[] = [
    `/* Auto-generated by EmbedBox Register Editor */`,
    `/* Register: ${safeReg} (${width}-bit), Current Value: ${formatHex(value, width)} */`,
    `#include <stdint.h>`,
    ``,
  ];

  const sortedFields = [...fields].sort((a, b) => b.msb - a.msb);
  for (const f of sortedFields) {
    const fname = f.name.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
    const len = f.msb - f.lsb + 1;
    const rawMask = (1n << BigInt(len)) - 1n;
    const shifted = rawMask << BigInt(f.lsb);
    lines.push(`/* [${f.msb}:${f.lsb}] ${f.access} - ${f.description || fname} */`);
    lines.push(`#define ${safeReg}_${fname}_POS   (${f.lsb}U)`);
    lines.push(`#define ${safeReg}_${fname}_MSK   (0x${shifted.toString(16).toUpperCase()}${suffix})`);
    lines.push(
      `#define ${safeReg}_${fname}(v)    (((${cType})(v) << ${safeReg}_${fname}_POS) & ${safeReg}_${fname}_MSK)`,
    );
    lines.push(``);
  }

  // Generate composition assignment for non-zero fields
  const parts: string[] = [];
  for (const f of sortedFields) {
    const val = extractBits(value, f.msb, f.lsb);
    if (val !== 0n) {
      const fname = f.name.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
      parts.push(`${safeReg}_${fname}(0x${val.toString(16).toUpperCase()}U)`);
    }
  }

  lines.push(`/* Compose current register value */`);
  if (parts.length > 0) {
    lines.push(`${cType} reg_val =`);
    lines.push(`    ${parts.join('\n  | ')}; /* = ${formatHex(value, width)} */`);
  } else {
    lines.push(`${cType} reg_val = ${formatHex(value, width)}${suffix};`);
  }

  return lines.join('\n');
}

export const BUILTIN_REGISTER_TEMPLATES: RegisterTemplate[] = [
  {
    id: 'builtin-systick-ctrl',
    name: 'ARM Cortex-M SysTick->CTRL',
    chip: 'Cortex-M3/M4/M7',
    width: 32,
    defaultValueHex: '0x00000007',
    description: 'Core system tick timer control and status register (0xE000E010)',
    fields: [
      { id: 'f1', name: 'COUNTFLAG', msb: 16, lsb: 16, access: 'RO', description: 'Returns 1 if timer counted to 0 since last read' },
      {
        id: 'f2',
        name: 'CLKSOURCE',
        msb: 2,
        lsb: 2,
        access: 'RW',
        description: 'Clock source selection',
        enums: { 0: 'External reference (HCLK/8)', 1: 'Processor clock (HCLK)' },
      },
      { id: 'f3', name: 'TICKINT', msb: 1, lsb: 1, access: 'RW', description: 'SysTick exception request enable', enums: { 0: 'Interrupt disabled', 1: 'Interrupt enabled' } },
      { id: 'f4', name: 'ENABLE', msb: 0, lsb: 0, access: 'RW', description: 'Counter enable', enums: { 0: 'Disabled', 1: 'Enabled' } },
    ],
  },
  {
    id: 'builtin-stm32-usart-cr1',
    name: 'STM32F4 USART_CR1',
    chip: 'STM32F4xx',
    width: 32,
    defaultValueHex: '0x0000202C',
    description: 'USART Control Register 1 (enable UART, TX/RX, RXNE IRQ, oversampling)',
    fields: [
      { id: 'u1', name: 'OVER8', msb: 15, lsb: 15, access: 'RW', description: 'Oversampling mode', enums: { 0: '16x oversampling', 1: '8x oversampling' } },
      { id: 'u2', name: 'UE', msb: 13, lsb: 13, access: 'RW', description: 'USART global enable', enums: { 0: 'Disabled', 1: 'Enabled' } },
      { id: 'u3', name: 'M', msb: 12, lsb: 12, access: 'RW', description: 'Word length', enums: { 0: '8 data bits', 1: '9 data bits' } },
      { id: 'u4', name: 'PCE', msb: 10, lsb: 10, access: 'RW', description: 'Parity control enable' },
      { id: 'u5', name: 'PS', msb: 9, lsb: 9, access: 'RW', description: 'Parity selection', enums: { 0: 'Even parity', 1: 'Odd parity' } },
      { id: 'u6', name: 'TXEIE', msb: 7, lsb: 7, access: 'RW', description: 'TXE interrupt enable' },
      { id: 'u7', name: 'TCIE', msb: 6, lsb: 6, access: 'RW', description: 'Transmission complete interrupt enable' },
      { id: 'u8', name: 'RXNEIE', msb: 5, lsb: 5, access: 'RW', description: 'RXNE interrupt enable' },
      { id: 'u9', name: 'IDLEIE', msb: 4, lsb: 4, access: 'RW', description: 'IDLE line interrupt enable (common for DMA RX)' },
      { id: 'u10', name: 'TE', msb: 3, lsb: 3, access: 'RW', description: 'Transmitter enable' },
      { id: 'u11', name: 'RE', msb: 2, lsb: 2, access: 'RW', description: 'Receiver enable' },
    ],
  },
  {
    id: 'builtin-stm32-gpio-moder',
    name: 'STM32 GPIOx_MODER (Pin 0..7)',
    chip: 'STM32F4/G4/H7',
    width: 32,
    defaultValueHex: '0x0000A501',
    description: 'GPIO port mode register (2 bits per pin)',
    fields: [
      { id: 'g7', name: 'MODER7', msb: 15, lsb: 14, access: 'RW', description: 'Pin 7 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g6', name: 'MODER6', msb: 13, lsb: 12, access: 'RW', description: 'Pin 6 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g5', name: 'MODER5', msb: 11, lsb: 10, access: 'RW', description: 'Pin 5 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g4', name: 'MODER4', msb: 9, lsb: 8, access: 'RW', description: 'Pin 4 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g3', name: 'MODER3', msb: 7, lsb: 6, access: 'RW', description: 'Pin 3 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g2', name: 'MODER2', msb: 5, lsb: 4, access: 'RW', description: 'Pin 2 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g1', name: 'MODER1', msb: 3, lsb: 2, access: 'RW', description: 'Pin 1 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
      { id: 'g0', name: 'MODER0', msb: 1, lsb: 0, access: 'RW', description: 'Pin 0 mode', enums: { 0: 'Input', 1: 'Output', 2: 'Alternate AF', 3: 'Analog' } },
    ],
  },
  {
    id: 'builtin-can-ext-id',
    name: 'CAN 2.0B J1939 Extended ID',
    chip: 'CAN / J1939',
    width: 32,
    defaultValueHex: '0x18FEF100',
    description: '29-bit extended CAN identifier breakdown (Priority / PGN / SA)',
    fields: [
      { id: 'c1', name: 'EFF_RTR_ERR', msb: 31, lsb: 29, access: 'RW', description: 'Linux SocketCAN flags (EFF/RTR/ERR)' },
      { id: 'c2', name: 'Priority', msb: 28, lsb: 26, access: 'RW', description: 'Message priority (0 highest .. 7 lowest)' },
      { id: 'c3', name: 'R_DP', msb: 25, lsb: 24, access: 'RW', description: 'Reserved + Data Page' },
      { id: 'c4', name: 'PF', msb: 23, lsb: 16, access: 'RW', description: 'PDU Format (PF >= 240 is broadcast)' },
      { id: 'c5', name: 'PS', msb: 15, lsb: 8, access: 'RW', description: 'PDU Specific (destination address or group extension)' },
      { id: 'c6', name: 'SA', msb: 7, lsb: 0, access: 'RW', description: 'Source Address' },
    ],
  },
  {
    id: 'builtin-ieee754-f32',
    name: 'IEEE 754 Float32 Layout',
    chip: 'Standard FP32',
    width: 32,
    defaultValueHex: '0x41480000',
    description: 'Single-precision float sign / exponent / mantissa breakdown (example: 12.5f)',
    fields: [
      { id: 'fp1', name: 'Sign', msb: 31, lsb: 31, access: 'RW', description: 'Sign bit (0=positive, 1=negative)' },
      { id: 'fp2', name: 'Exponent', msb: 30, lsb: 23, access: 'RW', description: 'Biased exponent (Bias = 127)' },
      { id: 'fp3', name: 'Mantissa', msb: 22, lsb: 0, access: 'RW', description: '23-bit significand fraction' },
    ],
  },
];
