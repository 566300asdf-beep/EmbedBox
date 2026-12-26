import crypto from 'crypto';
import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth';
import { db, VaultItemRow } from '../db';

export const vaultRouter = Router();

// Strictly private area — unauthenticated users receive 401
vaultRouter.use(requireAuth);

function serializeVaultItem(row: VaultItemRow) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    language: row.language,
    content: row.content,
    tags: JSON.parse(row.tags_json || '[]') as string[],
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

vaultRouter.get('/', (req: AuthenticatedRequest, res: Response) => {
  const rows = db.listVaultItems(req.user!.sub);
  res.json({ items: rows.map(serializeVaultItem) });
});

vaultRouter.post('/', (req: AuthenticatedRequest, res: Response) => {
  const title = String(req.body?.title || '').trim();
  const content = String(req.body?.content || '');
  const category = String(req.body?.category || 'snippet').trim();
  const language = String(req.body?.language || 'c').trim();
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : [];
  const pinned = req.body?.pinned ? 1 : 0;

  if (!title) {
    res.status(400).json({ error: 'BAD_REQUEST', message: 'Title is required' });
    return;
  }

  const row = db.upsertVaultItem({
    id: `vault_${crypto.randomBytes(6).toString('hex')}`,
    userId: req.user!.sub,
    title,
    category,
    language,
    content,
    tags,
    pinned,
  });

  res.status(201).json({ item: serializeVaultItem(row) });
});

vaultRouter.put('/:id', (req: AuthenticatedRequest, res: Response) => {
  const existing = db.getVaultItemById(req.user!.sub, req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Vault item not found' });
    return;
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  const content = req.body?.content !== undefined ? String(req.body.content) : existing.content;
  const category =
    req.body?.category !== undefined ? String(req.body.category).trim() : existing.category;
  const language =
    req.body?.language !== undefined ? String(req.body.language).trim() : existing.language;
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : (JSON.parse(existing.tags_json || '[]') as string[]);
  const pinned = req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : existing.pinned;

  const row = db.upsertVaultItem({
    id: existing.id,
    userId: req.user!.sub,
    title: title || existing.title,
    category,
    language,
    content,
    tags,
    pinned,
  });

  res.json({ item: serializeVaultItem(row) });
});

vaultRouter.delete('/:id', (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deleteVaultItem(req.user!.sub, req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Vault item not found' });
    return;
  }
  res.json({ ok: true });
});
