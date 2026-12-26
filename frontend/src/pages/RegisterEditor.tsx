import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  BUILTIN_REGISTER_TEMPLATES,
  BitWidth,
  FIELD_COLORS,
  RegisterField,
  RegisterTemplate,
  clampToWidth,
  extractBits,
  formatBinGrouped,
  formatHex,
  generateBitSliceCCode,
  generateRegisterMacrosCCode,
  getBit,
  getByteBreakdown,
  insertBits,
  parseNumericInput,
  toSignedBigInt,
  toggleBit,
  widthMask,
} from '../utils/register';
import { CodeBlock } from '../components/CodeBlock';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

interface RegisterSavedPayload {
  regName: string;
  width: BitWidth;
  valueHex: string;
  fields: RegisterField[];
}

export const RegisterEditor: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets } = useWorkspace();

  const [regName, setRegName] = useState('USART1->CR1');
  const [width, setWidth] = useState<BitWidth>(32);
  const [value, setValue] = useState<bigint>(0x0000202cn);
  const [rawInput, setRawInput] = useState('0x0000202C');
  const [inputError, setInputError] = useState<string | null>(null);
  const [fields, setFields] = useState<RegisterField[]>(
    BUILTIN_REGISTER_TEMPLATES[1].fields,
  );

  // Bit slice inspector
  const [sliceMsb, setSliceMsb] = useState(15);
  const [sliceLsb, setSliceLsb] = useState(0);
  const [codeTab, setCodeTab] = useState<'macros' | 'slice'>('macros');

  // Add new field form
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldMsb, setNewFieldMsb] = useState(7);
  const [newFieldLsb, setNewFieldLsb] = useState(0);
  const [newFieldAccess, setNewFieldAccess] = useState<RegisterField['access']>('RW');
  const [newFieldDesc, setNewFieldDesc] = useState('');

  const updateValue = (nextVal: bigint, nextWidth: BitWidth = width) => {
    const clamped = clampToWidth(nextVal, nextWidth);
    setValue(clamped);
    setRawInput(formatHex(clamped, nextWidth));
    setInputError(null);
  };

  const applyTemplate = (tpl: RegisterTemplate) => {
    setRegName(tpl.name.replace(/\s+/g, '_'));
    setWidth(tpl.width);
    const parsed = parseNumericInput(tpl.defaultValueHex, tpl.width) ?? 0n;
    updateValue(parsed, tpl.width);
    setFields(tpl.fields);
    setSliceMsb(Math.min(tpl.width - 1, tpl.fields[0]?.msb ?? 7));
    setSliceLsb(tpl.fields[0]?.lsb ?? 0);
  };

  const applySavedPayload = (payload: RegisterSavedPayload) => {
    const w = payload.width || 32;
    setRegName(payload.regName || 'CUSTOM_REG');
    setWidth(w);
    const parsed = parseNumericInput(payload.valueHex || '0x0', w) ?? 0n;
    updateValue(parsed, w);
    setFields(Array.isArray(payload.fields) ? payload.fields : []);
  };

  // Support jumping directly to a preset via Ctrl+K (?preset=<id>)
  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'register-editor');
    if (found) {
      applySavedPayload(found.payload as RegisterSavedPayload);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, presets]);

  const handleWidthChange = (nextWidth: BitWidth) => {
    setWidth(nextWidth);
    updateValue(value, nextWidth);
    setSliceMsb((m) => Math.min(m, nextWidth - 1));
    setSliceLsb((l) => Math.min(l, nextWidth - 1));
  };

  const handleRawInputChange = (txt: string) => {
    setRawInput(txt);
    const parsed = parseNumericInput(txt, width);
    if (parsed === null) {
      setInputError('Supports 0x hex, 0b binary, decimal, or 0o octal');
    } else {
      setInputError(null);
      setValue(parsed);
    }
  };

  const handleSwapEndian = () => {
    const bytes = getByteBreakdown(value, width); // LSB first
    let swapped = 0n;
    for (let i = 0; i < bytes.length; i++) {
      swapped = (swapped << 8n) | BigInt(bytes[i]);
    }
    updateValue(swapped);
  };

  // Map each bit index -> field + color
  const bitToField = useMemo(() => {
    const map = new Map<number, { field: RegisterField; color: (typeof FIELD_COLORS)[number] }>();
    fields.forEach((f, idx) => {
      const color = FIELD_COLORS[(f.colorIndex ?? idx) % FIELD_COLORS.length];
      for (let b = f.lsb; b <= f.msb; b++) {
        map.set(b, { field: f, color });
      }
    });
    return map;
  }, [fields]);

  // Split bits into clean 16-bit rows (top row = high bits)
  const bitRows = useMemo(() => {
    const rows: number[][] = [];
    const rowSize = width >= 16 ? 16 : width;
    for (let high = width - 1; high >= 0; high -= rowSize) {
      const row: number[] = [];
      for (let b = high; b >= Math.max(0, high - rowSize + 1); b--) {
        row.push(b);
      }
      rows.push(row);
    }
    return rows;
  }, [width]);

  const bytesLE = useMemo(() => getByteBreakdown(value, width), [value, width]);

  const float32View = useMemo(() => {
    if (width !== 32) return null;
    const buf = new ArrayBuffer(4);
    const dv = new DataView(buf);
    dv.setUint32(0, Number(value & 0xffffffffn), false);
    return dv.getFloat32(0, false);
  }, [value, width]);

  const sliceHigh = Math.min(width - 1, Math.max(sliceMsb, sliceLsb));
  const sliceLow = Math.max(0, Math.min(sliceMsb, sliceLsb));
  const sliceVal = extractBits(value, sliceHigh, sliceLow);

  const generatedCode = useMemo(() => {
    if (codeTab === 'slice') {
      return generateBitSliceCCode(regName, sliceHigh, sliceLow, value, width);
    }
    return generateRegisterMacrosCCode(regName, width, value, fields);
  }, [codeTab, regName, sliceHigh, sliceLow, value, width, fields]);

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    const fname = newFieldName.trim();
    if (!fname) return;
    const msb = Math.min(width - 1, Math.max(newFieldMsb, newFieldLsb));
    const lsb = Math.max(0, Math.min(newFieldMsb, newFieldLsb));
    setFields((prev) => [
      {
        id: `fld_${Date.now().toString(36)}`,
        name: fname,
        msb,
        lsb,
        access: newFieldAccess,
        description: newFieldDesc.trim(),
      },
      ...prev,
    ]);
    setNewFieldName('');
    setNewFieldDesc('');
  };

  return (
    <div className="space-y-5">
      <SyncPresetBar<RegisterSavedPayload>
        toolId="register-editor"
        defaultSaveName={regName}
        getCurrentPayload={() => ({
          regName,
          width,
          valueHex: formatHex(value, width),
          fields,
        })}
        onApplyPreset={(payload) => applySavedPayload(payload)}
      />

      {/* Built-in Register Presets & Width Toolbar */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Built-in Register Templates:</span>
            {BUILTIN_REGISTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                title={tpl.description}
              >
                {tpl.name}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-100 dark:bg-lab-bg p-0.5 text-xs font-mono">
            {([8, 16, 32, 64] as BitWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => handleWidthChange(w)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  width === w
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {w}-bit
              </button>
            ))}
          </div>
        </div>

        {/* Input & Quick Bitwise Operations */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Register Name</label>
            <input
              type="text"
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
          </div>
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Register Value (0x / 0b / Dec)
            </label>
            <input
              type="text"
              value={rawInput}
              onChange={(e) => handleRawInputChange(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border font-mono text-sm font-semibold focus:outline-none focus:ring-2 ${
                inputError
                  ? 'border-rose-500 bg-rose-500/5 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500/50'
              }`}
            />
            {inputError && <div className="text-[11px] text-rose-500 mt-1">{inputError}</div>}
          </div>

          <div className="lg:col-span-5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateValue(0n)}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Zero
            </button>
            <button
              type="button"
              onClick={() => updateValue(widthMask(width))}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card font-mono"
            >
              ALL 1
            </button>
            <button
              type="button"
              onClick={() => updateValue(~value)}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card font-mono"
            >
              ~NOT
            </button>
            <button
              type="button"
              onClick={() => updateValue(value << 1n)}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card font-mono inline-flex items-center"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              &lt;&lt;1
            </button>
            <button
              type="button"
              onClick={() => updateValue(value >> 1n)}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card font-mono inline-flex items-center"
            >
              &gt;&gt;1
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSwapEndian}
              className="px-2.5 py-2 rounded-lg text-xs border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card inline-flex items-center gap-1"
              title="Swap byte endianness"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap Endian
            </button>
          </div>
        </div>

        {/* Multi-base Live Readout Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2">
            <div className="text-[10px] uppercase text-slate-400">HEX</div>
            <div className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 break-all">
              {formatHex(value, width)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2">
            <div className="text-[10px] uppercase text-slate-400">Unsigned / Signed</div>
            <div className="font-mono text-xs break-all">
              {value.toString(10)} / <span className="text-cyan-500">{toSignedBigInt(value, width).toString(10)}</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2">
            <div className="text-[10px] uppercase text-slate-400">Little-Endian Bytes (Mem[0..N])</div>
            <div className="font-mono text-xs break-all">
              {bytesLE.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-slate-200 dark:border-lab-border px-3 py-2">
            <div className="text-[10px] uppercase text-slate-400">
              {width === 32 ? 'IEEE 754 Float32' : 'Binary (Grouped)'}
            </div>
            <div className="font-mono text-xs truncate" title={formatBinGrouped(value, width)}>
              {width === 32 && float32View !== null
                ? Number.isFinite(float32View)
                  ? float32View.toPrecision(7)
                  : String(float32View)
                : formatBinGrouped(value, width)}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Bit Grid */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Interactive Bit Matrix (Click any bit to toggle 0 / 1)</h3>
            <p className="text-xs text-slate-500">
              Grouped by nibbles and bytes; named bitfields are color-coded — hover for details
            </p>
          </div>
          <div className="text-xs font-mono text-slate-400">
            MSB [{width - 1}] → LSB [0]
          </div>
        </div>

        <div className="space-y-3 overflow-x-auto pb-1">
          {bitRows.map((row, rowIdx) => (
            <div key={rowIdx} className="min-w-[680px]">
              <div className="grid grid-cols-16 gap-1.5" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                {row.map((bitIdx) => {
                  const bitVal = getBit(value, bitIdx);
                  const fieldMeta = bitToField.get(bitIdx);
                  const inSlice = bitIdx >= sliceLow && bitIdx <= sliceHigh;
                  const isNibbleGap = bitIdx > 0 && bitIdx % 4 === 0;
                  return (
                    <button
                      key={bitIdx}
                      type="button"
                      onClick={() => updateValue(toggleBit(value, bitIdx, width))}
                      title={
                        fieldMeta
                          ? `Bit ${bitIdx} · ${fieldMeta.field.name} [${fieldMeta.field.msb}:${fieldMeta.field.lsb}] (${fieldMeta.field.access}): ${fieldMeta.field.description}`
                          : `Bit ${bitIdx} (click to toggle)`
                      }
                      className={`relative flex flex-col items-center justify-center py-2 px-0.5 rounded-lg border transition-all select-none ${
                        isNibbleGap ? 'mr-1' : ''
                      } ${
                        bitVal === 1
                          ? fieldMeta
                            ? `${fieldMeta.color.bg} ${fieldMeta.color.border} ${fieldMeta.color.text} shadow-sm`
                            : 'bg-emerald-500/20 border-emerald-500/70 text-emerald-700 dark:text-emerald-300 shadow-sm'
                          : fieldMeta
                            ? `bg-slate-50 dark:bg-lab-bg/70 ${fieldMeta.color.border} text-slate-400`
                            : 'bg-slate-50 dark:bg-lab-bg/70 border-slate-200 dark:border-lab-border text-slate-400 hover:border-slate-400'
                      } ${inSlice ? 'ring-2 ring-cyan-400/70 ring-offset-1 ring-offset-white dark:ring-offset-lab-panel' : ''}`}
                    >
                      <span className="text-[10px] font-mono opacity-70 leading-none mb-1">
                        {bitIdx}
                      </span>
                      <span className="text-base font-mono font-bold leading-none">{bitVal}</span>
                      {fieldMeta && (
                        <span className="text-[9px] font-mono truncate max-w-full px-0.5 mt-1 opacity-85">
                          {fieldMeta.field.name.slice(0, 5)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Bit Slice Extractor Bar */}
        <div className="rounded-xl bg-slate-50 dark:bg-lab-bg border border-cyan-500/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="font-semibold text-cyan-600 dark:text-cyan-400">
              Bit-Slice Extractor [MSB : LSB]
            </span>
            <div className="inline-flex items-center gap-1.5 font-mono">
              <input
                type="number"
                min={0}
                max={width - 1}
                value={sliceMsb}
                onChange={(e) => setSliceMsb(Math.max(0, Math.min(width - 1, Number(e.target.value))))}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-card text-center"
              />
              <span>:</span>
              <input
                type="number"
                min={0}
                max={width - 1}
                value={sliceLsb}
                onChange={(e) => setSliceLsb(Math.max(0, Math.min(width - 1, Number(e.target.value))))}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-lab-border bg-white dark:bg-lab-card text-center"
              />
            </div>
            <span className="text-slate-500">
              Width: <strong className="font-mono text-slate-700 dark:text-slate-200">{sliceHigh - sliceLow + 1} bit</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span>
              HEX:{' '}
              <strong className="text-cyan-600 dark:text-cyan-400">
                0x{sliceVal.toString(16).toUpperCase()}
              </strong>
            </span>
            <span>
              DEC: <strong>{sliceVal.toString(10)}</strong>
            </span>
            <span>
              BIN: <strong>0b{sliceVal.toString(2).padStart(sliceHigh - sliceLow + 1, '0')}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Split: Named Bitfields Editor & C Code Generator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Named Fields Interactive Table */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Named Bitfields &amp; Direct Edit</h3>
            <span className="text-xs text-slate-500">{fields.length} field{fields.length === 1 ? '' : 's'}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-lab-border text-slate-500">
                  <th className="py-2 pr-2">Bits</th>
                  <th className="py-2 pr-2">Name</th>
                  <th className="py-2 pr-2">Access</th>
                  <th className="py-2 pr-2">Value / Quick Edit</th>
                  <th className="py-2 pr-2">Description</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-lab-border/60">
                {fields.map((f, idx) => {
                  const color = FIELD_COLORS[(f.colorIndex ?? idx) % FIELD_COLORS.length];
                  const fVal = extractBits(value, f.msb, f.lsb);
                  const maxFieldVal = Number((1n << BigInt(Math.min(30, f.msb - f.lsb + 1))) - 1n);
                  return (
                    <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-lab-card/40">
                      <td className="py-2 pr-2 font-mono whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSliceMsb(f.msb);
                            setSliceLsb(f.lsb);
                          }}
                          className="inline-flex items-center gap-1.5 hover:text-cyan-500"
                          title="Highlight this bit slice"
                        >
                          <span className={`w-2 h-2 rounded-full ${color.dot}`} />
                          <span>
                            [{f.msb === f.lsb ? f.msb : `${f.msb}:${f.lsb}`}]
                          </span>
                        </button>
                      </td>
                      <td className="py-2 pr-2 font-mono font-semibold">{f.name}</td>
                      <td className="py-2 pr-2">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-lab-card font-mono text-[10px]">
                          {f.access}
                        </span>
                      </td>
                      <td className="py-2 pr-2">
                        {f.enums ? (
                          <select
                            value={Number(fVal)}
                            onChange={(e) =>
                              updateValue(insertBits(value, BigInt(e.target.value), f.msb, f.lsb, width))
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                          >
                            {Object.entries(f.enums).map(([k, label]) => (
                              <option key={k} value={k}>
                                {k}: {label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 font-mono">
                            <input
                              type="number"
                              min={0}
                              max={maxFieldVal}
                              value={Number(fVal)}
                              onChange={(e) => {
                                const n = Math.max(0, Number(e.target.value) || 0);
                                updateValue(insertBits(value, BigInt(n), f.msb, f.lsb, width));
                              }}
                              className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                            />
                            <span className="text-[11px] text-slate-400">
                              0x{fVal.toString(16).toUpperCase()}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-slate-500 dark:text-slate-400 max-w-[200px] truncate" title={f.description}>
                        {f.description || '-'}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setFields((prev) => prev.filter((item) => item.id !== f.id))}
                          className="p-1 text-slate-400 hover:text-rose-500"
                          title="Delete field"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {fields.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No bitfields defined yet. Add a custom bitfield below.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Add new bitfield inline form */}
          <form
            onSubmit={handleAddField}
            className="pt-3 border-t border-slate-200 dark:border-lab-border grid grid-cols-2 sm:grid-cols-12 gap-2 items-center"
          >
            <input
              type="text"
              value={newFieldName}
              onChange={(e) => setNewFieldName(e.target.value)}
              placeholder="Field (e.g. EN)"
              className="col-span-2 sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              required
            />
            <input
              type="number"
              min={0}
              max={width - 1}
              value={newFieldMsb}
              onChange={(e) => setNewFieldMsb(Number(e.target.value))}
              placeholder="MSB"
              className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              title="Most Significant Bit (MSB)"
            />
            <input
              type="number"
              min={0}
              max={width - 1}
              value={newFieldLsb}
              onChange={(e) => setNewFieldLsb(Number(e.target.value))}
              placeholder="LSB"
              className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              title="Least Significant Bit (LSB)"
            />
            <select
              value={newFieldAccess}
              onChange={(e) => setNewFieldAccess(e.target.value as RegisterField['access'])}
              className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
            >
              <option value="RW">RW</option>
              <option value="RO">RO</option>
              <option value="WO">WO</option>
              <option value="W1C">W1C</option>
            </select>
            <input
              type="text"
              value={newFieldDesc}
              onChange={(e) => setNewFieldDesc(e.target.value)}
              placeholder="Description"
              className="col-span-2 sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
            />
            <button
              type="submit"
              className="col-span-2 sm:col-span-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center"
              title="Add bitfield"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right: C Mask / Macro Code Generator */}
        <div className="xl:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCodeTab('macros')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                codeTab === 'macros'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
              }`}
            >
              Full Register C Macros
            </button>
            <button
              type="button"
              onClick={() => setCodeTab('slice')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                codeTab === 'slice'
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-400'
                  : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
              }`}
            >
              Slice [{sliceHigh}:{sliceLow}] Mask Code
            </button>
          </div>

          <CodeBlock
            title={
              codeTab === 'macros'
                ? `${regName} Bitfield Masks & Macros`
                : `${regName}[${sliceHigh}:${sliceLow}] Read / Modify / Clear`
            }
            code={generatedCode}
            language="c"
            downloadFilename={`${regName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase()}_reg.h`}
            maxHeightClass="max-h-[460px]"
          />
        </div>
      </div>
    </div>
  );
};
