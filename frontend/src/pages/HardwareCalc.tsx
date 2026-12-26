import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  NtcTopology,
  TimerPscMode,
  UART_CLOCK_DRIFT_PRESETS,
  UART_TOLERANCE_PRESETS,
  calculateUartBaud,
  formatResistance,
  generateNtcCLut,
  matchE24VoltageDivider,
  ntcAdcToTemp,
  ntcTempToAdc,
  solveMcuTimer,
} from '../utils/hardwareCalc';
import { CodeBlock } from '../components/CodeBlock';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

type CalcTab = 'timer' | 'uart' | 'divider' | 'ntc';

interface HardwarePresetPayload {
  activeTab: CalcTab;
  timerClkMhz: number;
  timerTargetFreq: number;
  timerIs32Bit: boolean;
  timerPscMode?: TimerPscMode;
  uartPclkMhz: number;
  uartCustomBaud: number;
  uartOver8: boolean;
  uartFractional: boolean;
  uartClockDriftPercent?: number;
  uartTolerancePercent?: number;
  divVin: number;
  divVout: number;
  divMinR: number;
  divMaxR: number;
  ntcR25: number;
  ntcBeta: number;
  ntcRFixed: number;
  ntcVref: number;
  ntcBits: number;
  ntcTopology: NtcTopology;
}

const STANDARD_BAUDS = [9600, 10417, 19200, 38400, 57600, 115200, 230400, 460800, 921600, 1000000, 2000000];

export const HardwareCalc: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets } = useWorkspace();

  const [activeTab, setActiveTab] = useState<CalcTab>('timer');

  // Timer state
  const [timerClkMhz, setTimerClkMhz] = useState(72);
  const [timerInputMode, setTimerInputMode] = useState<'freq' | 'period_us'>('freq');
  const [timerTargetFreq, setTimerTargetFreq] = useState(1000);
  const [timerTargetPeriodUs, setTimerTargetPeriodUs] = useState(1000);
  const [timerIs32Bit, setTimerIs32Bit] = useState(false);
  const [timerPscMode, setTimerPscMode] = useState<TimerPscMode>('any');
  const [selectedSolIdx, setSelectedSolIdx] = useState(0);

  // UART state
  const [uartPclkMhz, setUartPclkMhz] = useState(72);
  const [uartCustomBaud, setUartCustomBaud] = useState(115200);
  const [uartOver8, setUartOver8] = useState(false);
  const [uartFractional, setUartFractional] = useState(true);
  const [uartClockDriftPercent, setUartClockDriftPercent] = useState(0.005);
  const [uartTolerancePercent, setUartTolerancePercent] = useState(2.0);

  // Divider state
  const [divVin, setDivVin] = useState(12.0);
  const [divVout, setDivVout] = useState(3.3);
  const [divMinR, setDivMinR] = useState(1000);
  const [divMaxR, setDivMaxR] = useState(100000);

  // ADC & NTC state
  const [ntcR25, setNtcR25] = useState(10000);
  const [ntcBeta, setNtcBeta] = useState(3950);
  const [ntcRFixed, setNtcRFixed] = useState(10000);
  const [ntcVref, setNtcVref] = useState(3.3);
  const [ntcBits, setNtcBits] = useState(12);
  const [ntcTopology, setNtcTopology] = useState<NtcTopology>('ntc_bottom');
  const [ntcTempInput, setNtcTempInput] = useState(25);
  const [ntcAdcInput, setNtcAdcInput] = useState(2048);
  const [lutMinC, setLutMinC] = useState(-20);
  const [lutMaxC, setLutMaxC] = useState(100);
  const [lutStepC, setLutStepC] = useState(5);

  const applyPayload = (p: HardwarePresetPayload) => {
    if (p.activeTab) setActiveTab(p.activeTab);
    if (p.timerClkMhz) setTimerClkMhz(p.timerClkMhz);
    if (p.timerTargetFreq) setTimerTargetFreq(p.timerTargetFreq);
    if (p.timerIs32Bit !== undefined) setTimerIs32Bit(p.timerIs32Bit);
    if (p.timerPscMode !== undefined) setTimerPscMode(p.timerPscMode);
    if (p.uartPclkMhz) setUartPclkMhz(p.uartPclkMhz);
    if (p.uartCustomBaud) setUartCustomBaud(p.uartCustomBaud);
    if (p.uartOver8 !== undefined) setUartOver8(p.uartOver8);
    if (p.uartFractional !== undefined) setUartFractional(p.uartFractional);
    if (p.uartClockDriftPercent !== undefined) setUartClockDriftPercent(p.uartClockDriftPercent);
    if (p.uartTolerancePercent !== undefined) setUartTolerancePercent(p.uartTolerancePercent);
    if (p.divVin) setDivVin(p.divVin);
    if (p.divVout) setDivVout(p.divVout);
    if (p.divMinR) setDivMinR(p.divMinR);
    if (p.divMaxR) setDivMaxR(p.divMaxR);
    if (p.ntcR25) setNtcR25(p.ntcR25);
    if (p.ntcBeta) setNtcBeta(p.ntcBeta);
    if (p.ntcRFixed) setNtcRFixed(p.ntcRFixed);
    if (p.ntcVref) setNtcVref(p.ntcVref);
    if (p.ntcBits) setNtcBits(p.ntcBits);
    if (p.ntcTopology) setNtcTopology(p.ntcTopology);
  };

  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'hardware-calc');
    if (found) applyPayload(found.payload as HardwarePresetPayload);
  }, [searchParams, presets]);

  // Timer solutions
  const effectiveFreq =
    timerInputMode === 'freq'
      ? timerTargetFreq
      : timerTargetPeriodUs > 0
        ? 1_000_000 / timerTargetPeriodUs
        : 0;

  const timerSolutions = useMemo(
    () =>
      solveMcuTimer(
        timerClkMhz,
        effectiveFreq,
        timerIs32Bit ? 0xffffffff : 65535,
        65535,
        12,
        timerPscMode,
      ),
    [timerClkMhz, effectiveFreq, timerIs32Bit, timerPscMode],
  );

  const selectedTimerSol = timerSolutions[Math.min(selectedSolIdx, Math.max(0, timerSolutions.length - 1))];

  const timerCCode = useMemo(() => {
    if (!selectedTimerSol) return '// No valid PSC/ARR combination found — check clock and target frequency range';
    if (timerPscMode === 'power_of_2') {
      const exp = selectedTimerSol.pscExp ?? 0;
      return `/* MFT / LPTMR Power-of-2 Prescaler Config (f_clk = ${timerClkMhz} MHz -> f_actual = ${selectedTimerSol.actualFreqHz.toFixed(4)} Hz, err = ${selectedTimerSol.errorPercent.toFixed(4)}%) */
// Prescaler mode: 2^k only -> actual divider DIV = 2^${exp} = ${selectedTimerSol.pscDiv} (equivalent PSC = ${selectedTimerSol.psc})
#define TIMER_PRESCALER_EXP   (${exp}U)                  /* Prescaler bitfield: 2^${exp} = ${selectedTimerSol.pscDiv} */
#define TIMER_MODULO_CNT      (${selectedTimerSol.arr}U) /* Period count = ${selectedTimerSol.arr + 1}, PWM resolution ~ ${selectedTimerSol.pwmBits.toFixed(1)} bit */`;
    }
    return `/* STM32 HAL Timer Base Init (f_clk = ${timerClkMhz} MHz -> f_actual = ${selectedTimerSol.actualFreqHz.toFixed(4)} Hz, err = ${selectedTimerSol.errorPercent.toFixed(4)}%) */
htim2.Instance               = TIM2;
htim2.Init.Prescaler         = ${selectedTimerSol.psc};      /* Divider = ${selectedTimerSol.psc + 1} */
htim2.Init.CounterMode       = TIM_COUNTERMODE_UP;
htim2.Init.Period            = ${selectedTimerSol.arr};      /* Reload counts = ${selectedTimerSol.arr + 1}, PWM resolution ~ ${selectedTimerSol.pwmBits.toFixed(1)} bit */
htim2.Init.ClockDivision     = TIM_CLOCKDIVISION_DIV1;
htim2.Init.AutoReloadPreload = TIM_AUTORELOAD_PRELOAD_ENABLE;
HAL_TIM_Base_Init(&htim2);`;
  }, [selectedTimerSol, timerClkMhz, timerPscMode]);

  // UART calculations
  const uartCustomRes = useMemo(
    () =>
      calculateUartBaud(
        uartPclkMhz,
        uartCustomBaud,
        uartOver8 ? 8 : 16,
        uartFractional,
        uartClockDriftPercent,
        uartTolerancePercent,
      ),
    [uartPclkMhz, uartCustomBaud, uartOver8, uartFractional, uartClockDriftPercent, uartTolerancePercent],
  );

  const uartTable = useMemo(
    () =>
      STANDARD_BAUDS.map((b) =>
        calculateUartBaud(
          uartPclkMhz,
          b,
          uartOver8 ? 8 : 16,
          uartFractional,
          uartClockDriftPercent,
          uartTolerancePercent,
        ),
      ),
    [uartPclkMhz, uartOver8, uartFractional, uartClockDriftPercent, uartTolerancePercent],
  );

  // Divider calculations
  const dividerMatches = useMemo(
    () => matchE24VoltageDivider(divVin, divVout, divMinR, divMaxR, 12),
    [divVin, divVout, divMinR, divMaxR],
  );

  // NTC calculations
  const ntcParams = useMemo(
    () => ({
      r25Ohm: ntcR25,
      beta: ntcBeta,
      rFixedOhm: ntcRFixed,
      vref: ntcVref,
      adcBits: ntcBits,
      topology: ntcTopology,
    }),
    [ntcR25, ntcBeta, ntcRFixed, ntcVref, ntcBits, ntcTopology],
  );

  const tempToAdcRes = useMemo(
    () => ntcTempToAdc(ntcTempInput, ntcParams),
    [ntcTempInput, ntcParams],
  );
  const adcToTempRes = useMemo(
    () => ntcAdcToTemp(ntcAdcInput, ntcParams),
    [ntcAdcInput, ntcParams],
  );
  const ntcCLutCode = useMemo(
    () => generateNtcCLut(ntcParams, lutMinC, lutMaxC, lutStepC),
    [ntcParams, lutMinC, lutMaxC, lutStepC],
  );

  const tabs: { id: CalcTab; label: string; sub: string }[] = [
    { id: 'timer', label: 'MCU Timer PSC / ARR', sub: 'PWM & Periodic IRQ' },
    { id: 'uart', label: 'UART Baudrate Error', sub: 'BRR & Clock Drift' },
    { id: 'divider', label: 'E24 Voltage Divider', sub: 'ADC Resistor Matcher' },
    { id: 'ntc', label: 'ADC & NTC C LUT', sub: 'Beta Eval & Integer Table' },
  ];

  return (
    <div className="space-y-5">
      <SyncPresetBar<HardwarePresetPayload>
        toolId="hardware-calc"
        defaultSaveName={`Hardware-${activeTab.toUpperCase()}`}
        getCurrentPayload={() => ({
          activeTab,
          timerClkMhz,
          timerTargetFreq,
          timerIs32Bit,
          timerPscMode,
          uartPclkMhz,
          uartCustomBaud,
          uartOver8,
          uartFractional,
          uartClockDriftPercent,
          uartTolerancePercent,
          divVin,
          divVout,
          divMinR,
          divMaxR,
          ntcR25,
          ntcBeta,
          ntcRFixed,
          ntcVref,
          ntcBits,
          ntcTopology,
        })}
        onApplyPreset={applyPayload}
      />

      {/* Sub-tool Tab Switcher */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`text-left px-4 py-3 rounded-xl border transition-all ${
                active
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border hover:border-emerald-500/40'
              }`}
            >
              <div className="text-xs font-semibold">{tab.label}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{tab.sub}</div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MCU Timer PSC / ARR */}
      {activeTab === 'timer' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Common Timer Clocks:</span>
              {[
                { label: '8 MHz (CVM SIRC)', val: 8 },
                { label: '16 MHz (CVM SOSC)', val: 16 },
                { label: '80 MHz (CVM APB)', val: 80 },
                { label: '160 MHz (CVM Core)', val: 160 },
                { label: '72 MHz (STM32F1)', val: 72 },
                { label: '84 MHz (STM32F401)', val: 84 },
                { label: '168 MHz (STM32F407)', val: 168 },
                { label: '240 MHz (ESP32/H7)', val: 240 },
                { label: '480 MHz (STM32H7)', val: 480 },
              ].map((c) => (
                <button
                  key={c.val}
                  type="button"
                  onClick={() => setTimerClkMhz(c.val)}
                  className={`px-2.5 py-1 rounded-lg border font-mono ${
                    timerClkMhz === c.val
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-end">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Timer Input Clock (MHz)</label>
                <input
                  type="number"
                  step="any"
                  value={timerClkMhz}
                  onChange={(e) => setTimerClkMhz(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-500">
                    {timerInputMode === 'freq' ? 'Target Frequency (Hz)' : 'Target Period (µs)'}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setTimerInputMode((m) => (m === 'freq' ? 'period_us' : 'freq'))
                    }
                    className="text-[11px] text-cyan-500 hover:underline"
                  >
                    Switch to {timerInputMode === 'freq' ? 'Period (µs)' : 'Freq (Hz)'}
                  </button>
                </div>
                {timerInputMode === 'freq' ? (
                  <input
                    type="number"
                    step="any"
                    value={timerTargetFreq}
                    onChange={(e) => setTimerTargetFreq(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold"
                  />
                ) : (
                  <input
                    type="number"
                    step="any"
                    value={timerTargetPeriodUs}
                    onChange={(e) => setTimerTargetPeriodUs(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">PSC Prescaler Mode</label>
                <select
                  value={timerPscMode}
                  onChange={(e) => {
                    setTimerPscMode(e.target.value as TimerPscMode);
                    setSelectedSolIdx(0);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
                >
                  <option value="any">Any Integer (STM32 TIM)</option>
                  <option value="power_of_2">Power of 2 Only (MFT / LPTMR)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">ARR Counter Width</label>
                <select
                  value={timerIs32Bit ? '32' : '16'}
                  onChange={(e) => setTimerIs32Bit(e.target.value === '32')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
                >
                  <option value="16">16-bit (0 ~ 65535)</option>
                  <option value="32">32-bit (TIM2 / TIM5)</option>
                </select>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2 text-xs">
                <div className="text-slate-400">Total Ratio N = f_clk / f_target</div>
                <div className="font-mono font-semibold text-sm mt-0.5">
                  {effectiveFreq > 0 ? ((timerClkMhz * 1_000_000) / effectiveFreq).toFixed(2) : '-'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4">
              <div className="text-xs font-semibold mb-3">
                Optimal (PSC, ARR) Solutions (Click a row to generate init code)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-lab-border text-slate-500 font-sans">
                      <th className="py-2 pr-2">
                        {timerPscMode === 'power_of_2' ? 'Divider (PSC)' : 'PSC'}
                      </th>
                      <th className="py-2 pr-2">ARR</th>
                      <th className="py-2 pr-2">Actual Freq</th>
                      <th className="py-2 pr-2">Period</th>
                      <th className="py-2 pr-2">Error</th>
                      <th className="py-2">PWM Res.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-lab-border/60">
                    {timerSolutions.map((sol, idx) => (
                      <tr
                        key={`${sol.psc}-${sol.arr}`}
                        onClick={() => setSelectedSolIdx(idx)}
                        className={`cursor-pointer transition-colors ${
                          idx === selectedSolIdx
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'hover:bg-slate-50 dark:hover:bg-lab-card/50'
                        }`}
                      >
                        <td className="py-2 pr-2 font-bold">
                          {timerPscMode === 'power_of_2' && sol.pscExp !== undefined ? (
                            <span>
                              ÷{sol.pscDiv}{' '}
                              <span className="text-[11px] font-normal text-slate-400">
                                (2^{sol.pscExp}, PSC={sol.psc})
                              </span>
                            </span>
                          ) : (
                            sol.psc
                          )}
                        </td>
                        <td className="py-2 pr-2 font-bold">{sol.arr}</td>
                        <td className="py-2 pr-2">
                          {sol.actualFreqHz >= 1000
                            ? `${(sol.actualFreqHz / 1000).toFixed(4)} kHz`
                            : `${sol.actualFreqHz.toFixed(4)} Hz`}
                        </td>
                        <td className="py-2 pr-2">
                          {sol.actualPeriodUs >= 1000
                            ? `${(sol.actualPeriodUs / 1000).toFixed(3)} ms`
                            : `${sol.actualPeriodUs.toFixed(3)} µs`}
                        </td>
                        <td className="py-2 pr-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] ${
                              Math.abs(sol.errorPpm) < 1
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : Math.abs(sol.errorPercent) < 0.5
                                  ? 'bg-cyan-500/15 text-cyan-500'
                                  : 'bg-amber-500/15 text-amber-500'
                            }`}
                          >
                            {Math.abs(sol.errorPpm) < 0.01
                              ? '0% Exact'
                              : `${sol.errorPercent >= 0 ? '+' : ''}${sol.errorPercent.toFixed(4)}%`}
                          </span>
                        </td>
                        <td className="py-2 text-slate-400">{sol.pwmBits.toFixed(1)} bit</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="xl:col-span-5">
              <CodeBlock
                title={
                  timerPscMode === 'power_of_2'
                    ? 'MFT / LPTMR 2^k Prescaler Config'
                    : 'STM32 HAL Timer Init Code'
                }
                code={timerCCode}
                language="c"
                downloadFilename="tim_init_snippet.c"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UART Baudrate Error */}
      {activeTab === 'uart' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Common PCLK Presets:</span>
              {[
                { label: '8 MHz (CVM SIRC)', val: 8 },
                { label: '16 MHz (CVM SOSC)', val: 16 },
                { label: '80 MHz (CVM APB)', val: 80 },
                { label: '160 MHz (CVM Core)', val: 160 },
                { label: '72 MHz (STM32)', val: 72 },
              ].map((c) => (
                <button
                  key={c.val}
                  type="button"
                  onClick={() => setUartPclkMhz(c.val)}
                  className={`px-2.5 py-1 rounded-lg border font-mono ${
                    uartPclkMhz === c.val
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Peripheral Bus Clock PCLK (MHz)</label>
                <input
                  type="number"
                  step="any"
                  value={uartPclkMhz}
                  onChange={(e) => setUartPclkMhz(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Custom Target Baudrate (bps)</label>
                <input
                  type="number"
                  value={uartCustomBaud}
                  onChange={(e) => setUartCustomBaud(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Oversampling (OVER8)</label>
                <select
                  value={uartOver8 ? '8' : '16'}
                  onChange={(e) => setUartOver8(e.target.value === '8')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
                >
                  <option value="16">16x Oversampling (Noise Immune)</option>
                  <option value="8">8x Oversampling (High Speed)</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pb-2">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uartFractional}
                    onChange={(e) => setUartFractional(e.target.checked)}
                    className="rounded accent-emerald-500"
                  />
                  <span>STM32 Fractional BRR</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-lab-border/60">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-500">Clock Source Accuracy / Drift</label>
                  <span className="text-[11px] font-mono text-slate-400">
                    ±{Math.round(Math.abs(uartClockDriftPercent) * 10_000)} ppm
                  </span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={
                      UART_CLOCK_DRIFT_PRESETS.some(
                        (p) => Math.abs(p.driftPercent - uartClockDriftPercent) < 1e-6,
                      )
                        ? String(uartClockDriftPercent)
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') {
                        setUartClockDriftPercent(Number(e.target.value));
                      }
                    }}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                  >
                    {UART_CLOCK_DRIFT_PRESETS.map((p) => (
                      <option key={p.id} value={String(p.driftPercent)}>
                        {p.label}
                      </option>
                    ))}
                    <option value="custom">Custom Drift (%)</option>
                  </select>
                  <div className="relative w-28 shrink-0">
                    <input
                      type="number"
                      min="0"
                      step="0.005"
                      value={uartClockDriftPercent}
                      onChange={(e) => setUartClockDriftPercent(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-2 pr-6 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                      aria-label="Custom clock drift percent"
                    />
                    <span className="absolute right-2.5 top-2 text-xs text-slate-400">%</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-500">LIN / UART Protocol Tolerance</label>
                  <span className="text-[11px] font-mono text-slate-400">
                    Total Err ≤ ±{uartTolerancePercent.toFixed(2)}%
                  </span>
                </div>
                <div className="flex gap-2">
                  <select
                    value={
                      UART_TOLERANCE_PRESETS.some(
                        (p) => Math.abs(p.tolerancePercent - uartTolerancePercent) < 1e-6,
                      )
                        ? String(uartTolerancePercent)
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') {
                        setUartTolerancePercent(Number(e.target.value));
                      }
                    }}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                  >
                    {UART_TOLERANCE_PRESETS.map((p) => (
                      <option key={p.id} value={String(p.tolerancePercent)}>
                        {p.label}
                      </option>
                    ))}
                    <option value="custom">Custom Threshold (%)</option>
                  </select>
                  <div className="relative w-28 shrink-0">
                    <input
                      type="number"
                      min="0.05"
                      step="0.1"
                      value={uartTolerancePercent}
                      onChange={(e) => setUartTolerancePercent(Math.max(0.05, Number(e.target.value) || 0.05))}
                      className="w-full px-2.5 py-2 pr-6 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                      aria-label="Custom tolerance threshold percent"
                    />
                    <span className="absolute right-2.5 top-2 text-xs text-slate-400">%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Highlighted Custom Baud Result */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4">
              <div className="text-xs text-slate-500">Actual Baudrate &amp; BRR</div>
              <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {uartCustomRes.actualBaud.toFixed(1)} bps
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                BRR={uartCustomRes.brrHex} (M={uartCustomRes.mantissa}, F={uartCustomRes.fraction})
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4">
              <div className="text-xs text-slate-500">Quantization Error + Drift</div>
              <div className="text-xl font-bold font-mono text-cyan-500 mt-1">
                {uartCustomRes.errorPercent >= 0 ? '+' : ''}
                {uartCustomRes.errorPercent.toFixed(3)}%
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                Drift ±{uartCustomRes.clockDriftPercent.toFixed(3)}% (±
                {Math.round(uartCustomRes.clockDriftPercent * 10_000)} ppm)
              </div>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                uartCustomRes.status === 'fail'
                  ? 'border-rose-500/60 bg-rose-500/10'
                  : uartCustomRes.status === 'warn'
                    ? 'border-amber-500/50 bg-amber-500/5'
                    : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel'
              }`}
            >
              <div className="text-xs text-slate-500">Total Error (|Quant| + Drift)</div>
              <div
                className={`text-xl font-bold font-mono mt-1 ${
                  uartCustomRes.status === 'safe'
                    ? 'text-emerald-500'
                    : uartCustomRes.status === 'warn'
                      ? 'text-amber-500'
                      : 'text-rose-500'
                }`}
              >
                ±{uartCustomRes.totalErrorPercent.toFixed(3)}%
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                =|{uartCustomRes.errorPercent.toFixed(3)}%| + {uartCustomRes.clockDriftPercent.toFixed(3)}%
              </div>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                uartCustomRes.status === 'fail'
                  ? 'border-rose-500/60 bg-rose-500/10'
                  : uartCustomRes.status === 'warn'
                    ? 'border-amber-500/50 bg-amber-500/5'
                    : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel'
              }`}
            >
              <div className="text-xs text-slate-500">
                vs. Tolerance (±{uartCustomRes.tolerancePercent.toFixed(2)}%)
              </div>
              <div
                className={`text-lg font-bold mt-1 ${
                  uartCustomRes.status === 'safe'
                    ? 'text-emerald-500'
                    : uartCustomRes.status === 'warn'
                      ? 'text-amber-500'
                      : 'text-rose-500'
                }`}
              >
                {uartCustomRes.status === 'safe'
                  ? 'Within Spec (Safe)'
                  : uartCustomRes.status === 'warn'
                    ? 'Near Limit (>75%)'
                    : 'Exceeds Tolerance (Risk)'}
              </div>
              <div
                className={`text-[11px] font-mono mt-0.5 ${
                  uartCustomRes.marginPercent < 0 ? 'text-rose-500 font-semibold' : 'text-slate-400'
                }`}
              >
                {uartCustomRes.marginPercent >= 0
                  ? `Safety Margin +${uartCustomRes.marginPercent.toFixed(3)}%`
                  : `Over Limit by ${Math.abs(uartCustomRes.marginPercent).toFixed(3)}%`}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-xs font-semibold">
                Standard Baudrate Error Table ({uartPclkMhz} MHz PCLK, ±{uartClockDriftPercent.toFixed(3)}% Clock Drift)
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Fail Threshold: Total Err &gt; ±{uartTolerancePercent.toFixed(2)}%
              </div>
            </div>
            <table className="w-full text-xs font-mono text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-lab-border text-slate-500 font-sans">
                  <th className="py-2 pr-3">Target Baud</th>
                  <th className="py-2 pr-3">Ideal USARTDIV</th>
                  <th className="py-2 pr-3">BRR</th>
                  <th className="py-2 pr-3">Actual Baud</th>
                  <th className="py-2 pr-3">Quant Err</th>
                  <th className="py-2 pr-3">Total Err (|Q|+Drift)</th>
                  <th className="py-2">vs. ±{uartTolerancePercent.toFixed(2)}%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-lab-border/60">
                {uartTable.map((row) => (
                  <tr
                    key={row.targetBaud}
                    className={
                      row.status === 'fail'
                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'hover:bg-slate-50 dark:hover:bg-lab-card/40'
                    }
                  >
                    <td className="py-2 pr-3 font-bold">
                      {row.targetBaud}
                      {(row.targetBaud === 10417 || row.targetBaud === 19200) && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 text-[10px] font-sans font-normal">
                          LIN
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-slate-400">{row.usartDivExact.toFixed(4)}</td>
                    <td className="py-2 pr-3 text-cyan-600 dark:text-cyan-400">{row.brrHex}</td>
                    <td className="py-2 pr-3">{row.actualBaud.toFixed(1)}</td>
                    <td className="py-2 pr-3">
                      {row.errorPercent >= 0 ? '+' : ''}
                      {row.errorPercent.toFixed(3)}%
                    </td>
                    <td
                      className={`py-2 pr-3 font-semibold ${
                        row.status === 'fail'
                          ? 'text-rose-600 dark:text-rose-400'
                          : row.status === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      ±{row.totalErrorPercent.toFixed(3)}%
                    </td>
                    <td className="py-2 font-sans">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          row.status === 'safe'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : row.status === 'warn'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold'
                        }`}
                      >
                        {row.status === 'safe'
                          ? `Safe (+${row.marginPercent.toFixed(2)}%)`
                          : row.status === 'warn'
                            ? `Tight (+${row.marginPercent.toFixed(2)}%)`
                            : `Fail (${row.marginPercent.toFixed(2)}%)`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: E24 Voltage Divider */}
      {activeTab === 'divider' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-5 grid grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Input Voltage Vin (V)</label>
              <input
                type="number"
                step="0.1"
                value={divVin}
                onChange={(e) => setDivVin(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Target Vout (V)</label>
              <input
                type="number"
                step="0.1"
                value={divVout}
                onChange={(e) => setDivVout(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm text-emerald-600 dark:text-emerald-400 font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Min Resistance (Ω)</label>
              <input
                type="number"
                value={divMinR}
                onChange={(e) => setDivMinR(Number(e.target.value) || 10)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Max Resistance (Ω)</label>
              <input
                type="number"
                value={divMaxR}
                onChange={(e) => setDivMaxR(Number(e.target.value) || 1000000)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm"
              />
            </div>
            <div className="col-span-2 lg:col-span-1 rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2 font-mono text-[11px] text-center">
              Vin ─[R1]─┬─ Vout
              <br />
              &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;└─[R2]─ GND
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 overflow-x-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold">Best E24 Standard Resistor Pairs (Sorted by Error)</span>
              <span className="text-[11px] text-slate-400">
                Tip: Keep Thevenin output impedance R1∥R2 ≤ 10 kΩ for MCU ADC inputs or add a filter cap
              </span>
            </div>
            <table className="w-full text-xs font-mono text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-lab-border text-slate-500 font-sans">
                  <th className="py-2 pr-3">Top R1</th>
                  <th className="py-2 pr-3">Bottom R2</th>
                  <th className="py-2 pr-3">Actual Vout</th>
                  <th className="py-2 pr-3">Error</th>
                  <th className="py-2 pr-3">Quiescent Current</th>
                  <th className="py-2 pr-3">Total Power</th>
                  <th className="py-2">Output Imp. R1∥R2</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-lab-border/60">
                {dividerMatches.map((m, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-lab-card/40">
                    <td className="py-2 pr-3 font-bold text-emerald-600 dark:text-emerald-400">
                      {formatResistance(m.r1Ohm)}
                    </td>
                    <td className="py-2 pr-3 font-bold text-cyan-600 dark:text-cyan-400">
                      {formatResistance(m.r2Ohm)}
                    </td>
                    <td className="py-2 pr-3">{m.actualVout.toFixed(4)} V</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-1.5 py-0.5 rounded ${
                          Math.abs(m.errorPercent) < 0.5
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {m.errorPercent >= 0 ? '+' : ''}
                        {m.errorPercent.toFixed(3)}%
                      </span>
                    </td>
                    <td className="py-2 pr-3">{m.currentMa.toFixed(3)} mA</td>
                    <td className="py-2 pr-3">{m.powerMw.toFixed(2)} mW</td>
                    <td className="py-2">
                      <span className={m.theveninOhm > 10000 ? 'text-amber-500' : 'text-slate-400'}>
                        {formatResistance(m.theveninOhm)}
                      </span>
                    </td>
                  </tr>
                ))}
                {dividerMatches.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400 font-sans">
                      Ensure 0 &lt; Vout &lt; Vin and a valid resistance range
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ADC & NTC Thermistor + C LUT */}
      {activeTab === 'ntc' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Common NTC Presets:</span>
              {[
                { label: '10kΩ B3950', r25: 10000, b: 3950, rf: 10000 },
                { label: '10kΩ B3435', r25: 10000, b: 3435, rf: 10000 },
                { label: '100kΩ B3950 (High Temp)', r25: 100000, b: 3950, rf: 100000 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setNtcR25(p.r25);
                    setNtcBeta(p.b);
                    setNtcRFixed(p.rf);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/50 font-mono"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">NTC R25 (Ω)</label>
                <input
                  type="number"
                  value={ntcR25}
                  onChange={(e) => setNtcR25(Number(e.target.value) || 10000)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Beta (K)</label>
                <input
                  type="number"
                  value={ntcBeta}
                  onChange={(e) => setNtcBeta(Number(e.target.value) || 3950)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Series Resistor (Ω)</label>
                <input
                  type="number"
                  value={ntcRFixed}
                  onChange={(e) => setNtcRFixed(Number(e.target.value) || 10000)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Reference Vref (V)</label>
                <input
                  type="number"
                  step="0.1"
                  value={ntcVref}
                  onChange={(e) => setNtcVref(Number(e.target.value) || 3.3)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">ADC Resolution</label>
                <select
                  value={ntcBits}
                  onChange={(e) => setNtcBits(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                >
                  <option value={10}>10-bit (0..1023)</option>
                  <option value={12}>12-bit (0..4095)</option>
                  <option value={14}>14-bit (0..16383)</option>
                  <option value={16}>16-bit (0..65535)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Divider Topology</label>
                <select
                  value={ntcTopology}
                  onChange={(e) => setNtcTopology(e.target.value as NtcTopology)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                >
                  <option value="ntc_bottom">NTC to GND (Pull-up R_fixed)</option>
                  <option value="ntc_top">NTC to VCC (Pull-down R_fixed)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Forward: Temp -> ADC */}
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3">
              <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Forward: Temperature (°C) → NTC Resistance / Voltage / ADC
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  step="0.5"
                  value={ntcTempInput}
                  onChange={(e) => setNtcTempInput(Number(e.target.value))}
                  className="w-32 px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm font-bold"
                />
                <span className="text-xs text-slate-500">°C</span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-slate-200 dark:border-lab-border">
                  <div className="text-[10px] text-slate-400">R_ntc</div>
                  <div className="font-bold mt-0.5">{formatResistance(tempToAdcRes.rNtcOhm)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-slate-200 dark:border-lab-border">
                  <div className="text-[10px] text-slate-400">V_adc</div>
                  <div className="font-bold mt-0.5">{tempToAdcRes.voltage.toFixed(4)} V</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-emerald-500/30">
                  <div className="text-[10px] text-emerald-500">ADC Raw</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {tempToAdcRes.adcRaw}
                  </div>
                </div>
              </div>
            </div>

            {/* Reverse: ADC -> Temp */}
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3">
              <div className="text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                Reverse: ADC Sample → Actual Temperature (°C)
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={(1 << ntcBits) - 2}
                  value={ntcAdcInput}
                  onChange={(e) => setNtcAdcInput(Number(e.target.value) || 1)}
                  className="w-32 px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm font-bold"
                />
                <span className="text-xs text-slate-500 font-mono">
                  (LSB = {((ntcVref * 1000) / ((1 << ntcBits) - 1)).toFixed(3)} mV)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-slate-200 dark:border-lab-border">
                  <div className="text-[10px] text-slate-400">V_adc</div>
                  <div className="font-bold mt-0.5">{adcToTempRes.voltage.toFixed(4)} V</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-slate-200 dark:border-lab-border">
                  <div className="text-[10px] text-slate-400">Derived R_ntc</div>
                  <div className="font-bold mt-0.5">{formatResistance(adcToTempRes.rNtcOhm)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-lab-bg p-2.5 border border-cyan-500/30">
                  <div className="text-[10px] text-cyan-500">Temperature</div>
                  <div className="font-bold text-cyan-600 dark:text-cyan-400 mt-0.5">
                    {adcToTempRes.tempC.toFixed(2)} °C
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* C LUT Generator */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs bg-white dark:bg-lab-panel border border-slate-200 dark:border-lab-border rounded-xl px-4 py-3">
              <span className="font-semibold">C Fixed-Point Lookup Table Range:</span>
              <label className="inline-flex items-center gap-1.5">
                Min (°C)
                <input
                  type="number"
                  value={lutMinC}
                  onChange={(e) => setLutMinC(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                Max (°C)
                <input
                  type="number"
                  value={lutMaxC}
                  onChange={(e) => setLutMaxC(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono"
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                Step (°C)
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={lutStepC}
                  onChange={(e) => setLutStepC(Math.max(1, Number(e.target.value) || 1))}
                  className="w-14 px-2 py-1 rounded border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono"
                />
              </label>
            </div>

            <CodeBlock
              title="Float-Free NTC ADC Lookup Table & Linear Interpolation (0.1°C fixed-point)"
              code={ntcCLutCode}
              language="c"
              downloadFilename="ntc_lut.c"
              maxHeightClass="max-h-[420px]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
