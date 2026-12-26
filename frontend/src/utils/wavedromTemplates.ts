export interface WaveDromTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  source: string;
}

export const WAVEDROM_TEMPLATES: WaveDromTemplate[] = [
  {
    id: 'spi-mode0',
    name: 'SPI Mode 0 (CPOL=0, CPHA=0)',
    category: 'Serial Bus',
    description: 'Active-low CS, sample on rising edge, shift on falling edge — classic Flash/sensor timing',
    source: `{
  signal: [
    { name: 'CS_N', wave: '10........1' },
    { name: 'SCLK', wave: '0.p.......0' },
    { name: 'MOSI', wave: 'x.=.......x', data: ['CMD 0x9F (JEDEC ID)'] },
    { name: 'MISO', wave: 'z..3.4.5..z', data: ['MFR', 'TYPE', 'CAP'] },
  ],
  head: { text: 'SPI Mode 0 Flash Read ID Timing', tick: 0 },
  foot: { text: 'CPOL=0, CPHA=0 (Sample on Rising Edge)' },
  config: { hscale: 1 }
}`,
  },
  {
    id: 'i2c-write',
    name: 'I2C Register Write (Start + Addr + ACK + Data + Stop)',
    category: 'Serial Bus',
    description: 'Standard I2C controller-to-target register write handshake and ACK sequence',
    source: `{
  signal: [
    { name: 'SCL', wave: '1.0p..p..p..p..p.1' },
    { name: 'SDA', wave: '10.3..45.6..57..01', data: ['Addr[6:0]', 'W', 'ACK', 'RegAddr', 'ACK', 'Data'] },
    { name: 'State', wave: 'x2.3...4.5...6..2x', data: ['START', '7-bit Addr + W', 'ACK', 'Reg Offset', 'Data Byte', 'STOP'] },
  ],
  head: { text: 'I2C Single Register Write Transaction' },
  config: { hscale: 1 }
}`,
  },
  {
    id: 'uart-8n1',
    name: 'UART 8N1 Async Frame (0x55)',
    category: 'Serial Bus',
    description: 'Idle high, 1 start bit, 8 data bits (LSB first), 1 stop bit',
    source: `{
  signal: [
    { name: 'TXD (0x55)', wave: '10101010101.' },
    { name: 'Bit Field',  wave: '234444444452', data: ['IDLE', 'START', 'D0=1', 'D1=0', 'D2=1', 'D3=0', 'D4=1', 'D5=0', 'D6=1', 'D7=0', 'STOP', 'IDLE'] },
    { name: 'Sample',     wave: '0.n........0' },
  ],
  head: { text: 'UART 115200 8N1 Frame (LSB First, Byte = 0x55)', tick: 0 },
  config: { hscale: 1 }
}`,
  },
  {
    id: 'pwm-deadtime',
    name: 'Complementary PWM + Dead-Time (Motor / H-Bridge)',
    category: 'Power Control',
    description: 'STM32 advanced timer TIM1 CH1 / CH1N complementary outputs with shoot-through protection',
    source: `{
  signal: [
    { name: 'TIM_CNT', wave: '2...3...2...3...', data: ['Up', 'Down', 'Up', 'Down'] },
    { name: 'CH1 (High)', wave: '0..1...00..1...0' },
    { name: 'CH1N (Low)', wave: '1.0.....1.0.....' },
    { name: 'DeadTime', wave: 'x.5x...5x.5x...5', data: ['DT', 'DT', 'DT', 'DT'] },
  ],
  head: { text: 'Complementary PWM with Dead-Time Insertion' },
  foot: { text: 'Center-Aligned Mode, Prevent Shoot-Through' },
  config: { hscale: 1 }
}`,
  },
  {
    id: 'dma-handshake',
    name: 'AXI / Peripheral DMA Burst Handshake',
    category: 'On-Chip Bus',
    description: 'Valid/Ready handshake protocol with burst transfer beats and completion IRQ',
    source: `{
  signal: [
    { name: 'ACLK',    wave: 'p.........' },
    { name: 'DMA_REQ', wave: '01..0.....' },
    { name: 'VALID',   wave: '0.1.....0.' },
    { name: 'READY',   wave: '0..1.01.0.' },
    { name: 'DATA',    wave: 'x.=..=.=x.', data: ['Beat 0', 'Beat 1', 'Beat 2'] },
    { name: 'IRQ_TC',  wave: '0.......10' },
  ],
  edge: ['a~>b Transfer Complete'],
  head: { text: 'Peripheral DMA Burst Handshake' },
  config: { hscale: 1 }
}`,
  },
];

/**
 * Safe relaxed parser for WaveDrom JSON / JS-object-literal syntax (NO eval/Function!).
 * Supports:
 *  - Double-quoted & single-quoted strings
 *  - Unquoted object keys (e.g. { signal: [...] })
 *  - Single-line (//) and multi-line comments
 *  - Trailing commas in arrays/objects
 */
export function parseWaveDromSource(source: string): { value: Record<string, unknown> | null; error: string | null } {
  const trimmed = source.trim();
  if (!trimmed) {
    return { value: null, error: 'Please enter WaveDrom source code.' };
  }

  // Fast path: valid strict JSON
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { value: parsed as Record<string, unknown>, error: null };
    }
  } catch {
    // Fall through to safe relaxed parser
  }

  try {
    let i = 0;
    const len = trimmed.length;

    const skipWhitespaceAndComments = () => {
      while (i < len) {
        const ch = trimmed[i];
        if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
          i++;
        } else if (ch === '/' && trimmed[i + 1] === '/') {
          i += 2;
          while (i < len && trimmed[i] !== '\n') i++;
        } else if (ch === '/' && trimmed[i + 1] === '*') {
          i += 2;
          while (i < len && !(trimmed[i] === '*' && trimmed[i + 1] === '/')) i++;
          i += 2;
        } else {
          break;
        }
      }
    };

    const parseString = (quote: '"' | "'"): string => {
      i++; // skip opening quote
      let out = '';
      while (i < len) {
        const ch = trimmed[i];
        if (ch === '\\') {
          i++;
          if (i >= len) throw new Error('Unterminated escape sequence in string');
          const esc = trimmed[i];
          if (esc === 'n') out += '\n';
          else if (esc === 'r') out += '\r';
          else if (esc === 't') out += '\t';
          else if (esc === 'u') {
            const hex = trimmed.slice(i + 1, i + 5);
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else {
            out += esc;
          }
          i++;
        } else if (ch === quote) {
          i++;
          return out;
        } else {
          out += ch;
          i++;
        }
      }
      throw new Error('Unterminated string literal');
    };

    const parseIdentifier = (): string => {
      const start = i;
      while (i < len && /[a-zA-Z0-9_$-]/.test(trimmed[i])) i++;
      return trimmed.slice(start, i);
    };

    const parseNumber = (): number => {
      const start = i;
      if (trimmed[i] === '-') i++;
      while (i < len && /[0-9.eE+-]/.test(trimmed[i])) i++;
      const numStr = trimmed.slice(start, i);
      const n = Number(numStr);
      if (Number.isNaN(n)) throw new Error(`Invalid number "${numStr}" at position ${start}`);
      return n;
    };

    const parseValue = (): unknown => {
      skipWhitespaceAndComments();
      if (i >= len) throw new Error('Unexpected end of input');
      const ch = trimmed[i];
      if (ch === '{') return parseObject();
      if (ch === '[') return parseArray();
      if (ch === '"' || ch === "'") return parseString(ch);
      if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber();
      const ident = parseIdentifier();
      if (ident === 'true') return true;
      if (ident === 'false') return false;
      if (ident === 'null') return null;
      throw new Error(`Unexpected token "${ident || ch}" at position ${i}`);
    };

    const parseArray = (): unknown[] => {
      i++; // '['
      const arr: unknown[] = [];
      while (i < len) {
        skipWhitespaceAndComments();
        if (trimmed[i] === ']') {
          i++;
          return arr;
        }
        arr.push(parseValue());
        skipWhitespaceAndComments();
        if (trimmed[i] === ',') {
          i++;
        } else if (trimmed[i] === ']') {
          i++;
          return arr;
        } else {
          throw new Error(`Expected ',' or ']' in array at position ${i}`);
        }
      }
      throw new Error('Unterminated array');
    };

    const parseObject = (): Record<string, unknown> => {
      i++; // '{'
      const obj: Record<string, unknown> = {};
      while (i < len) {
        skipWhitespaceAndComments();
        if (trimmed[i] === '}') {
          i++;
          return obj;
        }
        let key: string;
        if (trimmed[i] === '"' || trimmed[i] === "'") {
          key = parseString(trimmed[i] as '"' | "'");
        } else {
          key = parseIdentifier();
          if (!key) throw new Error(`Expected property key at position ${i}`);
        }
        skipWhitespaceAndComments();
        if (trimmed[i] !== ':') {
          throw new Error(`Expected ':' after key "${key}" at position ${i}`);
        }
        i++;
        obj[key] = parseValue();
        skipWhitespaceAndComments();
        if (trimmed[i] === ',') {
          i++;
        } else if (trimmed[i] === '}') {
          i++;
          return obj;
        } else {
          throw new Error(`Expected ',' or '}' after property "${key}" at position ${i}`);
        }
      }
      throw new Error('Unterminated object');
    };

    const result = parseValue();
    skipWhitespaceAndComments();
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      return { value: null, error: 'Top-level value must be a JSON object (e.g. { signal: [...] })' };
    }
    return { value: result as Record<string, unknown>, error: null };
  } catch (err) {
    return {
      value: null,
      error: err instanceof Error ? err.message : 'Syntax parse error',
    };
  }
}
