import React, { useMemo, useState } from 'react';
import { Cloud, CloudOff, FolderOpen, Save, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SavedPreset, useWorkspace } from '../context/WorkspaceContext';

interface SyncPresetBarProps<T> {
  toolId: string;
  getCurrentPayload: () => T;
  onApplyPreset: (payload: T, preset: SavedPreset<T>) => void;
  defaultSaveName?: string;
}

export function SyncPresetBar<T>({
  toolId,
  getCurrentPayload,
  onApplyPreset,
  defaultSaveName = '',
}: SyncPresetBarProps<T>) {
  const { authenticated, openAuthModal } = useAuth();
  const { presets, savePreset, deletePreset, localUnsyncedCount, pushLocalPresetsToCloud } =
    useWorkspace();

  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState(defaultSaveName);
  const [desc, setDesc] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const toolPresets = useMemo(
    () => presets.filter((p) => p.toolId === toolId) as SavedPreset<T>[],
    [presets, toolId],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const saved = await savePreset({
      toolId,
      name: trimmed,
      description: desc.trim(),
      payload: getCurrentPayload(),
    });
    if (saved) {
      setSaveOpen(false);
      setName('');
      setDesc('');
      showToast(authenticated ? `Saved "${saved.name}" to cloud` : `Saved "${saved.name}" locally`);
    }
  };

  const handlePushLocal = async () => {
    const count = await pushLocalPresetsToCloud();
    if (count > 0) {
      showToast(`Merged ${count} local preset(s) to cloud`);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel/90 px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          {authenticated ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-medium">
              <Cloud className="w-3.5 h-3.5" />
              Cloud Preset Sync Active
            </span>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 hover:bg-amber-500/20 transition-colors font-medium"
            >
              <CloudOff className="w-3.5 h-3.5" />
              Local Storage Mode (Sign in as Admin to Sync)
            </button>
          )}
          {authenticated && localUnsyncedCount > 0 && (
            <button
              type="button"
              onClick={handlePushLocal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/25 transition-colors font-medium"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Merge {localUnsyncedCount} Local Preset(s)
            </button>
          )}
          {toast && (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">{toast}</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setName(defaultSaveName);
            setSaveOpen((o) => !o);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          Save as Preset
        </button>
      </div>

      {saveOpen && (
        <form
          onSubmit={handleSave}
          className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-lab-border"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Preset name (e.g. Project A Modbus / STM32 TIM1)"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-lab-border bg-slate-50 dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            autoFocus
            required
          />
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Notes (optional)"
            className="w-52 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-lab-border bg-slate-50 dark:bg-lab-bg focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setSaveOpen(false)}
            className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
          >
            Cancel
          </button>
        </form>
      )}

      {toolPresets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mr-1">
            <FolderOpen className="w-3.5 h-3.5" />
            Saved ({toolPresets.length}):
          </span>
          {toolPresets.map((preset) => (
            <div
              key={preset.id}
              className="group inline-flex items-center rounded-lg border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card overflow-hidden text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  onApplyPreset(preset.payload, preset);
                  showToast(`Loaded "${preset.name}"`);
                }}
                className="px-2.5 py-1 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors flex items-center gap-1.5"
                title={preset.description || preset.name}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    preset.scope === 'cloud' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span>{preset.name}</span>
              </button>
              <button
                type="button"
                onClick={() => deletePreset(preset.id)}
                className="px-1.5 py-1 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors border-l border-slate-200 dark:border-lab-border"
                title="Delete preset"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
