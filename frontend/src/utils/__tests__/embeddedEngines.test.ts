import { describe, expect, it } from 'vitest';
import {
  CRC_PRESETS,
  computeCrc,
  computeChecksums,
  generateCrcCCode,
  generateCrcTable,
  parseInputData,
  reflectBits,
} from '../crc';
import {
  extractBits,
  formatHex,
  insertBits,
  parseNumericInput,
  toSignedBigInt,
  toggleBit,
} from '../register';
import {
  calculateUartBaud,
  matchE24VoltageDivider,
  ntcAdcToTemp,
  ntcTempToAdc,
  solveMcuTimer,
} from '../hardwareCalc';
import {
  convertRgbaToEmbeddedAsset,
  generateIntelHex,
  parseIntelHex,
} from '../assetConverter';
import { parseWaveDromSource, WAVEDROM_TEMPLATES } from '../wavedromTemplates';

describe('CRC & Checksum Engine', () => {
  const checkBytes = new TextEncoder().encode('123456789');

  it('matches standard CRC check values for "123456789"', () => {
    const expected: Record<string, number> = {
      'CRC-8': 0xf4,
      'CRC-8/MAXIM (1-Wire)': 0xa1,
      'CRC-16/MODBUS': 0x4b37,
      'CRC-16/CCITT-FALSE': 0x29b1,
      'CRC-16/XMODEM': 0x31c3,
      'CRC-16/IBM (ARC)': 0xbb3d,
      'CRC-16/KERMIT': 0x2189,
      'CRC-32 (IEEE 802.3)': 0xcbf43926,
      'CRC-32/MPEG-2 (STM32 Hardware)': 0x0376e6e7,
      'CRC-32C (Castagnoli)': 0xe3069283,
    };

    for (const [name, expVal] of Object.entries(expected)) {
      const preset = CRC_PRESETS.find((p) => p.name === name);
      expect(preset, `Preset ${name} should exist`).toBeDefined();
      expect(computeCrc(checkBytes, preset!), `CRC mismatch for ${name}`).toBe(expVal);
    }
  });

  it('lookup table calculation matches direct bitwise calculation for all presets', () => {
    for (const cfg of CRC_PRESETS) {
      const table = generateCrcTable(cfg);
      let crc = cfg.refIn ? reflectBits(cfg.init, cfg.width) : cfg.init;
      const mask = cfg.width === 8 ? 0xff : cfg.width === 16 ? 0xffff : 0xffffffff;
      crc = (crc & mask) >>> 0;

      for (const b of checkBytes) {
        if (cfg.refIn) {
          crc =
            cfg.width === 8
              ? table[(crc ^ b) & 0xff]
              : ((crc >>> 8) ^ table[(crc ^ b) & 0xff]) >>> 0;
        } else {
          crc =
            cfg.width === 8
              ? table[(crc ^ b) & 0xff]
              : (((crc << 8) >>> 0) ^ table[((crc >>> (cfg.width - 8)) ^ b) & 0xff]) >>> 0;
        }
        crc = (crc & mask) >>> 0;
      }
      if (cfg.refIn !== cfg.refOut) {
        crc = reflectBits(crc, cfg.width);
      }
      crc = ((crc ^ cfg.xorOut) & mask) >>> 0;
      expect(crc, `Table mismatch for ${cfg.name}`).toBe(computeCrc(checkBytes, cfg));

      const cCodeTable = generateCrcCCode(cfg, 'table');
      const cCodeBit = generateCrcCCode(cfg, 'bitwise');
      expect(cCodeTable).toContain('_table[256]');
      expect(cCodeBit).toContain('_calc(');
    }
  });

  it('parses hex streams and computes checksums accurately', () => {
    const parsed = parseInputData('01 03 00 00 00 0A', 'hex');
    expect(parsed.error).toBeNull();
    expect(Array.from(parsed.bytes)).toEqual([0x01, 0x03, 0x00, 0x00, 0x00, 0x0a]);
    const modbus = CRC_PRESETS.find((p) => p.name === 'CRC-16/MODBUS')!;
    expect(computeCrc(parsed.bytes, modbus)).toBe(0xcdc5);

    const cs = computeChecksums(parsed.bytes);
    expect(cs.sum8).toBe(0x0e);
    expect(cs.twosComp8).toBe(0xf2);
    expect(cs.xor8).toBe(0x08);
  });
});

describe('Register / Bitfield 64-bit Engine', () => {
  it('handles 64-bit MSB operations without floating-point precision loss', () => {
    const zero = 0n;
    const msbSet = toggleBit(zero, 63, 64);
    expect(formatHex(msbSet, 64)).toBe('0x8000000000000000');
    expect(toSignedBigInt(msbSet, 64)).toBe(-9223372036854775808n);

    const inserted = insertBits(msbSet, 0x15n, 7, 3, 64);
    expect(extractBits(inserted, 7, 3)).toBe(0x15n);
    expect(parseNumericInput('0xDEADBEEF_CAFEBABE', 64)).toBe(0xdeadbeefcafebaben);
  });
});

describe('Hardware Peripheral & Circuit Calculators', () => {
  it('solves MCU Timer PSC/ARR accurately', () => {
    const sols = solveMcuTimer(72, 1000, 65535, 65535);
    expect(sols.length).toBeGreaterThan(0);
    expect(Math.abs(sols[0].errorPpm)).toBeLessThan(0.01);
    expect((sols[0].psc + 1) * (sols[0].arr + 1)).toBe(72000);
  });

  it('restricts PSC to powers of 2 in power_of_2 mode for MFT/LPTMR', () => {
    // 80 MHz CVM APB -> 1 kHz (idealTotal = 80000, needs >= 2 divider in 16-bit ARR)
    const sols = solveMcuTimer(80, 1000, 65535, 65535, 10, 'power_of_2');
    expect(sols.length).toBeGreaterThan(0);
    for (const s of sols) {
      const div = s.psc + 1;
      expect(div).toBe(s.pscDiv);
      expect((div & (div - 1)) === 0).toBe(true);
      expect(s.pscExp).toBeDefined();
    }
    expect(Math.abs(sols[0].errorPpm)).toBeLessThan(0.01);
    expect(sols[0].pscDiv).toBe(2); // 2 * 40000 = 80000 exact with highest PWM resolution
  });

  it('computes STM32 UART fractional BRR accurately', () => {
    // 72MHz / (16 * 115200) = 39.0625 => Mantissa=39 (0x27), Fraction=1 => BRR=0x0271
    const res = calculateUartBaud(72, 115200, 16, true);
    expect(res.mantissa).toBe(39);
    expect(res.fraction).toBe(1);
    expect(res.brrHex).toBe('0x0271');
    expect(Math.abs(res.errorPercent)).toBeLessThan(0.01);
    expect(res.status).toBe('safe');
  });

  it('evaluates UART total error with clock drift against tolerance threshold', () => {
    // 8 MHz CVM SIRC @ 115200 with crystal ±50 ppm (0.005%) vs ±2% threshold
    const xtal = calculateUartBaud(8, 115200, 16, true, 0.005, 2.0);
    expect(xtal.clockDriftPercent).toBeCloseTo(0.005, 4);
    expect(xtal.totalErrorPercent).toBeCloseTo(Math.abs(xtal.errorPercent) + 0.005, 4);
    expect(xtal.status).toBe('safe');

    // Internal RC ±2.0% + quantization error exceeds ±2.0% LIN/UART tolerance => fail
    const rc = calculateUartBaud(8, 115200, 16, true, 2.0, 2.0);
    expect(rc.totalErrorPercent).toBeGreaterThan(2.0);
    expect(rc.marginPercent).toBeLessThan(0);
    expect(rc.status).toBe('fail');
  });

  it('matches E24 standard resistor voltage divider', () => {
    const matches = matchE24VoltageDivider(12, 3.3, 1000, 100000);
    expect(matches.length).toBeGreaterThan(0);
    expect(Math.abs(matches[0].errorPercent)).toBeLessThan(1.0);
  });

  it('performs NTC temperature <-> ADC round-trip cleanly', () => {
    const params = {
      r25Ohm: 10000,
      beta: 3950,
      rFixedOhm: 10000,
      vref: 3.3,
      adcBits: 12,
      topology: 'ntc_bottom' as const,
    };
    const at25 = ntcTempToAdc(25, params);
    expect(at25.rNtcOhm).toBeCloseTo(10000, 3);
    expect(at25.adcRaw).toBe(2048);

    const back = ntcAdcToTemp(at25.adcRaw, params);
    expect(back.tempC).toBeCloseTo(25, 1);
  });
});

describe('Embedded Asset & Intel HEX Converter', () => {
  it('round-trips Intel HEX with extended linear address 0x08000000', () => {
    const original = new Uint8Array([0x00, 0x50, 0x00, 0x20, 0x09, 0x01, 0x00, 0x08, 0xaa, 0x55]);
    const hexStr = generateIntelHex(original, 0x08000000, 8);
    const parsed = parseIntelHex(hexStr);
    expect(parsed.error).toBeNull();
    expect(parsed.baseAddress).toBe(0x08000000);
    expect(Array.from(parsed.bytes)).toEqual(Array.from(original));
  });

  it('converts RGBA pixels to 1-bit SSD1306 page bitmap', () => {
    // 8x8 white top row, black others
    const rgba = new Uint8ClampedArray(8 * 8 * 4);
    for (let x = 0; x < 8; x++) {
      rgba[x * 4] = 255;
      rgba[x * 4 + 1] = 255;
      rgba[x * 4 + 2] = 255;
      rgba[x * 4 + 3] = 255;
    }
    const res = convertRgbaToEmbeddedAsset(rgba, {
      width: 8,
      height: 8,
      mode: 'mono_vert_page',
      threshold: 128,
      invert: false,
      dither: false,
      varName: 'oled_icon',
    });
    // Each of the 8 columns has only row 0 lit -> bit 0 = 1 -> 0x01
    expect(Array.from(res.bytes)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });
});

describe('WaveDrom Relaxed Parser', () => {
  it('parses all built-in WaveDrom templates without eval', () => {
    for (const tpl of WAVEDROM_TEMPLATES) {
      const res = parseWaveDromSource(tpl.source);
      expect(res.error, `Template ${tpl.id} failed: ${res.error}`).toBeNull();
      expect(Array.isArray(res.value?.signal)).toBe(true);
    }
  });
});
