import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Image as ImageIcon, ZoomIn, ZoomOut } from 'lucide-react';
// @ts-expect-error wavedrom ships CJS without bundled TS types
import wavedrom from 'wavedrom';
// @ts-expect-error wavedrom skins CJS modules
import defaultSkin from 'wavedrom/skins/default.js';
// @ts-expect-error wavedrom skins CJS modules
import darkSkin from 'wavedrom/skins/dark.js';
// @ts-expect-error wavedrom skins CJS modules
import lowkeySkin from 'wavedrom/skins/lowkey.js';
// @ts-expect-error wavedrom skins CJS modules
import narrowSkin from 'wavedrom/skins/narrow.js';
import { WAVEDROM_TEMPLATES, parseWaveDromSource } from '../utils/wavedromTemplates';
import { SyncPresetBar } from '../components/SyncPresetBar';
import { useWorkspace } from '../context/WorkspaceContext';

type WaveSkinName = 'dark' | 'default' | 'narrow' | 'lowkey';

interface WaveDromSavedPayload {
  title: string;
  source: string;
  skin: WaveSkinName;
}

const MERGED_SKINS = Object.assign({}, defaultSkin, darkSkin, lowkeySkin, narrowSkin);

const SYNTAX_HINTS = [
  { token: 'p', desc: 'Rising clock' },
  { token: 'n', desc: 'Falling clock' },
  { token: '0 / 1', desc: 'Low / High' },
  { token: '.', desc: 'Repeat cycle' },
  { token: '= 2..9', desc: 'Data bus' },
  { token: 'x / z', desc: 'Unknown / Hi-Z' },
];

export const WaveDromEditor: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { presets, theme } = useWorkspace();

  const [title, setTitle] = useState(WAVEDROM_TEMPLATES[0].name);
  const [source, setSource] = useState(WAVEDROM_TEMPLATES[0].source);
  const [skin, setSkin] = useState<WaveSkinName>(theme === 'dark' ? 'dark' : 'default');
  const [zoom, setZoom] = useState(115);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const presetId = searchParams.get('preset');
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId && p.toolId === 'wavedrom-editor');
    if (found) {
      const p = found.payload as WaveDromSavedPayload;
      if (p.title) setTitle(p.title);
      if (p.source) setSource(p.source);
      if (p.skin) setSkin(p.skin);
    }
  }, [searchParams, presets]);

  const rendered = useMemo(() => {
    const parsed = parseWaveDromSource(source);
    if (parsed.error || !parsed.value) {
      return { svg: '', error: parsed.error || 'Invalid syntax' };
    }
    try {
      const payload = {
        ...parsed.value,
        config: {
          ...((parsed.value.config as Record<string, unknown>) || {}),
          skin,
        },
      };
      const jsonml = wavedrom.renderAny(0, payload, MERGED_SKINS);
      let svg = wavedrom.onml.stringify(jsonml) as string;
      if (skin === 'dark') {
        // Fix upstream WaveDrom bug where dark skin still emits a hardcoded white background rect
        svg = svg.replace(
          'style="stroke:none;fill:white"',
          'style="stroke:none;fill:#0b1120"',
        );
      }
      return { svg, error: null };
    } catch (err) {
      return {
        svg: '',
        error: err instanceof Error ? err.message : 'WaveDrom rendering failed — check your signal definitions',
      };
    }
  }, [source, skin]);

  const handleFormatJson = () => {
    const parsed = parseWaveDromSource(source);
    if (parsed.value) {
      setSource(JSON.stringify(parsed.value, null, 2));
    }
  };

  const handleExportSvg = () => {
    if (!rendered.svg) return;
    const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]+/g, '_')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    if (!rendered.svg) return;
    const svgEl = stageRef.current?.querySelector('svg');
    const width = Number(svgEl?.getAttribute('width') || 800);
    const height = Number(svgEl?.getAttribute('height') || 240);
    const scale = 2; // 2x Retina DPI

    const svgBlob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = (width + 32) * scale;
      canvas.height = (height + 32) * scale;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = skin === 'dark' ? '#0b1120' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 16, 16);
      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${title.replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]+/g, '_')}.png`;
      a.click();
    };
    img.src = url;
  };

  return (
    <div className="space-y-5">
      <SyncPresetBar<WaveDromSavedPayload>
        toolId="wavedrom-editor"
        defaultSaveName={title}
        getCurrentPayload={() => ({ title, source, skin })}
        onApplyPreset={(p) => {
          if (p.title) setTitle(p.title);
          if (p.source) setSource(p.source);
          if (p.skin) setSkin(p.skin);
        }}
      />

      {/* Templates & Controls Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500 mr-1">Embedded Protocol Templates:</span>
          {WAVEDROM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                setTitle(tpl.name);
                setSource(tpl.source);
              }}
              className="px-2.5 py-1 rounded-lg text-xs border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
              title={tpl.description}
            >
              {tpl.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-lab-border/70">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Diagram title"
              className="w-56 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs font-medium"
            />

            <select
              value={skin}
              onChange={(e) => setSkin(e.target.value as WaveSkinName)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
            >
              <option value="dark">Oscilloscope Dark (dark)</option>
              <option value="default">Classic Document Light (default)</option>
              <option value="narrow">Compact Narrow (narrow)</option>
              <option value="lowkey">Minimal Grayscale (lowkey)</option>
            </select>

            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 15))}
                className="p-1.5 hover:text-emerald-500"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 15))}
                className="p-1.5 hover:text-emerald-500"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFormatJson}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card text-xs"
            >
              Format JSON
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              disabled={!rendered.svg}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              Export SVG
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              disabled={!rendered.svg}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-xs font-medium"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Export 2× PNG
            </button>
          </div>
        </div>
      </div>

      {/* Main Split Editor + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left JSON5 / WaveJSON Editor */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card/60 flex items-center justify-between text-xs">
            <span className="font-semibold">WaveJSON Source (supports single quotes &amp; comments)</span>
            <span className="font-mono text-[11px] text-slate-400">Live Render</span>
          </div>

          <textarea
            value={source}
            onChange={(e) => setSource(e.target.value)}
            spellCheck={false}
            rows={18}
            className="flex-1 w-full p-4 bg-slate-900 text-emerald-100 font-mono text-xs leading-relaxed focus:outline-none resize-y"
          />

          <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg flex flex-wrap gap-1.5">
            {SYNTAX_HINTS.map((h) => (
              <span
                key={h.token}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-lab-card border border-slate-200 dark:border-lab-border text-[11px]"
              >
                <code className="text-emerald-600 dark:text-emerald-400 font-bold">{h.token}</code>
                <span className="text-slate-500">{h.desc}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Right Live SVG Waveform Stage */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-lab-border overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel flex items-center justify-between text-xs">
            <span className="font-semibold">Live Vector Timing Preview</span>
            {rendered.error ? (
              <span className="text-rose-500 font-mono">Syntax Error</span>
            ) : (
              <span className="text-emerald-500 font-mono">SVG Ready</span>
            )}
          </div>

          <div
            className={`flex-1 min-h-[420px] p-6 overflow-auto flex items-center justify-start ${
              skin === 'dark' ? 'bg-[#0b1120]' : 'bg-white'
            }`}
          >
            {rendered.error ? (
              <div className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-400 font-mono">
                <div className="font-semibold mb-1">WaveJSON Parse / Render Error:</div>
                <div>{rendered.error}</div>
              </div>
            ) : (
              <div
                ref={stageRef}
                className="wavedrom-stage origin-top-left transition-transform"
                style={{ transform: `scale(${zoom / 100})` }}
                dangerouslySetInnerHTML={{ __html: rendered.svg }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
