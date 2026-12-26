import crypto from 'crypto';
import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth';
import { db, PresetRow } from '../db';

export const syncRouter = Router();

// Every single cloud sync endpoint enforces strict server-side authentication
syncRouter.use(requireAuth);

function serializePreset(row: PresetRow) {
  let parsedPayload: unknown = {};
  try {
    parsedPayload = JSON.parse(row.payload);
  } catch {
    parsedPayload = row.payload;
  }
  return {
    id: row.id,
    toolId: row.tool_id,
    name: row.name,
    description: row.description,
    payload: parsedPayload,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

syncRouter.get('/presets', (req: AuthenticatedRequest, res: Response) => {
  const toolId = typeof req.query.toolId === 'string' ? req.query.toolId : undefined;
  const rows = db.listPresets(req.user!.sub, toolId);
  res.json({
    presets: rows.map(serializePreset),
  });
});

syncRouter.post('/presets', (req: AuthenticatedRequest, res: Response) => {
  const toolId = String(req.body?.toolId || '').trim();
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  const payload = req.body?.payload;
  const pinned = req.body?.pinned ? 1 : 0;
  const id = String(req.body?.id || '').trim() || `preset_${crypto.randomBytes(6).toString('hex')}`;

  if (!toolId || !name || payload === undefined) {
    res.status(400).json({ error: 'BAD_REQUEST', message: 'Missing required fields: toolId, name, or payload' });
    return;
  }

  const row = db.upsertPreset({
    id,
    userId: req.user!.sub,
    toolId,
    name,
    description,
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    pinned,
  });

  res.status(201).json({ preset: serializePreset(row) });
});

syncRouter.put('/presets/:id', (req: AuthenticatedRequest, res: Response) => {
  const existing = db.getPresetById(req.user!.sub, req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Preset not found' });
    return;
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const description =
    req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
  const payload =
    req.body?.payload !== undefined
      ? typeof req.body.payload === 'string'
        ? req.body.payload
        : JSON.stringify(req.body.payload)
      : existing.payload;
  const pinned = req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : existing.pinned;

  const row = db.upsertPreset({
    id: existing.id,
    userId: req.user!.sub,
    toolId: existing.tool_id,
    name: name || existing.name,
    description,
    payload,
    pinned,
  });

  res.json({ preset: serializePreset(row) });
});

syncRouter.delete('/presets/:id', (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deletePreset(req.user!.sub, req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Preset not found' });
    return;
  }
  res.json({ ok: true });
});

// One-click merge localStorage presets into cloud SQLite
syncRouter.post('/presets/batch', (req: AuthenticatedRequest, res: Response) => {
  const items = Array.isArray(req.body?.presets) ? req.body.presets : [];
  let importedCount = 0;
  for (const item of items) {
    const toolId = String(item?.toolId || '').trim();
    const name = String(item?.name || '').trim();
    if (!toolId || !name || item?.payload === undefined) continue;
    const id = String(item?.id || '').trim() || `preset_${crypto.randomBytes(6).toString('hex')}`;
    db.upsertPreset({
      id,
      userId: req.user!.sub,
      toolId,
      name,
      description: String(item?.description || ''),
      payload: typeof item.payload === 'string' ? item.payload : JSON.stringify(item.payload),
      pinned: item?.pinned ? 1 : 0,
    });
    importedCount++;
  }
  const all = db.listPresets(req.user!.sub).map(serializePreset);
  res.json({ importedCount, presets: all });
});

syncRouter.get('/preferences', (req: AuthenticatedRequest, res: Response) => {
  const row = db.getPreferences(req.user!.sub);
  res.json({
    favorites: JSON.parse(row.favorites_json || '[]'),
    recent: JSON.parse(row.recent_json || '[]'),
    theme: row.theme || 'dark',
    updatedAt: row.updated_at,
  });
});

syncRouter.put('/preferences', (req: AuthenticatedRequest, res: Response) => {
  const current = db.getPreferences(req.user!.sub);
  const favorites = Array.isArray(req.body?.favorites)
    ? req.body.favorites.map(String)
    : JSON.parse(current.favorites_json || '[]');
  const recent = Array.isArray(req.body?.recent)
    ? req.body.recent.map(String).slice(0, 12)
    : JSON.parse(current.recent_json || '[]');
  const theme =
    req.body?.theme === 'light' || req.body?.theme === 'dark'
      ? req.body.theme
      : current.theme;

  const updated = db.savePreferences(req.user!.sub, favorites, recent, theme);
  res.json({
    favorites: JSON.parse(updated.favorites_json),
    recent: JSON.parse(updated.recent_json),
    theme: updated.theme,
    updatedAt: updated.updated_at,
  });
});

syncRouter.get('/export', (req: AuthenticatedRequest, res: Response) => {
  const presets = db.listPresets(req.user!.sub).map(serializePreset);
  const prefs = db.getPreferences(req.user!.sub);
  const vaultItems = db.listVaultItems(req.user!.sub).map((v) => ({
    id: v.id,
    title: v.title,
    category: v.category,
    language: v.language,
    content: v.content,
    tags: JSON.parse(v.tags_json || '[]'),
    pinned: Boolean(v.pinned),
    createdAt: v.created_at,
    updatedAt: v.updated_at,
  }));

  res.json({
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    preferences: {
      favorites: JSON.parse(prefs.favorites_json || '[]'),
      recent: JSON.parse(prefs.recent_json || '[]'),
      theme: prefs.theme,
    },
    presets,
    vaultItems,
  });
});

syncRouter.post('/import', (req: AuthenticatedRequest, res: Response) => {
  const body = req.body || {};
  let presetsImported = 0;
  let vaultImported = 0;

  if (body.preferences) {
    const favorites = Array.isArray(body.preferences.favorites)
      ? body.preferences.favorites.map(String)
      : [];
    const recent = Array.isArray(body.preferences.recent)
      ? body.preferences.recent.map(String)
      : [];
    const theme = body.preferences.theme === 'light' ? 'light' : 'dark';
    db.savePreferences(req.user!.sub, favorites, recent, theme);
  }

  if (Array.isArray(body.presets)) {
    for (const p of body.presets) {
      if (!p?.toolId || !p?.name || p?.payload === undefined) continue;
      db.upsertPreset({
        id: String(p.id || `preset_${crypto.randomBytes(6).toString('hex')}`),
        userId: req.user!.sub,
        toolId: String(p.toolId),
        name: String(p.name),
        description: String(p.description || ''),
        payload: typeof p.payload === 'string' ? p.payload : JSON.stringify(p.payload),
        pinned: p.pinned ? 1 : 0,
      });
      presetsImported++;
    }
  }

  if (Array.isArray(body.vaultItems)) {
    for (const v of body.vaultItems) {
      if (!v?.title || v?.content === undefined) continue;
      db.upsertVaultItem({
        id: String(v.id || `vault_${crypto.randomBytes(6).toString('hex')}`),
        userId: req.user!.sub,
        title: String(v.title),
        category: String(v.category || 'snippet'),
        language: String(v.language || 'c'),
        content: String(v.content),
        tags: Array.isArray(v.tags) ? v.tags.map(String) : [],
        pinned: v.pinned ? 1 : 0,
      });
      vaultImported++;
    }
  }

  res.json({ ok: true, presetsImported, vaultImported });
});
