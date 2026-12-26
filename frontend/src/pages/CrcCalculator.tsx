import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy } from 'lucide-react';
import {
  CRC_PRESETS,
  CrcConfig,
  CrcWidth,
  computeChecksums,
  computeCrc,
  formatCrcHex,
  generateCrcCCode,
  parseInputData,
} from '../utils/crc';
import { CodeBlock } from '../components/CodeBlock';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

interface CrcSavedPayload {
  config: CrcConfig;
  inputMode: 'hex' | 'ascii';
  rawData: string;
}

export const CrcCalculator: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets } = useWorkspace();

  const [cfg, setCfg] = useState<CrcConfig>(CRC_PRESETS[0]); // CRC-16/MODBUS
  const [polyHex, setPolyHex] = useState('8005');
  const [initHex, setInitHex] = useState('FFFF');
  const [xorOutHex, setXorOutHex] = useState('0000');

  const [inputMode, setInputMode] = useState<'hex' | 'ascii'>('hex');
  const [rawData, setRawData] = useState('01 03 00 00 00 0A');
  const [cStyle, setCStyle] = useState<'table' | 'bitwise'>('table');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const applyConfig = (next: CrcConfig) => {
    const digits = next.width / 4;
    setCfg(next);
    setPolyHex((next.poly >>> 0).toString(16).toUpperCase().padStart(digits, '0'));
    setInitHex((next.init >>> 0).toString(16).toUpperCase().padStart(digits, '0'));
    setXorOutHex((next.xorOut >>> 0).toString(16).toUpperCase().padStart(digits, '0'));
  };

  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'crc-calculator');
    if (found) {
      const p = found.payload as CrcSavedPayload;
      if (p.config) applyConfig(p.config);
      if (p.inputMode) setInputMode(p.inputMode);
      if (p.rawData !== undefined) setRawData(p.rawData);
    }
  }, [searchParams, presets]);

  const parsedHexField = (str: string, fallback: number): number => {
    const clean = str.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]+$/.test(clean)) return fallback;
    return parseInt(clean, 16) >>> 0;
  };

  const effectiveCfg = useMemo<CrcConfig>(
    () => ({
      ...cfg,
      poly: parsedHexField(polyHex, cfg.poly),
      init: parsedHexField(initHex, cfg.init),
      xorOut: parsedHexField(xorOutHex, cfg.xorOut),
    }),
    [cfg, polyHex, initHex, xorOutHex],
  );

  const parsedInput = useMemo(() => parseInputData(rawData, inputMode), [rawData, inputMode]);

  const crcResult = useMemo(() => {
    if (parsedInput.error) return null;
    return computeCrc(parsedInput.bytes, effectiveCfg);
  }, [parsedInput, effectiveCfg]);

  const checksums = useMemo(() => {
    if (parsedInput.error) return null;
    return computeChecksums(parsedInput.bytes);
  }, [parsedInput]);

  const crcBytesBE = useMemo(() => {
    if (crcResult === null) return [];
    const n = effectiveCfg.width / 8;
    const arr: number[] = [];
    for (let i = n - 1; i >= 0; i--) {
      arr.push((crcResult >>> (i * 8)) & 0xff);
    }
    return arr;
  }, [crcResult, effectiveCfg.width]);

  const crcBytesLE = useMemo(() => [...crcBytesBE].reverse(), [crcBytesBE]);

  const fullFrameLE = useMemo(() => {
    if (crcResult === null) return '';
    return [...Array.from(parsedInput.bytes), ...crcBytesLE]
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
  }, [parsedInput.bytes, crcBytesLE, crcResult]);

  const fullFrameBE = useMemo(() => {
    if (crcResult === null) return '';
    return [...Array.from(parsedInput.bytes), ...crcBytesBE]
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
  }, [parsedInput.bytes, crcBytesBE, crcResult]);

  const generatedCCode = useMemo(
    () => generateCrcCCode(effectiveCfg, cStyle),
    [effectiveCfg, cStyle],
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="space-y-5">
      <SyncPresetBar<CrcSavedPayload>
        toolId="crc-calculator"
        defaultSaveName={effectiveCfg.name}
        getCurrentPayload={() => ({
          config: effectiveCfg,
          inputMode,
          rawData,
        })}
        onApplyPreset={(p) => {
          if (p.config) applyConfig(p.config);
          if (p.inputMode) setInputMode(p.inputMode);
          if (p.rawData !== undefined) setRawData(p.rawData);
        }}
      />

      {/* Preset Selection */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500 mr-1">Standard Presets:</span>
          {CRC_PRESETS.map((preset) => {
            const active = cfg.name === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => applyConfig(preset)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors ${
                  active
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-300 font-semibold'
                    : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/50'
                }`}
                title={preset.description}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        {/* Custom CRC Parameters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100 dark:border-lab-border/70">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Algorithm Name</label>
            <input
              type="text"
              value={cfg.name}
              onChange={(e) => setCfg({ ...cfg, name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Width</label>
            <select
              value={cfg.width}
              onChange={(e) => {
                const w = Number(e.target.value) as CrcWidth;
                setCfg({ ...cfg, width: w, name: `CRC-${w}/CUSTOM` });
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
            >
              <option value={8}>8-bit</option>
              <option value={16}>16-bit</option>
              <option value={32}>32-bit</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Poly (Hex)</label>
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg px-2">
              <span className="text-xs font-mono text-slate-400">0x</span>
              <input
                type="text"
                value={polyHex}
                onChange={(e) => setPolyHex(e.target.value)}
                className="w-full py-1.5 pl-1 bg-transparent font-mono text-xs focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Init (Hex)</label>
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg px-2">
              <span className="text-xs font-mono text-slate-400">0x</span>
              <input
                type="text"
                value={initHex}
                onChange={(e) => setInitHex(e.target.value)}
                className="w-full py-1.5 pl-1 bg-transparent font-mono text-xs focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">XorOut (Hex)</label>
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg px-2">
              <span className="text-xs font-mono text-slate-400">0x</span>
              <input
                type="text"
                value={xorOutHex}
                onChange={(e) => setXorOutHex(e.target.value)}
                className="w-full py-1.5 pl-1 bg-transparent font-mono text-xs focus:outline-none"
              />
            </div>
          </div>
          <div className="flex items-end gap-3 pb-1">
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cfg.refIn}
                onChange={(e) => setCfg({ ...cfg, refIn: e.target.checked })}
                className="rounded accent-emerald-500"
              />
              <span className="font-mono">RefIn</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cfg.refOut}
                onChange={(e) => setCfg({ ...cfg, refOut: e.target.checked })}
                className="rounded accent-emerald-500"
              />
              <span className="font-mono">RefOut</span>
            </label>
          </div>
        </div>
      </div>

      {/* Main Split: Data Input + Results vs C Code Generation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Input & Live Results */}
        <div className="xl:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-100 dark:bg-lab-bg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setInputMode('hex')}
                  className={`px-3 py-1 rounded-md font-medium ${
                    inputMode === 'hex'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  HEX Bytes
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('ascii')}
                  className={`px-3 py-1 rounded-md font-medium ${
                    inputMode === 'ascii'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  ASCII Text
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('hex');
                    setRawData('01 03 00 00 00 0A');
                  }}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-lab-card hover:text-emerald-500"
                >
                  Modbus Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('ascii');
                    setRawData('123456789');
                  }}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-lab-card hover:text-emerald-500"
                >
                  Standard Check ("123456789")
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={rawData}
              onChange={(e) => setRawData(e.target.value)}
              placeholder={
                inputMode === 'hex'
                  ? 'Enter hex bytes (spaces, commas, or 0x prefix), e.g. 01 03 00 00 00 0A'
                  : 'Enter ASCII text, e.g. 123456789'
              }
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />

            <div className="flex items-center justify-between text-xs">
              {parsedInput.error ? (
                <span className="text-rose-500">{parsedInput.error}</span>
              ) : (
                <span className="text-slate-500">
                  Parsed <strong className="font-mono text-slate-700 dark:text-slate-200">{parsedInput.bytes.length}</strong> byte{parsedInput.bytes.length === 1 ? '' : 's'}
                </span>
              )}
              {effectiveCfg.description && (
                <span className="text-slate-400 truncate max-w-[300px]">{effectiveCfg.description}</span>
              )}
            </div>
          </div>

          {/* Primary CRC Output Card */}
          {crcResult !== null && (
            <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 via-white to-cyan-500/5 dark:from-emerald-500/10 dark:via-lab-panel dark:to-cyan-500/5 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 font-mono">{effectiveCfg.name} Result</div>
                  <div className="text-3xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-wide mt-0.5">
                    {formatCrcHex(crcResult, effectiveCfg.width)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('main', formatCrcHex(crcResult, effectiveCfg.width))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                >
                  {copiedKey === 'main' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'main' ? 'Copied' : 'Copy Hex'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="rounded-xl bg-white/80 dark:bg-lab-bg/80 border border-slate-200 dark:border-lab-border p-2.5">
                  <div className="text-[10px] text-slate-400">Little-Endian Wire Order (LSB First / Modbus)</div>
                  <div className="font-semibold text-cyan-600 dark:text-cyan-400 mt-0.5">
                    {crcBytesLE.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}
                  </div>
                </div>
                <div className="rounded-xl bg-white/80 dark:bg-lab-bg/80 border border-slate-200 dark:border-lab-border p-2.5">
                  <div className="text-[10px] text-slate-400">Big-Endian Wire Order (MSB First)</div>
                  <div className="font-semibold mt-0.5">
                    {crcBytesBE.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Full Frame (with Little-Endian CRC):</span>
                  <button
                    type="button"
                    onClick={() => copyText('frame_le', fullFrameLE)}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline text-[11px]"
                  >
                    {copiedKey === 'frame_le' ? 'Copied' : 'Copy Frame'}
                  </button>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white/80 dark:bg-lab-bg border border-slate-200 dark:border-lab-border font-mono text-xs break-all">
                  {fullFrameLE}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-500">Full Frame (with Big-Endian CRC):</span>
                  <button
                    type="button"
                    onClick={() => copyText('frame_be', fullFrameBE)}
                    className="text-cyan-600 dark:text-cyan-400 hover:underline text-[11px]"
                  >
                    {copiedKey === 'frame_be' ? 'Copied' : 'Copy Frame'}
                  </button>
                </div>
                <div className="px-3 py-2 rounded-lg bg-white/80 dark:bg-lab-bg border border-slate-200 dark:border-lab-border font-mono text-xs break-all">
                  {fullFrameBE}
                </div>
              </div>
            </div>
          )}

          {/* Other Checksums */}
          {checksums && (
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4">
              <div className="text-xs font-semibold mb-3">Lightweight Protocol Checksums</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                {[
                  { label: 'SUM-8 (Byte Sum)', val: `0x${checksums.sum8.toString(16).toUpperCase().padStart(2, '0')}` },
                  { label: "2's Complement (8-bit)", val: `0x${checksums.twosComp8.toString(16).toUpperCase().padStart(2, '0')}` },
                  { label: 'XOR-8 (BCC Parity)', val: `0x${checksums.xor8.toString(16).toUpperCase().padStart(2, '0')}` },
                  { label: "1's Complement (8-bit)", val: `0x${checksums.onesComp8.toString(16).toUpperCase().padStart(2, '0')}` },
                  { label: 'SUM-16', val: `0x${checksums.sum16.toString(16).toUpperCase().padStart(4, '0')}` },
                  { label: 'Fletcher-16', val: `0x${checksums.fletcher16.toString(16).toUpperCase().padStart(4, '0')}` },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border p-2.5"
                  >
                    <div className="text-[10px] text-slate-400 font-sans">{item.label}</div>
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                      {item.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Auto-generated C Code */}
        <div className="xl:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCStyle('table')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  cStyle === 'table'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
                }`}
              >
                Lookup Table C (Fast · 256 entries)
              </button>
              <button
                type="button"
                onClick={() => setCStyle('bitwise')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  cStyle === 'bitwise'
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-400'
                    : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
                }`}
              >
                Bitwise C (Minimal Flash)
              </button>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">C99 / stdint.h Zero-Dep</span>
          </div>

          <CodeBlock
            title={`${effectiveCfg.name} (${cStyle === 'table' ? 'Lookup Table' : 'Bitwise'})`}
            code={generatedCCode}
            language="c"
            downloadFilename={`${effectiveCfg.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.c`}
            maxHeightClass="max-h-[580px]"
          />
        </div>
      </div>
    </div>
  );
};
