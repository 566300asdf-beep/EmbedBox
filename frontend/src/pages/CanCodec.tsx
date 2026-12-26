import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  FileUp,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  BUILTIN_CAN_PRESETS,
  CAN_DLC_OPTIONS,
  CAN_SIGNAL_COLORS,
  CanByteOrder,
  CanDlc,
  CanMessagePreset,
  CanSignal,
  decodeSignal,
  detectBitConflicts,
  encodeSignal,
  exportDbcSnippet,
  formatCanIdHex,
  formatCanPayloadHex,
  generateCanCCode,
  parseCanPayloadHex,
  parseDbcSnippet,
  physicalToRaw,
} from '../utils/canSignal';
import { CodeBlock } from '../components/CodeBlock';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

interface CanSavedPayload {
  name: string;
  canIdHex: string;
  isExtended: boolean;
  isFd: boolean;
  dlc: CanDlc;
  sender: string;
  payloadHex: string;
  signals: CanSignal[];
}

export const CanCodec: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets } = useWorkspace();

  const initial = BUILTIN_CAN_PRESETS[0];
  const [msgName, setMsgName] = useState(initial.name);
  const [canIdHex, setCanIdHex] = useState(formatCanIdHex(initial.canId, initial.isExtended));
  const [isExtended, setIsExtended] = useState(initial.isExtended);
  const [isFd, setIsFd] = useState(initial.isFd);
  const [dlc, setDlc] = useState<CanDlc>(initial.dlc);
  const [sender, setSender] = useState(initial.sender);
  const [payloadHex, setPayloadHex] = useState(initial.defaultHex);
  const [payloadBytes, setPayloadBytes] = useState<Uint8Array>(
    () => parseCanPayloadHex(initial.defaultHex, initial.dlc).bytes,
  );
  const [hexError, setHexError] = useState<string | null>(null);
  const [signals, setSignals] = useState<CanSignal[]>(initial.signals);
  const [activeSigId, setActiveSigId] = useState<string | null>(null);

  // DBC import panel
  const [dbcImportOpen, setDbcImportOpen] = useState(false);
  const [dbcPaste, setDbcPaste] = useState('');
  const [dbcError, setDbcError] = useState<string | null>(null);

  // Bottom code output tab
  const [codeTab, setCodeTab] = useState<'c' | 'dbc'>('c');
  const [copiedCandump, setCopiedCandump] = useState(false);

  // Add signal inline form
  const [newSigName, setNewSigName] = useState('');
  const [newStartBit, setNewStartBit] = useState(0);
  const [newLength, setNewLength] = useState(8);
  const [newOrder, setNewOrder] = useState<CanByteOrder>('motorola');
  const [newSigned, setNewSigned] = useState(false);
  const [newFactor, setNewFactor] = useState('1');
  const [newOffset, setNewOffset] = useState('0');
  const [newUnit, setNewUnit] = useState('');

  const parsedCanId = useMemo(() => {
    const clean = canIdHex.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]+$/.test(clean)) return 0x100;
    const val = parseInt(clean, 16) >>> 0;
    return isExtended ? (val & 0x1fffffff) >>> 0 : val & 0x7ff;
  }, [canIdHex, isExtended]);

  const applyBytesAndSyncHex = (nextBytes: Uint8Array, nextDlc: CanDlc = dlc) => {
    const resized = new Uint8Array(nextDlc);
    resized.set(nextBytes.slice(0, nextDlc));
    setPayloadBytes(resized);
    setPayloadHex(formatCanPayloadHex(resized));
    setHexError(null);
  };

  const applyMessagePreset = (preset: CanMessagePreset) => {
    setMsgName(preset.name);
    setIsExtended(preset.isExtended);
    setCanIdHex(formatCanIdHex(preset.canId, preset.isExtended));
    setIsFd(preset.isFd);
    setDlc(preset.dlc);
    setSender(preset.sender);
    setSignals(preset.signals);
    setActiveSigId(null);
    const parsed = parseCanPayloadHex(preset.defaultHex, preset.dlc);
    setPayloadBytes(parsed.bytes);
    setPayloadHex(formatCanPayloadHex(parsed.bytes));
    setHexError(parsed.error);
  };

  const applySavedPayload = (p: CanSavedPayload) => {
    const nextDlc = p.dlc || 8;
    setMsgName(p.name || 'CAN_MSG');
    setIsExtended(Boolean(p.isExtended));
    setCanIdHex(p.canIdHex || '0x100');
    setIsFd(Boolean(p.isFd));
    setDlc(nextDlc);
    setSender(p.sender || 'ECU');
    setSignals(Array.isArray(p.signals) ? p.signals : []);
    const parsed = parseCanPayloadHex(p.payloadHex || '', nextDlc);
    setPayloadBytes(parsed.bytes);
    setPayloadHex(p.payloadHex || formatCanPayloadHex(parsed.bytes));
    setHexError(parsed.error);
  };

  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'can-codec');
    if (found) applySavedPayload(found.payload as CanSavedPayload);
  }, [searchParams, presets]);

  const handlePayloadHexChange = (txt: string) => {
    setPayloadHex(txt);
    const parsed = parseCanPayloadHex(txt, dlc);
    setHexError(parsed.error);
    if (!parsed.error) {
      setPayloadBytes(parsed.bytes);
    }
  };

  const handleDlcChange = (nextDlc: CanDlc) => {
    setDlc(nextDlc);
    if (nextDlc > 8) setIsFd(true);
    applyBytesAndSyncHex(payloadBytes, nextDlc);
  };

  const handleToggleBitCell = (byteIdx: number, bitInByte: number) => {
    const next = new Uint8Array(payloadBytes);
    next[byteIdx] ^= 1 << bitInByte;
    applyBytesAndSyncHex(next);
  };

  const handleRawSignalEdit = (sig: CanSignal, rawStr: string) => {
    const trimmed = rawStr.trim();
    if (!trimmed || trimmed === '-') return;
    try {
      const val = /^[-+]?0x[0-9a-f]+$/i.test(trimmed)
        ? BigInt(trimmed)
        : BigInt(trimmed);
      applyBytesAndSyncHex(encodeSignal(payloadBytes, sig, val));
    } catch {
      // Ignore incomplete intermediate typing
    }
  };

  const handlePhysicalSignalEdit = (sig: CanSignal, physStr: string) => {
    const num = Number(physStr);
    if (!Number.isFinite(num)) return;
    const raw = physicalToRaw(num, sig);
    applyBytesAndSyncHex(encodeSignal(payloadBytes, sig, raw));
  };

  const handleImportDbc = () => {
    const res = parseDbcSnippet(dbcPaste);
    if (res.error || !res.message) {
      setDbcError(res.error || 'Failed to parse DBC snippet');
      return;
    }
    setDbcError(null);
    applyMessagePreset(res.message);
    setDbcImportOpen(false);
  };

  const handleAddSignal = (e: React.FormEvent) => {
    e.preventDefault();
    const sName = newSigName.trim();
    if (!sName) return;
    const factor = Number(newFactor) || 1;
    const offset = Number(newOffset) || 0;
    const len = Math.max(1, Math.min(64, Number(newLength) || 8));
    setSignals((prev) => [
      ...prev,
      {
        id: `sig_${Date.now().toString(36)}`,
        name: sName,
        startBit: Math.max(0, Math.min(dlc * 8 - 1, Number(newStartBit) || 0)),
        length: len,
        byteOrder: newOrder,
        isSigned: newSigned,
        factor,
        offset,
        min: 0,
        max: 0,
        unit: newUnit.trim(),
      },
    ]);
    setNewSigName('');
    setNewUnit('');
  };

  const conflicts = useMemo(
    () => detectBitConflicts(signals, dlc),
    [signals, dlc],
  );

  const decodedRows = useMemo(
    () =>
      signals.map((sig, idx) => ({
        sig,
        color: CAN_SIGNAL_COLORS[idx % CAN_SIGNAL_COLORS.length],
        decoded: decodeSignal(payloadBytes, sig),
      })),
    [signals, payloadBytes],
  );

  const generatedOutput = useMemo(() => {
    if (codeTab === 'dbc') {
      return exportDbcSnippet({
        name: msgName,
        canId: parsedCanId,
        isExtended,
        dlc,
        sender,
        signals,
      });
    }
    return generateCanCCode({
      name: msgName,
      canId: parsedCanId,
      isExtended,
      isFd,
      dlc,
      signals,
    });
  }, [codeTab, msgName, parsedCanId, isExtended, isFd, dlc, sender, signals]);

  const candumpText = useMemo(() => {
    const idStr = (isExtended ? (parsedCanId & 0x1fffffff) >>> 0 : parsedCanId & 0x7ff)
      .toString(16)
      .toUpperCase()
      .padStart(isExtended ? 8 : 3, '0');
    return `${idStr}#${isFd ? '#' : ''}${formatCanPayloadHex(payloadBytes, '')}`;
  }, [parsedCanId, isExtended, isFd, payloadBytes]);

  const copyCandump = () => {
    navigator.clipboard.writeText(candumpText).catch(() => {});
    setCopiedCandump(true);
    setTimeout(() => setCopiedCandump(false), 1500);
  };

  return (
    <div className="space-y-5">
      <SyncPresetBar<CanSavedPayload>
        toolId="can-codec"
        defaultSaveName={`${msgName} (${formatCanIdHex(parsedCanId, isExtended)})`}
        getCurrentPayload={() => ({
          name: msgName,
          canIdHex,
          isExtended,
          isFd,
          dlc,
          sender,
          payloadHex,
          signals,
        })}
        onApplyPreset={applySavedPayload}
      />

      {/* Top Presets & DBC Import Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Automotive Frame Presets:</span>
            {BUILTIN_CAN_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyMessagePreset(preset)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors ${
                  msgName === preset.name
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600 dark:text-emerald-300 font-semibold'
                    : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/50'
                }`}
                title={preset.description}
              >
                {preset.name} ({formatCanIdHex(preset.canId, preset.isExtended)})
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDbcImportOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 text-xs font-medium transition-colors"
          >
            <FileUp className="w-3.5 h-3.5" />
            Import Vector .dbc Snippet
          </button>
        </div>

        {dbcImportOpen && (
          <div className="rounded-xl border border-cyan-500/30 bg-slate-50 dark:bg-lab-bg p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-cyan-600 dark:text-cyan-400">
                Paste DBC Message Snippet (supports BO_ / SG_ / VAL_ / CM_ SG_)
              </span>
              <button
                type="button"
                onClick={() =>
                  setDbcPaste(`BO_ 384 BMS_CellStatus: 8 BMS
 SG_ PackVoltage : 7|16@0+ (0.1,0) [0|1000] "V" Vector__XXX
 SG_ PackCurrent : 23|16@0+ (0.1,-1000) [-1000|1000] "A" Vector__XXX
 SG_ SOC : 32|8@1+ (0.5,0) [0|100] "%" Vector__XXX
VAL_ 384 SOC 200 "Full" ;`)
                }
                className="text-[11px] text-emerald-500 hover:underline"
              >
                Load Sample DBC
              </button>
            </div>
            <textarea
              rows={5}
              value={dbcPaste}
              onChange={(e) => setDbcPaste(e.target.value)}
              placeholder={'BO_ 256 Motor_Status: 8 MCU\n SG_ MotorSpeed : 7|16@0- (1,0) [-10000|10000] "rpm" Vector__XXX'}
              className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel font-mono text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
            />
            {dbcError && <div className="text-xs text-rose-500">{dbcError}</div>}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleImportDbc}
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
              >
                Parse &amp; Load Signals
              </button>
              <button
                type="button"
                onClick={() => setDbcImportOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Message Metadata & Frame Controls */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 pt-2 border-t border-slate-100 dark:border-lab-border/70">
          <div className="col-span-2 md:col-span-2">
            <label className="block text-[11px] text-slate-500 mb-1">Message Name</label>
            <input
              type="text"
              value={msgName}
              onChange={(e) => setMsgName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">CAN ID (Hex)</label>
            <input
              type="text"
              value={canIdHex}
              onChange={(e) => setCanIdHex(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Frame Format</label>
            <select
              value={isExtended ? 'ext' : 'std'}
              onChange={(e) => setIsExtended(e.target.value === 'ext')}
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
            >
              <option value="std">Standard (11-bit)</option>
              <option value="ext">Extended (29-bit)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Protocol / DLC</label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsFd((v) => !v)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-mono border shrink-0 ${
                  isFd
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-500 font-semibold'
                    : 'bg-slate-50 dark:bg-lab-bg border-slate-200 dark:border-lab-border text-slate-500'
                }`}
              >
                {isFd ? 'FD' : 'CAN'}
              </button>
              <select
                value={dlc}
                onChange={(e) => handleDlcChange(Number(e.target.value) as CanDlc)}
                className="w-full px-2 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              >
                {CAN_DLC_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} B
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Sender Node</label>
            <input
              type="text"
              value={sender}
              onChange={(e) => setSender(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
            />
          </div>
        </div>

        {/* Raw Hex Payload Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold">
              Raw Payload ({dlc} bytes Hex, live bidirectional sync)
            </label>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => applyBytesAndSyncHex(new Uint8Array(dlc))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                All 00
              </button>
              <button
                type="button"
                onClick={() => applyBytesAndSyncHex(new Uint8Array(dlc).fill(0xff))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card font-mono"
              >
                All FF
              </button>
              <button
                type="button"
                onClick={copyCandump}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-lab-card border border-slate-200 dark:border-lab-border hover:border-emerald-500/50 font-mono inline-flex items-center gap-1"
                title={`SocketCAN candump format: ${candumpText}`}
              >
                {copiedCandump ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedCandump ? 'Copied cansend' : 'Copy cansend'}
              </button>
            </div>
          </div>

          <input
            type="text"
            value={payloadHex}
            onChange={(e) => handlePayloadHexChange(e.target.value)}
            placeholder="Enter hex bytes, e.g. 0E 10 28 0A A4 46 39 1B"
            className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-sm tracking-wider font-semibold focus:outline-none focus:ring-2 ${
              hexError
                ? 'border-rose-500 bg-rose-500/5 focus:ring-rose-500/40'
                : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500/50'
            }`}
          />
          {hexError && <div className="text-xs text-rose-500">{hexError}</div>}
        </div>
      </div>

      {/* Main Workspace Split: Left Bit Matrix vs Right Signal Codec Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* CANdb++ Interactive Bit Matrix */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">CANdb++ Bit Matrix (Click any bit to toggle)</h3>
              <p className="text-[11px] text-slate-500">
                Rows = Byte 0..{dlc - 1}, Cols = Bit 7..0 (M=MSB / L=LSB)
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{dlc * 8} bits</span>
          </div>

          {conflicts.conflictBits.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-500">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Bit overlap detected ({conflicts.conflictBits.length} conflicting bit{conflicts.conflictBits.length === 1 ? '' : 's'}):
                <strong className="font-mono ml-1">{conflicts.conflictSignals.join(', ')}</strong>
              </span>
            </div>
          )}

          {/* Column header */}
          <div className="overflow-x-auto">
            <div className="min-w-[340px] space-y-1">
              <div className="grid grid-cols-10 gap-1 text-[10px] font-mono text-slate-400 text-center pb-1">
                <div>Byte</div>
                {[7, 6, 5, 4, 3, 2, 1, 0].map((b) => (
                  <div key={b}>b{b}</div>
                ))}
                <div>Hex</div>
              </div>

              {Array.from({ length: dlc }).map((_, byteIdx) => {
                const byteVal = payloadBytes[byteIdx] ?? 0;
                return (
                  <div key={byteIdx} className="grid grid-cols-10 gap-1 items-center">
                    <div className="text-[11px] font-mono text-slate-500 text-center font-semibold">
                      B{byteIdx}
                    </div>
                    {[7, 6, 5, 4, 3, 2, 1, 0].map((bitInByte) => {
                      const dbcBit = byteIdx * 8 + bitInByte;
                      const bitVal = (byteVal >> bitInByte) & 1;
                      const entries = conflicts.cellMap.get(dbcBit) || [];
                      const isConflict = entries.length > 1;
                      const primary = entries[0];
                      const color = primary ? CAN_SIGNAL_COLORS[primary.colorIndex] : null;
                      const isHighlighted =
                        activeSigId !== null && entries.some((e) => e.signal.id === activeSigId);

                      return (
                        <button
                          key={bitInByte}
                          type="button"
                          onClick={() => handleToggleBitCell(byteIdx, bitInByte)}
                          title={
                            entries.length > 0
                              ? `DBC Bit ${dbcBit} · ${entries.map((e) => `${e.signal.name}[bit ${e.signalBit}]`).join(' ⚠ ')}`
                              : `Byte ${byteIdx} Bit ${bitInByte} (DBC Bit ${dbcBit})`
                          }
                          className={`relative h-10 rounded-md border flex flex-col items-center justify-center transition-all select-none ${
                            isConflict
                              ? 'bg-rose-500/25 border-rose-500 text-rose-300 ring-1 ring-rose-500'
                              : color
                                ? `${color.bg} ${color.border} ${bitVal === 1 ? 'font-bold' : 'opacity-85'}`
                                : bitVal === 1
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-slate-50 dark:bg-lab-bg border-slate-200 dark:border-lab-border text-slate-400'
                          } ${isHighlighted ? 'ring-2 ring-white scale-[1.03] z-10' : ''}`}
                        >
                          <span className="text-[8px] font-mono leading-none opacity-65">
                            {dbcBit}
                          </span>
                          <span className="text-xs font-mono leading-tight">{bitVal}</span>
                          {primary && (primary.isMsb || primary.isLsb) && (
                            <span className="absolute top-0.5 right-0.5 text-[7px] font-mono leading-none opacity-90">
                              {primary.isMsb && primary.isLsb ? 'B' : primary.isMsb ? 'M' : 'L'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <div className="text-[11px] font-mono text-center font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-lab-bg rounded py-1.5 border border-slate-200 dark:border-lab-border">
                      {byteVal.toString(16).toUpperCase().padStart(2, '0')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Signal Decode & Encode Table */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Signals · Live Bidirectional Codec (Edit Raw or Physical to Encode)</h3>
            <span className="text-xs text-slate-500">{signals.length} signal{signals.length === 1 ? '' : 's'}</span>
          </div>

          <div className="space-y-2.5">
            {decodedRows.map(({ sig, color, decoded }) => (
              <div
                key={sig.id}
                onMouseEnter={() => setActiveSigId(sig.id)}
                onMouseLeave={() => setActiveSigId(null)}
                className={`rounded-xl border p-3 transition-colors ${
                  decoded.outOfBounds
                    ? 'border-rose-500/50 bg-rose-500/5'
                    : 'border-slate-200 dark:border-lab-border bg-slate-50/70 dark:bg-lab-bg/70 hover:border-emerald-500/40'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`} />
                    <span className="font-mono text-sm font-bold">{sig.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-lab-card border border-slate-200 dark:border-lab-border font-mono text-[10px]">
                      {sig.startBit}|{sig.length}@{sig.byteOrder === 'motorola' ? '0' : '1'}
                      {sig.isSigned ? '-' : '+'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {sig.byteOrder === 'motorola' ? 'Motorola' : 'Intel'} · MSB={decoded.msbBit}→LSB={decoded.lsbBit}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {decoded.outOfBounds && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[10px] font-medium">
                        Exceeds DLC
                      </span>
                    )}
                    {decoded.outOfRange && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-medium">
                        Out of Range [{sig.min}, {sig.max}]
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setSignals((prev) => prev.filter((item) => item.id !== sig.id))}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title="Delete signal"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  {/* Raw editable input */}
                  <div className="sm:col-span-4">
                    <div className="text-[10px] text-slate-400 mb-0.5 flex justify-between font-mono">
                      <span>Raw ({sig.isSigned ? 'Signed' : 'Unsigned'})</span>
                      <span>0x{decoded.rawUnsigned.toString(16).toUpperCase()}</span>
                    </div>
                    <input
                      type="text"
                      value={decoded.rawValue.toString(10)}
                      onChange={(e) => handleRawSignalEdit(sig, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel font-mono text-xs"
                    />
                  </div>

                  {/* Physical value or enum dropdown */}
                  <div className="sm:col-span-5">
                    <div className="text-[10px] text-slate-400 mb-0.5 flex justify-between font-mono">
                      <span>Physical (×{sig.factor} {sig.offset >= 0 ? `+${sig.offset}` : sig.offset})</span>
                      {sig.unit && <span className="text-emerald-500">{sig.unit}</span>}
                    </div>
                    {sig.valueTable && Object.keys(sig.valueTable).length > 0 ? (
                      <select
                        value={Number(decoded.rawValue)}
                        onChange={(e) => handleRawSignalEdit(sig, e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold"
                      >
                        {!Object.prototype.hasOwnProperty.call(
                          sig.valueTable,
                          Number(decoded.rawValue),
                        ) && (
                          <option value={Number(decoded.rawValue)}>
                            {decoded.rawValue.toString(10)} (Undefined Enum)
                          </option>
                        )}
                        {Object.entries(sig.valueTable).map(([k, label]) => (
                          <option key={k} value={k}>
                            {k}: {label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="any"
                          value={Number(decoded.physicalValue.toFixed(6))}
                          onChange={(e) => handlePhysicalSignalEdit(sig, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold"
                        />
                        {sig.unit && (
                          <span className="text-xs font-mono text-slate-400 shrink-0">
                            {sig.unit}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Comment / Enum badge */}
                  <div className="sm:col-span-3 text-[11px] text-slate-500 dark:text-slate-400 truncate" title={sig.comment || decoded.enumLabel || ''}>
                    {decoded.enumLabel ? (
                      <span className="inline-block px-2 py-1 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium">
                        {decoded.enumLabel}
                      </span>
                    ) : (
                      sig.comment || '-'
                    )}
                  </div>
                </div>
              </div>
            ))}

            {signals.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-lab-border rounded-xl">
                No signals defined yet. Add a signal below or import a Vector DBC snippet.
              </div>
            )}
          </div>

          {/* Add custom signal inline form */}
          <form
            onSubmit={handleAddSignal}
            className="pt-3 border-t border-slate-200 dark:border-lab-border grid grid-cols-2 sm:grid-cols-12 gap-2 items-end"
          >
            <div className="col-span-2 sm:col-span-3">
              <label className="block text-[10px] text-slate-400 mb-0.5">Signal Name</label>
              <input
                type="text"
                value={newSigName}
                onChange={(e) => setNewSigName(e.target.value)}
                placeholder="e.g. MotorTemp"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                required
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] text-slate-400 mb-0.5">Start</label>
              <input
                type="number"
                min={0}
                max={dlc * 8 - 1}
                value={newStartBit}
                onChange={(e) => setNewStartBit(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] text-slate-400 mb-0.5">Len</label>
              <input
                type="number"
                min={1}
                max={64}
                value={newLength}
                onChange={(e) => setNewLength(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] text-slate-400 mb-0.5">Byte Order</label>
              <select
                value={newOrder}
                onChange={(e) => setNewOrder(e.target.value as CanByteOrder)}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
              >
                <option value="motorola">Motorola @0</option>
                <option value="intel">Intel @1</option>
              </select>
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] text-slate-400 mb-0.5">Scale</label>
              <input
                type="text"
                value={newFactor}
                onChange={(e) => setNewFactor(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] text-slate-400 mb-0.5">Offset</label>
              <input
                type="text"
                value={newOffset}
                onChange={(e) => setNewOffset(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[10px] text-slate-400 mb-0.5">Unit</label>
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="rpm"
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-1 flex items-center pb-1.5">
              <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSigned}
                  onChange={(e) => setNewSigned(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>Signed</span>
              </label>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <button
                type="submit"
                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center"
                title="Add signal"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Bottom Code / DBC Output */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCodeTab('c')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              codeTab === 'c'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
            }`}
          >
            Generate C99 Pack / Unpack Header (.h)
          </button>
          <button
            type="button"
            onClick={() => setCodeTab('dbc')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              codeTab === 'dbc'
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-400'
                : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
            }`}
          >
            Export Vector .dbc Snippet
          </button>
        </div>

        <CodeBlock
          title={
            codeTab === 'c'
              ? `${msgName} (${formatCanIdHex(parsedCanId, isExtended)}) C99 Codec Driver`
              : `${msgName} Standard Vector DBC Definition`
          }
          code={generatedOutput}
          language={codeTab === 'c' ? 'c' : 'dbc'}
          downloadFilename={
            codeTab === 'c'
              ? `${msgName.toLowerCase()}_codec.h`
              : `${msgName.toLowerCase()}.dbc`
          }
          maxHeightClass="max-h-[420px]"
        />
      </div>
    </div>
  );
};
