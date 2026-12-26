// ==========================================
// 1. MCU Timer PSC / ARR Solver
// ==========================================
export type TimerPscMode = 'any' | 'power_of_2';

export interface TimerSolution {
  psc: number;
  pscDiv: number;
  pscExp?: number;
  arr: number;
  actualFreqHz: number;
  actualPeriodUs: number;
  errorPercent: number;
  errorPpm: number;
  pwmBits: number;
}

export function solveMcuTimer(
  clockMhz: number,
  targetFreqHz: number,
  arrMax: number = 65535,
  pscMax: number = 65535,
  limit: number = 10,
  pscMode: TimerPscMode = 'any',
): TimerSolution[] {
  if (clockMhz <= 0 || targetFreqHz <= 0) return [];
  const fClk = clockMhz * 1_000_000;
  const idealTotal = fClk / targetFreqHz;
  if (idealTotal < 1) return [];

  const maxTotal = (pscMax + 1) * (arrMax + 1);
  if (idealTotal > maxTotal * 1.1) return [];

  const seen = new Set<string>();
  const candidates: TimerSolution[] = [];

  const addCandidate = (psc: number, arr: number) => {
    if (psc < 0 || psc > pscMax || arr < 0 || arr > arrMax) return;
    const key = `${psc}:${arr}`;
    if (seen.has(key)) return;
    seen.add(key);
    const pscDiv = psc + 1;
    const pscExp = (pscDiv & (pscDiv - 1)) === 0 ? Math.round(Math.log2(pscDiv)) : undefined;
    const total = pscDiv * (arr + 1);
    const actualFreqHz = fClk / total;
    const errorRatio = (actualFreqHz - targetFreqHz) / targetFreqHz;
    candidates.push({
      psc,
      pscDiv,
      pscExp,
      arr,
      actualFreqHz,
      actualPeriodUs: 1_000_000 / actualFreqHz,
      errorPercent: errorRatio * 100,
      errorPpm: errorRatio * 1_000_000,
      pwmBits: Math.log2(arr + 1),
    });
  };

  if (pscMode === 'power_of_2') {
    for (let k = 0; ; k++) {
      const div = 2 ** k;
      if (div - 1 > pscMax) break;
      const rawArr = idealTotal / div;
      const arrCandidates = [Math.floor(rawArr), Math.round(rawArr), Math.ceil(rawArr)];
      for (const arrFactor of arrCandidates) {
        if (arrFactor >= 1 && arrFactor <= arrMax + 1) {
          addCandidate(div - 1, arrFactor - 1);
        }
      }
    }
  } else {
    // Phase 1: Try exact divisors for integers around idealTotal
    const roundedTotal = Math.round(idealTotal);
    const deltaRange = Math.min(200, Math.max(5, Math.ceil(roundedTotal * 0.002)));
    const minPscFactor = Math.max(1, Math.ceil(roundedTotal / (arrMax + 1)));
    const maxPscFactor = Math.min(pscMax + 1, roundedTotal);

    // Fast divisor search for exact or near-exact totals
    for (let offset = 0; offset <= Math.min(deltaRange, 60); offset++) {
      const targets = offset === 0 ? [roundedTotal] : [roundedTotal - offset, roundedTotal + offset];
      for (const N of targets) {
        if (N < 1) continue;
        const root = Math.floor(Math.sqrt(N));
        for (let d = 1; d <= Math.min(root, pscMax + 1); d++) {
          if (N % d === 0) {
            const q = N / d;
            if (d <= pscMax + 1 && q <= arrMax + 1) addCandidate(d - 1, q - 1);
            if (q <= pscMax + 1 && d <= arrMax + 1) addCandidate(q - 1, d - 1);
          }
        }
        if (candidates.length >= 120 && offset > 4) break;
      }
      if (candidates.length >= 120 && offset > 4) break;
    }

    // Phase 2: Direct scan of PSC for best ARR (great for fractional targetFreqHz & high-resolution PWM)
    const scanCount = Math.min(pscMax + 1 - minPscFactor + 1, 8000);
    const step = Math.max(1, Math.floor((maxPscFactor - minPscFactor + 1) / scanCount));
    for (let pscFactor = minPscFactor; pscFactor <= maxPscFactor; pscFactor += step) {
      const arrFactor = Math.round(idealTotal / pscFactor);
      if (arrFactor >= 1 && arrFactor <= arrMax + 1) {
        addCandidate(pscFactor - 1, arrFactor - 1);
      }
    }

    // Always check classic decimal prescalers (e.g., 1MHz / 100kHz / 10kHz tick)
    const classicPscs = [0, 1, 3, 7, 15, 31, 63, 71, 83, 99, 119, 167, 239, 479, 999, 7199, 8399, 16799];
    for (const psc of classicPscs) {
      if (psc > pscMax) continue;
      const arrFactor = Math.round(idealTotal / (psc + 1));
      if (arrFactor >= 1 && arrFactor <= arrMax + 1) {
        addCandidate(psc, arrFactor - 1);
      }
    }
  }

  candidates.sort((a, b) => {
    const errDiff = Math.abs(a.errorPpm) - Math.abs(b.errorPpm);
    if (Math.abs(errDiff) > 0.01) return errDiff;
    // Prefer higher ARR (better PWM resolution) when error is tied
    return b.arr - a.arr;
  });

  return candidates.slice(0, limit);
}

// ==========================================
// 2. UART Baudrate Error Calculator
// ==========================================
export interface UartClockDriftPreset {
  id: string;
  label: string;
  driftPercent: number;
}

export const UART_CLOCK_DRIFT_PRESETS: UartClockDriftPreset[] = [
  { id: 'ideal', label: 'Ideal Clock (0 ppm)', driftPercent: 0 },
  { id: 'xtal_50ppm', label: 'External Crystal ±50 ppm (±0.005%)', driftPercent: 0.005 },
  { id: 'xtal_100ppm', label: 'Industrial Crystal ±100 ppm (±0.01%)', driftPercent: 0.01 },
  { id: 'rc_0_5', label: 'Calibrated Internal RC ±0.5%', driftPercent: 0.5 },
  { id: 'rc_1_0', label: 'Internal RC ±1.0% (Typical SIRC)', driftPercent: 1.0 },
  { id: 'rc_2_0', label: 'Internal RC ±2.0% (Full-Temp HIRC)', driftPercent: 2.0 },
  { id: 'rc_3_0', label: 'Wide-Temp Internal RC ±3.0%', driftPercent: 3.0 },
];

export interface UartTolerancePreset {
  id: string;
  label: string;
  tolerancePercent: number;
}

export const UART_TOLERANCE_PRESETS: UartTolerancePreset[] = [
  { id: 'lin_master', label: 'LIN Master Spec (±0.5%)', tolerancePercent: 0.5 },
  { id: 'lin_slave_strict', label: 'LIN Slave Strict (±1.5%)', tolerancePercent: 1.5 },
  { id: 'uart_lin_std', label: 'LIN / Standard UART (±2.0%)', tolerancePercent: 2.0 },
  { id: 'uart_relaxed', label: 'Relaxed Async UART (±2.5%)', tolerancePercent: 2.5 },
];

export interface UartBaudResult {
  targetBaud: number;
  actualBaud: number;
  errorPercent: number;
  clockDriftPercent: number;
  totalErrorPercent: number;
  tolerancePercent: number;
  marginPercent: number;
  usartDivExact: number;
  brrHex: string;
  mantissa: number;
  fraction: number;
  status: 'safe' | 'warn' | 'fail';
}

export function calculateUartBaud(
  pclkMhz: number,
  targetBaud: number,
  oversampling: 16 | 8 = 16,
  fractionalBrr: boolean = true,
  clockDriftPercent: number = 0,
  tolerancePercent: number = 2.0,
): UartBaudResult {
  const pclk = pclkMhz * 1_000_000;
  const usartDivExact = pclk / (oversampling * targetBaud);

  let mantissa: number;
  let fraction: number;
  let effectiveDiv: number;
  let brrValue: number;

  if (fractionalBrr) {
    // STM32 fractional baudrate generator
    const fracScale = oversampling; // 16 for OVER8=0, 8 for OVER8=1
    const scaled = Math.round(usartDivExact * fracScale);
    mantissa = Math.floor(scaled / fracScale);
    fraction = scaled % fracScale;
    effectiveDiv = mantissa + fraction / fracScale;
    brrValue = (mantissa << 4) | (oversampling === 8 ? fraction & 0x7 : fraction & 0xf);
  } else {
    // Standard integer divider (AVR / 8051 / generic UART)
    mantissa = Math.max(1, Math.round(usartDivExact));
    fraction = 0;
    effectiveDiv = mantissa;
    brrValue = mantissa;
  }

  const actualBaud = effectiveDiv > 0 ? pclk / (oversampling * effectiveDiv) : 0;
  const errorPercent = targetBaud > 0 ? ((actualBaud - targetBaud) / targetBaud) * 100 : 0;
  const absQuantErr = Math.abs(errorPercent);
  const absDrift = Math.abs(clockDriftPercent);
  const safeTolerance = Math.max(0.001, Math.abs(tolerancePercent));
  const totalErrorPercent = absQuantErr + absDrift;
  const marginPercent = safeTolerance - totalErrorPercent;
  const status: 'safe' | 'warn' | 'fail' =
    totalErrorPercent > safeTolerance
      ? 'fail'
      : totalErrorPercent > safeTolerance * 0.75
        ? 'warn'
        : 'safe';

  return {
    targetBaud,
    actualBaud,
    errorPercent,
    clockDriftPercent: absDrift,
    totalErrorPercent,
    tolerancePercent: safeTolerance,
    marginPercent,
    usartDivExact,
    brrHex: '0x' + (brrValue >>> 0).toString(16).toUpperCase().padStart(4, '0'),
    mantissa,
    fraction,
    status,
  };
}

// ==========================================
// 3. Voltage Divider & E24 Standard Matcher
// ==========================================
const E24_BASE = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
  3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];

export interface DividerMatch {
  r1Ohm: number;
  r2Ohm: number;
  actualVout: number;
  errorPercent: number;
  currentMa: number;
  powerMw: number;
  theveninOhm: number;
}

export function formatResistance(ohms: number): string {
  if (ohms >= 1_000_000) return `${+(ohms / 1_000_000).toFixed(2)} MΩ`;
  if (ohms >= 1_000) return `${+(ohms / 1_000).toFixed(2)} kΩ`;
  return `${+ohms.toFixed(1)} Ω`;
}

export function matchE24VoltageDivider(
  vin: number,
  targetVout: number,
  minR: number = 1000,
  maxR: number = 100_000,
  limit: number = 10,
): DividerMatch[] {
  if (vin <= 0 || targetVout <= 0 || targetVout >= vin) return [];

  const resistors: number[] = [];
  for (let exp = 1; exp <= 6; exp++) {
    const mult = Math.pow(10, exp);
    for (const base of E24_BASE) {
      const val = Math.round(base * mult * 10) / 10;
      if (val >= minR && val <= maxR) {
        resistors.push(val);
      }
    }
  }

  const targetRatio = targetVout / vin;
  const results: DividerMatch[] = [];

  for (const r1 of resistors) {
    // Ideal r2 = r1 * ratio / (1 - ratio)
    const idealR2 = (r1 * targetRatio) / (1 - targetRatio);
    // Find closest r2 values
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < resistors.length; i++) {
      const diff = Math.abs(resistors[i] - idealR2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    const r2 = resistors[bestIdx];
    const actualVout = (vin * r2) / (r1 + r2);
    const errorPercent = ((actualVout - targetVout) / targetVout) * 100;
    const currentMa = (vin / (r1 + r2)) * 1000;
    const powerMw = vin * currentMa;
    const theveninOhm = (r1 * r2) / (r1 + r2);
    results.push({
      r1Ohm: r1,
      r2Ohm: r2,
      actualVout,
      errorPercent,
      currentMa,
      powerMw,
      theveninOhm,
    });
  }

  results.sort((a, b) => {
    const diff = Math.abs(a.errorPercent) - Math.abs(b.errorPercent);
    if (Math.abs(diff) > 0.001) return diff;
    return a.theveninOhm - b.theveninOhm;
  });

  return results.slice(0, limit);
}

// ==========================================
// 4. ADC & NTC Thermistor Calculator + C LUT
// ==========================================
export type NtcTopology = 'ntc_bottom' | 'ntc_top';

export interface NtcParams {
  r25Ohm: number;       // e.g. 10000 (10kΩ @ 25°C)
  beta: number;         // e.g. 3950 K
  rFixedOhm: number;    // series pull-up / pull-down resistor
  vref: number;         // e.g. 3.3 V
  adcBits: number;      // e.g. 12
  topology: NtcTopology; // ntc_bottom: VCC-Rfixed-ADC-NTC-GND; ntc_top: VCC-NTC-ADC-Rfixed-GND
}

export function ntcTempToResistance(tempC: number, r25Ohm: number, beta: number): number {
  const tK = tempC + 273.15;
  const t0 = 298.15; // 25°C
  return r25Ohm * Math.exp(beta * (1 / tK - 1 / t0));
}

export function ntcResistanceToTemp(rNtcOhm: number, r25Ohm: number, beta: number): number {
  if (rNtcOhm <= 0) return NaN;
  const invT = 1 / 298.15 + Math.log(rNtcOhm / r25Ohm) / beta;
  return 1 / invT - 273.15;
}

export function ntcTempToAdc(tempC: number, params: NtcParams): {
  rNtcOhm: number;
  voltage: number;
  adcRaw: number;
} {
  const rNtc = ntcTempToResistance(tempC, params.r25Ohm, params.beta);
  const maxAdc = (1 << params.adcBits) - 1;
  const ratio =
    params.topology === 'ntc_bottom'
      ? rNtc / (params.rFixedOhm + rNtc)
      : params.rFixedOhm / (params.rFixedOhm + rNtc);
  const voltage = ratio * params.vref;
  const adcRaw = Math.round(ratio * maxAdc);
  return { rNtcOhm: rNtc, voltage, adcRaw };
}

export function ntcAdcToTemp(adcRaw: number, params: NtcParams): {
  rNtcOhm: number;
  voltage: number;
  tempC: number;
} {
  const maxAdc = (1 << params.adcBits) - 1;
  const clamped = Math.max(1, Math.min(maxAdc - 1, adcRaw));
  const ratio = clamped / maxAdc;
  const voltage = ratio * params.vref;
  const rNtc =
    params.topology === 'ntc_bottom'
      ? (params.rFixedOhm * ratio) / (1 - ratio)
      : (params.rFixedOhm * (1 - ratio)) / ratio;
  const tempC = ntcResistanceToTemp(rNtc, params.r25Ohm, params.beta);
  return { rNtcOhm: rNtc, voltage, tempC };
}

export function generateNtcCLut(
  params: NtcParams,
  minTempC: number,
  maxTempC: number,
  stepC: number,
): string {
  const step = Math.max(1, Math.round(stepC));
  const temps: number[] = [];
  const adcs: number[] = [];
  for (let t = minTempC; t <= maxTempC; t += step) {
    temps.push(t);
    adcs.push(ntcTempToAdc(t, params).adcRaw);
  }

  const rows: string[] = [];
  for (let i = 0; i < adcs.length; i += 10) {
    const chunk = adcs
      .slice(i, i + 10)
      .map((v) => String(v).padStart(4, ' '))
      .join(', ');
    rows.push(`    ${chunk}${i + 10 < adcs.length ? ',' : ''} /* ${temps[i]}°C .. ${temps[Math.min(i + 9, temps.length - 1)]}°C */`);
  }

  const descending = params.topology === 'ntc_bottom';
  const compareOp = descending ? '>=' : '<=';

  return `/*
 * NTC Temperature Lookup Table (Generated by EmbedBox)
 * R25 = ${params.r25Ohm} Ohm, B = ${params.beta} K, R_fixed = ${params.rFixedOhm} Ohm
 * ADC = ${params.adcBits}-bit, Topology = ${params.topology === 'ntc_bottom' ? 'VCC - R_fixed - ADC - NTC - GND (ADC decreases with Temp)' : 'VCC - NTC - ADC - R_fixed - GND (ADC increases with Temp)'}
 * Range = ${minTempC}°C to ${temps[temps.length - 1]}°C, Step = ${step}°C (${adcs.length} points)
 */
#include <stdint.h>

#define NTC_LUT_MIN_TEMP_C   (${minTempC})
#define NTC_LUT_STEP_C       (${step})
#define NTC_LUT_COUNT        (${adcs.length}U)

static const uint16_t ntc_adc_lut[NTC_LUT_COUNT] = {
${rows.join('\n')}
};

/* Returns temperature x10 (in 0.1°C units, integer-only without floating point) */
int16_t ntc_adc_to_temp_x10(uint16_t adc_val)
{
    if (adc_val ${descending ? '>=' : '<='} ntc_adc_lut[0]) {
        return (int16_t)(NTC_LUT_MIN_TEMP_C * 10);
    }
    if (adc_val ${descending ? '<=' : '>='} ntc_adc_lut[NTC_LUT_COUNT - 1]) {
        return (int16_t)((NTC_LUT_MIN_TEMP_C + (int)(NTC_LUT_COUNT - 1) * NTC_LUT_STEP_C) * 10);
    }
    for (uint16_t i = 0; i < NTC_LUT_COUNT - 1; i++) {
        uint16_t a0 = ntc_adc_lut[i];
        uint16_t a1 = ntc_adc_lut[i + 1];
        if (adc_val ${compareOp} a1) {
            int32_t diff = (int32_t)a0 - (int32_t)a1;
            int32_t offset = (int32_t)a0 - (int32_t)adc_val;
            int32_t interp = (diff != 0) ? (offset * NTC_LUT_STEP_C * 10) / diff : 0;
            return (int16_t)((NTC_LUT_MIN_TEMP_C + (int)i * NTC_LUT_STEP_C) * 10 + interp);
        }
    }
    return 0;
}`;
}
