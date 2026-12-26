import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Cloud,
  Download,
  Lock,
  Pin,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { VaultItem, useWorkspace } from '../context/WorkspaceContext';
import { findToolById } from '../data/toolsRegistry';
import { CodeBlock } from '../components/CodeBlock';

export const PrivateVault: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { authenticated, user, openAuthModal } = useAuth();
  const {
    presets,
    vaultItems,
    localUnsyncedCount,
    pushLocalPresetsToCloud,
    saveVaultItem,
    deleteVaultItem,
    deletePreset,
    exportCloudBackup,
    importCloudBackup,
  } = useWorkspace();

  const [subTab, setSubTab] = useState<'vault' | 'presets'>('vault');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('debug');
  const [language, setLanguage] = useState('bash');
  const [tagsText, setTagsText] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(false);
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<string | null>(null);

  useEffect(() => {
    const itemId = searchParams.get('item');
    if (itemId) {
      setSubTab('vault');
      const found = vaultItems.find((v) => v.id === itemId);
      if (found) loadIntoEditor(found);
    }
  }, [searchParams, vaultItems]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3000);
  };

  const loadIntoEditor = (item: VaultItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setLanguage(item.language);
    setTagsText(item.tags.join(', '));
    setContent(item.content);
    setPinned(item.pinned);
  };

  const resetEditor = () => {
    setEditingId(undefined);
    setTitle('');
    setCategory('snippet');
    setLanguage('c');
    setTagsText('');
    setContent('');
    setPinned(false);
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tags = tagsText
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const saved = await saveVaultItem({
      id: editingId,
      title: title.trim(),
      category,
      language,
      content,
      tags,
      pinned,
    });
    if (saved) {
      showNotice(editingId ? `Updated "${saved.title}"` : `Saved "${saved.title}" to Private Vault`);
      resetEditor();
    }
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await importCloudBackup(String(reader.result || ''));
      showNotice(res.message);
    };
    reader.readAsText(file);
  };

  const handleProbeIsolation = async () => {
    try {
      const res = await fetch('/api/vault', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      setProbeResult(`HTTP ${res.status} — ${data.message || data.error || 'Blocked'}`);
    } catch {
      setProbeResult('Request failed');
    }
  };

  // Strict Gate for Unauthenticated Visitors
  if (!authenticated) {
    return (
      <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-amber-500/30 bg-white dark:bg-lab-panel p-8 text-center space-y-5 shadow-xl">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
          <Lock className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-lg font-bold">Private Admin Area Locked</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            This module stores your cloud-synced presets, private debugging snippets, and JSON backup/restore tools.
            All backend routes <code className="font-mono text-amber-500">/api/vault/*</code> and{' '}
            <code className="font-mono text-amber-500">/api/sync/*</code> enforce server-side admin role checks and reject unauthenticated requests with{' '}
            <code className="font-mono text-amber-500">401 Unauthorized</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={openAuthModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            Admin Sign In
          </button>
          <button
            type="button"
            onClick={handleProbeIsolation}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card text-xs font-mono"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
            Test Backend 401 Protection
          </button>
        </div>

        {probeResult && (
          <div className="rounded-xl bg-slate-900 text-amber-300 font-mono text-xs px-4 py-2.5">
            GET /api/vault → {probeResult}
          </div>
        )}
      </div>
    );
  }

  const filteredVault = vaultItems.filter((item) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      {/* Top Cloud Sync & Backup Controls */}
      <div className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-lab-panel p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <span>{user?.username}&rsquo;s Private Cloud Workspace</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-500 font-mono">
                SQLite Persisted
              </span>
            </div>
            <div className="text-xs text-slate-500">
              {presets.length} cloud preset{presets.length === 1 ? '' : 's'} · {vaultItems.length} private snippet{vaultItems.length === 1 ? '' : 's'}
              {notice && <span className="ml-3 text-emerald-500 font-medium">✓ {notice}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {localUnsyncedCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                const count = await pushLocalPresetsToCloud();
                showNotice(`Merged ${count} local preset(s) to cloud`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Merge {localUnsyncedCount} Local Preset(s)
            </button>
          )}
          <button
            type="button"
            onClick={exportCloudBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON Backup
          </button>
          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-lab-border hover:bg-slate-100 dark:hover:bg-lab-card text-xs font-medium">
            <Upload className="w-3.5 h-3.5" />
            Restore Backup
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files?.[0])}
            />
          </label>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('vault')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
            subTab === 'vault'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
              : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border text-slate-500'
          }`}
        >
          Private Snippets &amp; Debug Commands ({vaultItems.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('presets')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
            subTab === 'presets'
              ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-400'
              : 'bg-white dark:bg-lab-panel border-slate-200 dark:border-lab-border text-slate-500'
          }`}
        >
          All Cloud Tool Presets ({presets.length})
        </button>
      </div>

      {/* SUBTAB 1: PRIVATE VAULT SNIPPETS */}
      {subTab === 'vault' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Create / Edit form */}
          <form
            onSubmit={handleSaveVault}
            className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold">
                {editingId ? 'Edit Private Snippet' : 'New Private Snippet / Debug Note'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetEditor}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. J-Link RTT commands / Board pinout / AT commands)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
              required
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
              >
                <option value="debug">Flash &amp; Debug</option>
                <option value="udev">Linux / udev</option>
                <option value="snippet">C / Driver Snippet</option>
                <option value="protocol">Protocol / AT Commands</option>
                <option value="hardware">Pinout / Hardware Notes</option>
              </select>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs"
              >
                <option value="bash">bash / shell</option>
                <option value="c">C / C++</option>
                <option value="cmake">CMake / Makefile</option>
                <option value="json">JSON / YAML</option>
                <option value="text">Plain Text</option>
              </select>
            </div>

            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma-separated, e.g. STM32, SWD, DMA)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg text-xs"
            />

            <textarea
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste your frequent commands, cross-compile scripts, register configs, or private notes..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg font-mono text-xs leading-relaxed"
              required
            />

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>Pin to top</span>
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
              >
                <Plus className="w-4 h-4" />
                {editingId ? 'Save Changes' : 'Save to Private Vault'}
              </button>
            </div>
          </form>

          {/* List */}
          <div className="xl:col-span-7 space-y-3">
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter snippets by title, tag, or content..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel text-xs"
            />

            {filteredVault.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.pinned && <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    <h4 className="text-sm font-semibold truncate">{item.title}</h4>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-lab-card text-[10px] font-mono text-slate-500">
                      {item.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => loadIntoEditor(item)}
                      className="text-cyan-600 dark:text-cyan-400 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteVaultItem(item.id)}
                      className="text-slate-400 hover:text-rose-500"
                      title="Delete snippet"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.tags.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px]"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                <CodeBlock code={item.content} language={item.language} maxHeightClass="max-h-60" />
              </div>
            ))}

            {filteredVault.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-lab-border p-10 text-center text-xs text-slate-400">
                No matching private snippets found.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: ALL CLOUD PRESETS */}
      {subTab === 'presets' && (
        <div className="rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-card/50 text-slate-500">
                <th className="py-3 px-4">Preset Name</th>
                <th className="py-3 px-4">Tool</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4">Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-lab-border/60">
              {presets.map((p) => {
                const tool = findToolById(p.toolId);
                return (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-lab-card/40">
                    <td className="py-3 px-4 font-semibold">{p.name}</td>
                    <td className="py-3 px-4 font-mono text-emerald-600 dark:text-emerald-400">
                      {tool?.shortName || p.toolId}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{p.description || '-'}</td>
                    <td className="py-3 px-4 font-mono text-slate-400">
                      {new Date(p.updatedAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-3">
                        {tool && (
                          <Link
                            to={`${tool.path}?preset=${encodeURIComponent(p.id)}`}
                            className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            Open
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => deletePreset(p.id)}
                          className="text-slate-400 hover:text-rose-500"
                          title="Delete preset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {presets.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No cloud presets saved yet. Click &ldquo;Save as Preset&rdquo; at the top of any tool.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
