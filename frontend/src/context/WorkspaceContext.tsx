import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

export interface SavedPreset<T = unknown> {
  id: string;
  toolId: string;
  name: string;
  description: string;
  payload: T;
  pinned?: boolean;
  scope: 'cloud' | 'local';
  updatedAt: string;
}

export interface VaultItem {
  id: string;
  title: string;
  category: string;
  language: string;
  content: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

const LS_PRESETS_KEY = 'embedbox_local_presets_v1';
const LS_PREFS_KEY = 'embedbox_local_prefs_v1';

interface LocalPrefs {
  favorites: string[];
  recent: string[];
  theme: 'dark' | 'light';
}

function readLocalPresets(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(LS_PRESETS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((p) => ({ ...p, scope: 'local' as const })) : [];
  } catch {
    return [];
  }
}

function writeLocalPresets(list: SavedPreset[]): void {
  localStorage.setItem(LS_PRESETS_KEY, JSON.stringify(list));
}

function readLocalPrefs(): LocalPrefs {
  try {
    const raw = localStorage.getItem(LS_PREFS_KEY);
    if (!raw) {
      return {
        favorites: ['register-editor', 'crc-calculator', 'wavedrom-editor'],
        recent: [],
        theme: 'dark',
      };
    }
    const parsed = JSON.parse(raw);
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      recent: Array.isArray(parsed.recent) ? parsed.recent : [],
      theme: parsed.theme === 'light' ? 'light' : 'dark',
    };
  } catch {
    return { favorites: ['register-editor', 'crc-calculator'], recent: [], theme: 'dark' };
  }
}

interface WorkspaceContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  favorites: string[];
  recent: string[];
  toggleFavorite: (toolId: string) => void;
  recordRecent: (toolId: string) => void;
  presets: SavedPreset[];
  localUnsyncedCount: number;
  syncing: boolean;
  lastSyncedAt: string | null;
  savePreset: (input: {
    id?: string;
    toolId: string;
    name: string;
    description?: string;
    payload: unknown;
    pinned?: boolean;
  }) => Promise<SavedPreset | null>;
  deletePreset: (id: string) => Promise<void>;
  pushLocalPresetsToCloud: () => Promise<number>;
  vaultItems: VaultItem[];
  refreshCloudData: () => Promise<void>;
  saveVaultItem: (input: {
    id?: string;
    title: string;
    category: string;
    language: string;
    content: string;
    tags: string[];
    pinned?: boolean;
  }) => Promise<VaultItem | null>;
  deleteVaultItem: (id: string) => Promise<void>;
  exportCloudBackup: () => Promise<void>;
  importCloudBackup: (jsonText: string) => Promise<{ ok: boolean; message: string }>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authenticated } = useAuth();
  const initialPrefs = readLocalPrefs();

  const [theme, setTheme] = useState<'dark' | 'light'>(initialPrefs.theme);
  const [favorites, setFavorites] = useState<string[]>(initialPrefs.favorites);
  const [recent, setRecent] = useState<string[]>(initialPrefs.recent);
  const [presets, setPresets] = useState<SavedPreset[]>(() => readLocalPresets());
  const [localUnsyncedCount, setLocalUnsyncedCount] = useState<number>(() => readLocalPresets().length);
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const persistPrefs = useCallback(
    (nextFavs: string[], nextRecent: string[], nextTheme: 'dark' | 'light') => {
      localStorage.setItem(
        LS_PREFS_KEY,
        JSON.stringify({ favorites: nextFavs, recent: nextRecent, theme: nextTheme }),
      );
      if (authenticated) {
        fetch('/api/sync/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ favorites: nextFavs, recent: nextRecent, theme: nextTheme }),
        })
          .then(() => setLastSyncedAt(new Date().toISOString()))
          .catch(() => {});
      }
    },
    [authenticated],
  );

  const refreshCloudData = useCallback(async () => {
    if (!authenticated) {
      const localList = readLocalPresets();
      setPresets(localList);
      setLocalUnsyncedCount(localList.length);
      setVaultItems([]); // Strict permission isolation on logout!
      return;
    }

    setSyncing(true);
    try {
      const [presetsRes, prefsRes, vaultRes] = await Promise.all([
        fetch('/api/sync/presets', { credentials: 'include' }),
        fetch('/api/sync/preferences', { credentials: 'include' }),
        fetch('/api/vault', { credentials: 'include' }),
      ]);

      if (presetsRes.ok) {
        const data = await presetsRes.json();
        const cloudList: SavedPreset[] = (data.presets || []).map((p: SavedPreset) => ({
          ...p,
          scope: 'cloud' as const,
        }));
        setPresets(cloudList);
      }

      if (prefsRes.ok) {
        const pdata = await prefsRes.json();
        if (Array.isArray(pdata.favorites)) setFavorites(pdata.favorites);
        if (Array.isArray(pdata.recent)) setRecent(pdata.recent);
        if (pdata.theme === 'light' || pdata.theme === 'dark') setTheme(pdata.theme);
      }

      if (vaultRes.ok) {
        const vdata = await vaultRes.json();
        setVaultItems(vdata.items || []);
      }

      setLocalUnsyncedCount(readLocalPresets().length);
      setLastSyncedAt(new Date().toISOString());
    } finally {
      setSyncing(false);
    }
  }, [authenticated]);

  useEffect(() => {
    refreshCloudData();
  }, [refreshCloudData]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      persistPrefs(favorites, recent, next);
      return next;
    });
  }, [favorites, recent, persistPrefs]);

  const toggleFavorite = useCallback(
    (toolId: string) => {
      setFavorites((prev) => {
        const next = prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [...prev, toolId];
        persistPrefs(next, recent, theme);
        return next;
      });
    },
    [recent, theme, persistPrefs],
  );

  const recordRecent = useCallback(
    (toolId: string) => {
      setRecent((prev) => {
        if (prev[0] === toolId) return prev;
        const next = [toolId, ...prev.filter((id) => id !== toolId)].slice(0, 8);
        persistPrefs(favorites, next, theme);
        return next;
      });
    },
    [favorites, theme, persistPrefs],
  );

  const savePreset = useCallback(
    async (input: {
      id?: string;
      toolId: string;
      name: string;
      description?: string;
      payload: unknown;
      pinned?: boolean;
    }): Promise<SavedPreset | null> => {
      if (authenticated) {
        setSyncing(true);
        try {
          const res = await fetch('/api/sync/presets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(input),
          });
          if (!res.ok) return null;
          const data = await res.json();
          const saved: SavedPreset = { ...data.preset, scope: 'cloud' };
          setPresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
          setLastSyncedAt(new Date().toISOString());
          return saved;
        } finally {
          setSyncing(false);
        }
      }

      // Guest mode -> localStorage only
      const saved: SavedPreset = {
        id: input.id || `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        toolId: input.toolId,
        name: input.name,
        description: input.description || '',
        payload: input.payload,
        pinned: Boolean(input.pinned),
        scope: 'local',
        updatedAt: new Date().toISOString(),
      };
      const existing = readLocalPresets();
      const next = [saved, ...existing.filter((p) => p.id !== saved.id)];
      writeLocalPresets(next);
      setPresets(next);
      setLocalUnsyncedCount(next.length);
      return saved;
    },
    [authenticated],
  );

  const deletePreset = useCallback(
    async (id: string) => {
      if (authenticated) {
        setSyncing(true);
        try {
          await fetch(`/api/sync/presets/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          setPresets((prev) => prev.filter((p) => p.id !== id));
          setLastSyncedAt(new Date().toISOString());
        } finally {
          setSyncing(false);
        }
        return;
      }

      const next = readLocalPresets().filter((p) => p.id !== id);
      writeLocalPresets(next);
      setPresets(next);
      setLocalUnsyncedCount(next.length);
    },
    [authenticated],
  );

  const pushLocalPresetsToCloud = useCallback(async () => {
    if (!authenticated) return 0;
    const localList = readLocalPresets();
    if (localList.length === 0) return 0;
    setSyncing(true);
    try {
      const res = await fetch('/api/sync/presets/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ presets: localList }),
      });
      if (!res.ok) return 0;
      const data = await res.json();
      writeLocalPresets([]);
      setLocalUnsyncedCount(0);
      setPresets((data.presets || []).map((p: SavedPreset) => ({ ...p, scope: 'cloud' as const })));
      setLastSyncedAt(new Date().toISOString());
      return Number(data.importedCount || 0);
    } finally {
      setSyncing(false);
    }
  }, [authenticated]);

  const saveVaultItem = useCallback(
    async (input: {
      id?: string;
      title: string;
      category: string;
      language: string;
      content: string;
      tags: string[];
      pinned?: boolean;
    }): Promise<VaultItem | null> => {
      if (!authenticated) return null;
      const url = input.id ? `/api/vault/${encodeURIComponent(input.id)}` : '/api/vault';
      const method = input.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(input),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const saved = data.item as VaultItem;
      setVaultItems((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
      setLastSyncedAt(new Date().toISOString());
      return saved;
    },
    [authenticated],
  );

  const deleteVaultItem = useCallback(
    async (id: string) => {
      if (!authenticated) return;
      await fetch(`/api/vault/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      setVaultItems((prev) => prev.filter((i) => i.id !== id));
    },
    [authenticated],
  );

  const exportCloudBackup = useCallback(async () => {
    if (!authenticated) return;
    const res = await fetch('/api/sync/export', { credentials: 'include' });
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `embedbox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [authenticated]);

  const importCloudBackup = useCallback(
    async (jsonText: string) => {
      if (!authenticated) return { ok: false, message: 'Please sign in as administrator first.' };
      try {
        const parsed = JSON.parse(jsonText);
        const res = await fetch('/api/sync/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(parsed),
        });
        if (!res.ok) return { ok: false, message: 'Server import failed.' };
        const data = await res.json();
        await refreshCloudData();
        return {
          ok: true,
          message: `Imported ${data.presetsImported || 0} presets and ${data.vaultImported || 0} vault items.`,
        };
      } catch {
        return { ok: false, message: 'Invalid backup JSON format.' };
      }
    },
    [authenticated, refreshCloudData],
  );

  return (
    <WorkspaceContext.Provider
      value={{
        theme,
        toggleTheme,
        favorites,
        recent,
        toggleFavorite,
        recordRecent,
        presets,
        localUnsyncedCount,
        syncing,
        lastSyncedAt,
        savePreset,
        deletePreset,
        pushLocalPresetsToCloud,
        vaultItems,
        refreshCloudData,
        saveVaultItem,
        deleteVaultItem,
        exportCloudBackup,
        importCloudBackup,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
