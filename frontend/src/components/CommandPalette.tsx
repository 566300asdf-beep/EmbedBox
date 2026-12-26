import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Cloud,
  Cpu,
  Download,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
} from 'lucide-react';
import { TOOLS_REGISTRY, findToolById } from '../data/toolsRegistry';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';

interface CommandItem {
  id: string;
  group: 'Tools' | 'Saved Presets' | 'Private Vault' | 'Quick Actions';
  title: string;
  subtitle: string;
  badge?: string;
  locked?: boolean;
  searchText: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const { authenticated, openAuthModal, logout } = useAuth();
  const { presets, vaultItems, theme, toggleTheme, exportCloudBackup } = useWorkspace();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    // 1. Registered tools
    for (const tool of TOOLS_REGISTRY) {
      const isLocked = tool.access === 'private' && !authenticated;
      list.push({
        id: `tool:${tool.id}`,
        group: 'Tools',
        title: tool.name,
        subtitle: tool.description,
        badge: isLocked ? 'Admin' : tool.badge,
        locked: isLocked,
        searchText: `${tool.name} ${tool.shortName} ${tool.englishName} ${tool.keywords.join(' ')} ${tool.description}`.toLowerCase(),
        onSelect: () => {
          onClose();
          navigate(tool.path);
        },
      });
    }

    // 2. Saved presets (Cloud or Local)
    for (const preset of presets) {
      const tool = findToolById(preset.toolId);
      if (!tool) continue;
      list.push({
        id: `preset:${preset.id}`,
        group: 'Saved Presets',
        title: preset.name,
        subtitle: `${tool.shortName}${preset.description ? ` · ${preset.description}` : ''}`,
        badge: preset.scope === 'cloud' ? 'Cloud' : 'Local',
        searchText: `${preset.name} ${preset.description} ${tool.name} ${tool.keywords.join(' ')}`.toLowerCase(),
        onSelect: () => {
          onClose();
          navigate(`${tool.path}?preset=${encodeURIComponent(preset.id)}`);
        },
      });
    }

    // 3. Private vault snippets (only when authenticated)
    if (authenticated) {
      for (const item of vaultItems) {
        list.push({
          id: `vault:${item.id}`,
          group: 'Private Vault',
          title: item.title,
          subtitle: item.tags.length > 0 ? item.tags.map((t) => `#${t}`).join(' ') : item.category,
          badge: item.language.toUpperCase(),
          searchText: `${item.title} ${item.category} ${item.tags.join(' ')} ${item.content}`.toLowerCase(),
          onSelect: () => {
            onClose();
            navigate(`/vault?item=${encodeURIComponent(item.id)}`);
          },
        });
      }
    }

    // 4. Quick actions
    list.push({
      id: 'action:theme',
      group: 'Quick Actions',
      title: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Oscilloscope Dark Theme',
      subtitle: 'Save appearance preference',
      badge: 'Theme',
      searchText: 'theme dark light appearance mode toggle',
      onSelect: () => {
        toggleTheme();
        onClose();
      },
    });

    if (authenticated) {
      list.push({
        id: 'action:backup',
        group: 'Quick Actions',
        title: 'Export Full Cloud JSON Backup',
        subtitle: 'Download all synced presets, preferences, and private vault items',
        badge: 'Backup',
        searchText: 'export backup json cloud download',
        onSelect: () => {
          exportCloudBackup();
          onClose();
        },
      });
      list.push({
        id: 'action:logout',
        group: 'Quick Actions',
        title: 'Sign Out of Admin Session',
        subtitle: 'Return to local public mode and lock private endpoints',
        badge: 'Auth',
        searchText: 'logout signout admin lock',
        onSelect: () => {
          logout();
          onClose();
        },
      });
    } else {
      list.push({
        id: 'action:login',
        group: 'Quick Actions',
        title: 'Sign In as Administrator',
        subtitle: 'Unlock SQLite cloud preset sync and Private Vault',
        badge: 'Auth',
        searchText: 'login signin admin sync vault',
        onSelect: () => {
          onClose();
          openAuthModal();
        },
      });
    }

    return list;
  }, [authenticated, presets, vaultItems, theme, navigate, onClose, toggleTheme, exportCloudBackup, logout, openAuthModal]);

  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return items;
    return items.filter((item) => tokens.every((tok) => item.searchText.includes(tok)));
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  // Group filtered items while preserving flat index
  const grouped: { group: string; entries: { item: CommandItem; flatIndex: number }[] }[] = [];
  filtered.forEach((item, flatIndex) => {
    let bucket = grouped.find((g) => g.group === item.group);
    if (!bucket) {
      bucket = { group: item.group, entries: [] };
      grouped.push(bucket);
    }
    bucket.entries.push({ item, flatIndex });
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/70 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-lab-border bg-white dark:bg-lab-panel shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-lab-border">
          <Search className="w-5 h-5 text-emerald-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, keywords (crc, can, ntc, oled, spi), presets, or commands..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 dark:bg-lab-card text-slate-500 border border-slate-200 dark:border-lab-border">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No tools or presets matching &ldquo;{query}&rdquo;
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="mb-2 last:mb-0">
                <div className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {section.group}
                </div>
                {section.entries.map(({ item, flatIndex }) => {
                  const isActive = flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={item.onSelect}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-lab-card'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-slate-100 dark:bg-lab-card text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.locked ? (
                            <Lock className="w-4 h-4 text-amber-400" />
                          ) : item.group === 'Saved Presets' ? (
                            <Cloud className="w-4 h-4" />
                          ) : item.group === 'Private Vault' ? (
                            <Terminal className="w-4 h-4" />
                          ) : item.id === 'action:theme' ? (
                            theme === 'dark' ? (
                              <Sun className="w-4 h-4" />
                            ) : (
                              <Moon className="w-4 h-4" />
                            )
                          ) : item.id === 'action:backup' ? (
                            <Download className="w-4 h-4" />
                          ) : item.id.startsWith('action:') ? (
                            <ShieldCheck className="w-4 h-4" />
                          ) : (
                            <Cpu className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{item.title}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.badge && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-lab-bg text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-lab-border">
                            {item.badge}
                          </span>
                        )}
                        {isActive && <ArrowRight className="w-4 h-4 text-emerald-500" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2 border-t border-slate-200 dark:border-lab-border bg-slate-50 dark:bg-lab-bg/70 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-lab-card font-mono">↑↓</kbd> Navigate
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-lab-card font-mono">Enter</kbd> Open
            </span>
          </div>
          <span className="font-mono">EmbedBox Command Palette</span>
        </div>
      </div>
    </div>
  );
};
