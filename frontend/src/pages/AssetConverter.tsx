import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileCode, Image as ImageIcon, Sparkles, Upload } from 'lucide-react';
import {
  ImageScanMode,
  convertRgbaToEmbeddedAsset,
  formatHexDump,
  formatUint8CArray,
  generateIntelHex,
  parseIntelHex,
} from '../utils/assetConverter';
import { parseInputData } from '../utils/crc';
import { CodeBlock } from '../components/CodeBlock';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

type AssetTab = 'image' | 'firmware';

interface AssetPresetPayload {
  tab: AssetTab;
  imgWidth: number;
  imgHeight: number;
  scanMode: ImageScanMode;
  threshold: number;
  invert: boolean;
  dither: boolean;
  varName: string;
}

const SAMPLE_STM32_HEX = `:020000040800F2
:1000000000500020090100083D0100084101000881
:1000100045010008490100084D01000800000000FB
:100020000000000000000000000000005101000876
:00000001FF`;

export const AssetConverter: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets } = useWorkspace();

  const [tab, setTab] = useState<AssetTab>('image');

  // Image converter state
  const [imgWidth, setImgWidth] = useState(64);
  const [imgHeight, setImgHeight] = useState(64);
  const [scanMode, setScanMode] = useState<ImageScanMode>('mono_vert_page');
  const [threshold, setThreshold] = useState(128);
  const [invert, setInvert] = useState(false);
  const [dither, setDither] = useState(false);
  const [varName, setVarName] = useState('oled_logo_64x64');
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [converted, setConverted] = useState<ReturnType<typeof convertRgbaToEmbeddedAsset> | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  // Firmware / HEX state
  const [fwBaseAddrHex, setFwBaseAddrHex] = useState('08000000');
  const [fwBytes, setFwBytes] = useState<Uint8Array>(() => {
    const parsed = parseIntelHex(SAMPLE_STM32_HEX);
    return parsed.bytes;
  });
  const [fwSourceInfo, setFwSourceInfo] = useState('Sample STM32 Vector Table (48 bytes @ 0x08000000)');
  const [fwError, setFwError] = useState<string | null>(null);
  const [fwPasteText, setFwPasteText] = useState(SAMPLE_STM32_HEX);
  const [fwSliceStart, setFwSliceStart] = useState(0);
  const [fwSliceLen, setFwSliceLen] = useState(48);
  const [fwVarName, setFwVarName] = useState('firmware_blob');
  const [fwOutTab, setFwOutTab] = useState<'dump' | 'carray' | 'ihex'>('dump');

  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'asset-converter');
    if (found) {
      const p = found.payload as AssetPresetPayload;
      if (p.tab) setTab(p.tab);
      if (p.imgWidth) setImgWidth(p.imgWidth);
      if (p.imgHeight) setImgHeight(p.imgHeight);
      if (p.scanMode) setScanMode(p.scanMode);
      if (p.threshold !== undefined) setThreshold(p.threshold);
      if (p.invert !== undefined) setInvert(p.invert);
      if (p.dither !== undefined) setDither(p.dither);
      if (p.varName) setVarName(p.varName);
    }
  }, [searchParams, presets]);

  // Draw crisp built-in MCU demo graphic when no file uploaded yet
  const generateDemoGraphic = useCallback(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 128, 128);

    // Draw MCU chip body
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(30, 30, 68, 68);

    // Pins on all 4 sides
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      const pos = 40 + i * 15;
      ctx.fillRect(pos, 14, 6, 16);
      ctx.fillRect(pos, 98, 6, 16);
      ctx.fillRect(14, pos, 16, 6);
      ctx.fillRect(98, pos, 16, 6);
    }

    // Inner text
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MCU', 64, 58);
    ctx.font = 'bold 12px monospace';
    ctx.fillText('32-BIT', 64, 80);

    setSourceImageUrl(c.toDataURL('image/png'));
  }, []);

  useEffect(() => {
    if (!sourceImageUrl) {
      generateDemoGraphic();
    }
  }, [sourceImageUrl, generateDemoGraphic]);

  // Process image whenever source or options change
  useEffect(() => {
    if (!sourceImageUrl) return;
    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      const w = Math.max(1, Math.min(512, imgWidth));
      const h = Math.max(1, Math.min(512, imgHeight));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d')!;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);

      const res = convertRgbaToEmbeddedAsset(imageData.data, {
        width: w,
        height: h,
        mode: scanMode,
        threshold,
        invert,
        dither,
        varName,
      });
      setConverted(res);

      // Paint pixel preview canvas
      const preview = previewCanvasRef.current;
      if (preview) {
        preview.width = w;
        preview.height = h;
        const pCtx = preview.getContext('2d')!;
        const outImgData = new ImageData(new Uint8ClampedArray(res.previewRgba), w, h);
        pCtx.putImageData(outImgData, 0, 0);
      }
    };
    img.src = sourceImageUrl;
  }, [sourceImageUrl, imgWidth, imgHeight, scanMode, threshold, invert, dither, varName]);

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceImageUrl(reader.result);
        const cleanBase = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_]/g, '_');
        if (cleanBase) setVarName(`img_${cleanBase}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const downloadBinary = (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Firmware / HEX handlers
  const handleFirmwareFile = (file: File | undefined) => {
    if (!file) return;
    setFwError(null);
    if (file.name.toLowerCase().endsWith('.hex') || file.name.toLowerCase().endsWith('.ihex')) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        setFwPasteText(text);
        const parsed = parseIntelHex(text, 0xff);
        if (parsed.error) {
          setFwError(parsed.error);
          return;
        }
        setFwBytes(parsed.bytes);
        setFwBaseAddrHex(parsed.baseAddress.toString(16).toUpperCase().padStart(8, '0'));
        setFwSliceStart(0);
        setFwSliceLen(parsed.bytes.length);
        setFwSourceInfo(
          `Intel HEX: ${file.name} (${parsed.bytes.length} bytes, ${parsed.recordCount} records)`,
        );
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const buf = reader.result as ArrayBuffer;
        const arr = new Uint8Array(buf);
        setFwBytes(arr);
        setFwSliceStart(0);
        setFwSliceLen(arr.length);
        setFwSourceInfo(`Raw Binary: ${file.name} (${arr.length} bytes)`);
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const handleParsePastedFw = () => {
    setFwError(null);
    const trimmed = fwPasteText.trim();
    if (!trimmed) {
      setFwError('Please enter Intel HEX records or raw hex bytes.');
      return;
    }
    if (trimmed.startsWith(':')) {
      const parsed = parseIntelHex(trimmed, 0xff);
      if (parsed.error) {
        setFwError(parsed.error);
        return;
      }
      setFwBytes(parsed.bytes);
      setFwBaseAddrHex(parsed.baseAddress.toString(16).toUpperCase().padStart(8, '0'));
      setFwSliceStart(0);
      setFwSliceLen(parsed.bytes.length);
      setFwSourceInfo(`Parsed pasted Intel HEX (${parsed.bytes.length} bytes)`);
    } else {
      const parsed = parseInputData(trimmed, 'hex');
      if (parsed.error) {
        setFwError(parsed.error);
        return;
      }
      setFwBytes(parsed.bytes);
      setFwSliceStart(0);
      setFwSliceLen(parsed.bytes.length);
      setFwSourceInfo(`Parsed pasted hex bytes (${parsed.bytes.length} bytes)`);
    }
  };

  const baseAddrNum = useMemo(() => {
    const clean = fwBaseAddrHex.replace(/^0x/i, '').trim();
    return /^[0-9a-fA-F]+$/.test(clean) ? parseInt(clean, 16) >>> 0 : 0x08000000;
  }, [fwBaseAddrHex]);

  const slicedBytes = useMemo(() => {
    const start = Math.max(0, Math.min(fwBytes.length, fwSliceStart));
    const end = Math.max(start, Math.min(fwBytes.length, start + Math.max(0, fwSliceLen)));
    return fwBytes.slice(start, end);
  }, [fwBytes, fwSliceStart, fwSliceLen]);

  const fwOutputCode = useMemo(() => {
    const effectiveBase = (baseAddrNum + Math.max(0, fwSliceStart)) >>> 0;
    if (fwOutTab === 'dump') {
      return formatHexDump(slicedBytes, effectiveBase, 256);
    }
    if (fwOutTab === 'ihex') {
      return generateIntelHex(slicedBytes, effectiveBase, 16);
    }
    return formatUint8CArray(
      slicedBytes,
      fwVarName,
      `Base: 0x${effectiveBase.toString(16).toUpperCase().padStart(8, '0')}`,
      16,
    );
  }, [fwOutTab, slicedBytes, baseAddrNum, fwSliceStart, fwVarName]);

  return (
    <div className="space-y-5">
      <SyncPresetBar<AssetPresetPayload>
        toolId="asset-converter"
        defaultSaveName={tab === 'image' ? `Bitmap-${scanMode}-${imgWidth}x${imgHeight}` : 'Firmware-Config'}
        getCurrentPayload={() => ({
          tab,
          imgWidth,
          imgHeight,
          scanMode,
          threshold,
          invert,
          dither,
          varName,
        })}
        onApplyPreset={(p) => {
          if (p.tab) setTab(p.tab);
          if (p.imgWidth) setImgWidth(p.imgWidth);
          if (p.imgHeight) setImgHeight(p.imgHeight);
          if (p.scanMode) setScanMode(p.scanMode);
          if (p.threshold !== undefined) setThreshold(p.threshold);
          if (p.invert !== undefined) setInvert(p.invert);
          if (p.dither !== undefined) setDither(p.dither);
          if (p.varName) setVarName(p.varName);
        }}
      />

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-3 max-w-xl">
        <button
          type="button"
          onClick={() => setTab('image')}
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left transition-all ${
            tab === 'image'
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
              : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border'
          }`}
        >
          <ImageIcon className="w-5 h-5 shrink-0" />
          <div>
            <div className="text-xs font-semibold">Image to C Array (OLED / RGB565)</div>
            <div className="text-[11px] text-slate-500">SSD1306 Bitmap &amp; SPI LCD Buffers</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('firmware')}
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left transition-all ${
            tab === 'firmware'
              ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-700 dark:text-cyan-300'
              : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border'
          }`}
        >
          <FileCode className="w-5 h-5 shrink-0" />
          <div>
            <div className="text-xs font-semibold">Bin / Intel HEX Firmware Tool</div>
            <div className="text-[11px] text-slate-500">Hex Dump, Slicing &amp; C Array Export</div>
          </div>
        </button>
      </div>

      {/* TAB 1: IMAGE TO C ARRAY */}
      {tab === 'image' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left Controls & Preview */}
          <div className="xl:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
              {/* Upload area */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-lab-border hover:border-emerald-500/70 bg-slate-50 dark:bg-lab-bg text-xs font-medium transition-colors">
                  <Upload className="w-4 h-4 text-emerald-500" />
                  <span>Upload PNG / JPG / SVG Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFile(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={generateDemoGraphic}
                  className="px-3 py-3 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-cyan-500/60 text-xs inline-flex items-center gap-1.5"
                  title="Generate sample MCU icon"
                >
                  <Sparkles className="w-4 h-4 text-cyan-500" />
                  Sample Icon
                </button>
              </div>

              {/* Resolution quick presets */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Display Presets:</span>
                  {[
                    [128, 64],
                    [128, 32],
                    [64, 64],
                    [32, 32],
                    [16, 16],
                  ].map(([w, h]) => (
                    <button
                      key={`${w}x${h}`}
                      type="button"
                      onClick={() => {
                        setImgWidth(w);
                        setImgHeight(h);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-100 dark:bg-lab-card hover:text-emerald-500 font-mono"
                    >
                      {w}×{h}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Width (px)</label>
                    <input
                      type="number"
                      min={1}
                      max={320}
                      value={imgWidth}
                      onChange={(e) => setImgWidth(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Height (px)</label>
                    <input
                      type="number"
                      min={1}
                      max={320}
                      value={imgHeight}
                      onChange={(e) => setImgHeight(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">C Symbol Name</label>
                    <input
                      type="text"
                      value={varName}
                      onChange={(e) => setVarName(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Scan / Color Format</label>
                <select
                  value={scanMode}
                  onChange={(e) => setScanMode(e.target.value as ImageScanMode)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
                >
                  <option value="mono_vert_page">1-bit Vertical Page (SSD1306 / SH1106 OLED LSB Top)</option>
                  <option value="mono_horiz_msb">1-bit Horizontal MSB-First (Adafruit GFX / LCD)</option>
                  <option value="mono_horiz_lsb">1-bit Horizontal LSB-First (u8g2 XBM)</option>
                  <option value="rgb565_be">RGB565 Big-Endian uint8_t (SPI LCD DMA Ready)</option>
                  <option value="rgb565_le">RGB565 Little-Endian uint16_t (LVGL / 16-bit Bus)</option>
                </select>
              </div>

              {scanMode.startsWith('mono_') && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-500">Binarization Threshold</span>
                      <span className="font-mono font-semibold">{threshold}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div className="flex items-center gap-5 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={invert}
                        onChange={(e) => setInvert(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Invert</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dither}
                        onChange={(e) => setDither(e.target.checked)}
                        className="rounded accent-emerald-500"
                      />
                      <span>Floyd-Steinberg Dithering</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Pixel Preview Stage */}
            <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-slate-950 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="font-semibold">Hardware Display Pixel Preview</span>
                <span className="font-mono text-emerald-400">
                  {imgWidth}×{imgHeight} · {converted?.byteCount ?? 0} bytes
                </span>
              </div>
              <div className="min-h-[220px] flex items-center justify-center rounded-xl bg-[#060b14] border border-slate-800 p-4 overflow-auto">
                <canvas
                  ref={previewCanvasRef}
                  className="pixelated border border-emerald-500/30 shadow-lg shadow-emerald-500/10"
                  style={{
                    width: `${Math.min(360, imgWidth * (imgWidth <= 64 ? 4 : 2))}px`,
                    height: 'auto',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Right C Array Output */}
          <div className="xl:col-span-7 space-y-3">
            <CodeBlock
              title={`${varName} (${converted?.byteCount ?? 0} bytes)`}
              code={converted?.cCode || '// Waiting for image...'}
              language="c"
              downloadFilename={`${varName}.h`}
              maxHeightClass="max-h-[600px]"
              actions={
                converted && (
                  <button
                    type="button"
                    onClick={() => downloadBinary(converted.bytes, `${varName}.bin`)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.bin</span>
                  </button>
                )
              }
            />
          </div>
        </div>
      )}

      {/* TAB 2: FIRMWARE / INTEL HEX CONVERTER */}
      {tab === 'firmware' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 border-dashed border-slate-300 dark:border-lab-border hover:border-cyan-500/70 bg-slate-50 dark:bg-lab-bg text-xs font-medium">
                <Upload className="w-4 h-4 text-cyan-500" />
                <span>Import .hex (Intel HEX) or .bin Firmware</span>
                <input
                  type="file"
                  accept=".hex,.ihex,.bin,.rom,*"
                  className="hidden"
                  onChange={(e) => handleFirmwareFile(e.target.files?.[0])}
                />
              </label>

              <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                {fwSourceInfo}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Or paste Intel HEX text / raw hex bytes:</span>
                <button
                  type="button"
                  onClick={handleParsePastedFw}
                  className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium"
                >
                  Parse Pasted Data
                </button>
              </div>
              <textarea
                rows={4}
                value={fwPasteText}
                onChange={(e) => setFwPasteText(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
              {fwError && <div className="text-xs text-rose-500">{fwError}</div>}
            </div>

            {/* Slice & Address Controls */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-lab-border/70">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Flash Base Address (Hex)</label>
                <div className="flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg px-2">
                  <span className="text-xs font-mono text-slate-400">0x</span>
                  <input
                    type="text"
                    value={fwBaseAddrHex}
                    onChange={(e) => setFwBaseAddrHex(e.target.value)}
                    className="w-full py-1.5 pl-1 bg-transparent font-mono text-xs focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Slice Offset (Bytes)</label>
                <input
                  type="number"
                  min={0}
                  max={fwBytes.length}
                  value={fwSliceStart}
                  onChange={(e) => setFwSliceStart(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Slice Length (Bytes)</label>
                <input
                  type="number"
                  min={1}
                  max={fwBytes.length}
                  value={fwSliceLen}
                  onChange={(e) => setFwSliceLen(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">C Variable Name</label>
                <input
                  type="text"
                  value={fwVarName}
                  onChange={(e) => setFwVarName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {[
                { id: 'dump', label: 'Hex + ASCII Dump' },
                { id: 'carray', label: 'const uint8_t[] C Array' },
                { id: 'ihex', label: 'Export Intel HEX' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFwOutTab(t.id as typeof fwOutTab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    fwOutTab === t.id
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-slate-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => downloadBinary(slicedBytes, `${fwVarName}.bin`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              Export Slice .bin ({slicedBytes.length} bytes)
            </button>
          </div>

          <CodeBlock
            title={`Current Slice: ${slicedBytes.length} bytes`}
            code={fwOutputCode}
            language={fwOutTab === 'carray' ? 'c' : fwOutTab === 'ihex' ? 'hex' : 'dump'}
            downloadFilename={
              fwOutTab === 'carray'
                ? `${fwVarName}.h`
                : fwOutTab === 'ihex'
                  ? `${fwVarName}.hex`
                  : `${fwVarName}_dump.txt`
            }
            maxHeightClass="max-h-[460px]"
          />
        </div>
      )}
    </div>
  );
};
