import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CAN_PRESETS,
  CanSignal,
  decodeSignal,
  detectBitConflicts,
  encodeSignal,
  exportDbcSnippet,
  generateCanCCode,
  getSignalBitPositions,
  parseCanPayloadHex,
  parseDbcSnippet,
  physicalToRaw,
} from '../canSignal';

describe('CAN / CAN-FD Signal Codec Engine', () => {
  it('handles Intel aligned and cross-byte unsigned/signed signals accurately', () => {
    const sigUnsigned: CanSignal = {
      id: 's1',
      name: 'Intel12',
      startBit: 4,
      length: 12,
      byteOrder: 'intel',
      isSigned: false,
      factor: 1,
      offset: 0,
      min: 0,
      max: 4095,
      unit: '',
    };
    const sigSigned: CanSignal = {
      ...sigUnsigned,
      id: 's2',
      name: 'IntelSigned12',
      isSigned: true,
      min: -2048,
      max: 2047,
    };

    // Write 0xABC into bits [4..15] -> Byte0 high nibble = 0xC (0xC0), Byte1 = 0xAB
    const encoded = encodeSignal(new Uint8Array(8), sigUnsigned, 0xabcn);
    expect(encoded[0]).toBe(0xc0);
    expect(encoded[1]).toBe(0xab);
    expect(decodeSignal(encoded, sigUnsigned).rawValue).toBe(0xabcn);

    // Encode -100 into signed 12-bit Intel signal
    const encodedNeg = encodeSignal(new Uint8Array(8), sigSigned, -100n);
    expect(decodeSignal(encodedNeg, sigSigned).rawValue).toBe(-100n);
  });

  it('handles Motorola Vector DBC MSB convention accurately (aligned & cross-byte)', () => {
    // 7|16@0+ => Byte 0 is MSB, Byte 1 is LSB
    const mot16: CanSignal = {
      id: 'm1',
      name: 'Mot16',
      startBit: 7,
      length: 16,
      byteOrder: 'motorola',
      isSigned: false,
      factor: 0.1,
      offset: 0,
      min: 0,
      max: 6553.5,
      unit: 'V',
    };
    const bytes = new Uint8Array([0x12, 0x34, 0, 0, 0, 0, 0, 0]);
    const decoded = decodeSignal(bytes, mot16);
    expect(decoded.rawValue).toBe(0x1234n);
    expect(decoded.physicalValue).toBeCloseTo(466.0, 4);

    // 3|12@0+ => MSB at Byte0 bit3 -> Byte0[3:0] = high 4 bits, Byte1[7:0] = low 8 bits
    const mot12: CanSignal = {
      id: 'm2',
      name: 'Mot12',
      startBit: 3,
      length: 12,
      byteOrder: 'motorola',
      isSigned: false,
      factor: 1,
      offset: 0,
      min: 0,
      max: 4095,
      unit: '',
    };
    const layout12 = getSignalBitPositions(3, 12, 'motorola', 8);
    expect(layout12.msbBit).toBe(3);
    expect(layout12.lsbBit).toBe(8);
    const enc12 = encodeSignal(new Uint8Array(8), mot12, 0xabcn);
    expect(enc12[0] & 0x0f).toBe(0x0a);
    expect(enc12[1]).toBe(0xbc);
    expect(decodeSignal(enc12, mot12).rawValue).toBe(0xabcn);

    // Signed negative 12-bit Motorola
    const mot12Signed: CanSignal = { ...mot12, isSigned: true, min: -2048, max: 2047 };
    const encNeg = encodeSignal(new Uint8Array(8), mot12Signed, -250n);
    expect(decodeSignal(encNeg, mot12Signed).rawValue).toBe(-250n);
  });

  it('supports CAN-FD 64-byte high-offset signals and physical scaling/clamping', () => {
    const fdSig: CanSignal = {
      id: 'fd1',
      name: 'HighOffset',
      startBit: 59 * 8 + 7, // Byte 59 MSB
      length: 16,
      byteOrder: 'motorola',
      isSigned: false,
      factor: 0.25,
      offset: -50,
      min: -50,
      max: 16333.75,
      unit: 'kPa',
    };
    const raw = physicalToRaw(100.5, fdSig); // (100.5 - (-50)) / 0.25 = 602
    expect(raw).toBe(602n);

    const frame = encodeSignal(new Uint8Array(64), fdSig, raw);
    const dec = decodeSignal(frame, fdSig);
    expect(dec.rawValue).toBe(602n);
    expect(dec.physicalValue).toBeCloseTo(100.5, 4);
    expect(dec.outOfBounds).toBe(false);
  });

  it('detects overlapping signal bit conflicts and decodes built-in BMS preset', () => {
    const bms = BUILTIN_CAN_PRESETS[0];
    const parsed = parseCanPayloadHex(bms.defaultHex, bms.dlc);
    expect(parsed.error).toBeNull();
    expect(detectBitConflicts(bms.signals, bms.dlc).conflictBits).toEqual([]);

    // PackVoltage = 0x0E10 = 3600 -> 360.0 V
    const packV = decodeSignal(parsed.bytes, bms.signals[0]);
    expect(packV.physicalValue).toBeCloseTo(360.0, 2);

    // SOC = 0xA4 = 164 -> 82.0 %
    const soc = decodeSignal(parsed.bytes, bms.signals[2]);
    expect(soc.physicalValue).toBeCloseTo(82.0, 2);

    // Deliberately create conflict
    const dup: CanSignal = { ...bms.signals[0], id: 'dup', name: 'OverlapSig', length: 4 };
    const conflicts = detectBitConflicts([...bms.signals, dup], bms.dlc);
    expect(conflicts.conflictBits.length).toBe(4);
    expect(conflicts.conflictSignals).toContain('OverlapSig');
  });

  it('parses and exports Vector DBC snippets (including 29-bit Ext ID & VAL_) and generates C code', () => {
    const j1939 = BUILTIN_CAN_PRESETS[3];
    const dbcText = exportDbcSnippet(j1939);
    expect(dbcText).toContain('BO_ 2364539904 J1939_EEC1: 8 EMS');

    const parsed = parseDbcSnippet(dbcText + '\nVAL_ 2364539904 EngTorqueMode 0 "LowIdle" 1 "AcceleratorPedal" ;');
    expect(parsed.error).toBeNull();
    expect(parsed.message?.isExtended).toBe(true);
    expect(parsed.message?.canId).toBe(0x0cf00400);
    expect(parsed.message?.signals[0].valueTable?.[1]).toBe('AcceleratorPedal');

    const cCode = generateCanCCode(j1939);
    expect(cCode).toContain('J1939_EEC1_decode');
    expect(cCode).toContain('J1939_EEC1_encode');
    expect(cCode).toContain('EngineSpeed');
  });
});
