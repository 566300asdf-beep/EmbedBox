import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import initSqlJs, { Database, SqlValue } from 'sql.js';
import { config } from './config';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  created_at: string;
  updated_at: string;
}

export interface PresetRow {
  id: string;
  user_id: number;
  tool_id: string;
  name: string;
  description: string;
  payload: string;
  pinned: number;
  created_at: string;
  updated_at: string;
}

export interface PreferencesRow {
  user_id: number;
  favorites_json: string;
  recent_json: string;
  theme: string;
  updated_at: string;
}

export interface VaultItemRow {
  id: string;
  user_id: number;
  title: string;
  category: string;
  language: string;
  content: string;
  tags_json: string;
  pinned: number;
  created_at: string;
  updated_at: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .pbkdf2Sync(password, salt, 120000, 64, 'sha512')
    .toString('hex');
  return `pbkdf2_sha512$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2_sha512') return false;
  const [, salt, originalHex] = parts;
  const derivedHex = crypto
    .pbkdf2Sync(password, salt, 120000, 64, 'sha512')
    .toString('hex');
  const a = Buffer.from(originalHex, 'hex');
  const b = Buffer.from(derivedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

let dbInstance: Database | null = null;

function persistDb(): void {
  if (!dbInstance) return;
  const data = dbInstance.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${config.dbPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, config.dbPath);
}

function queryAll<T>(sql: string, params: SqlValue[] = []): T[] {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

function queryOne<T>(sql: string, params: SqlValue[] = []): T | null {
  const rows = queryAll<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function execute(sql: string, params: SqlValue[] = []): void {
  if (!dbInstance) throw new Error('Database not initialized');
  dbInstance.run(sql, params);
  persistDb();
}

export async function initDatabase(): Promise<void> {
  const wasmDir = path.dirname(require.resolve('sql.js/dist/sql-wasm.wasm'));
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(wasmDir, file),
  } as unknown as Parameters<typeof initSqlJs>[0]);

  if (fs.existsSync(config.dbPath)) {
    const fileBuffer = fs.readFileSync(config.dbPath);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS presets (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      tool_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_presets_user_tool ON presets(user_id, tool_id);

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id INTEGER PRIMARY KEY,
      favorites_json TEXT NOT NULL DEFAULT '[]',
      recent_json TEXT NOT NULL DEFAULT '[]',
      theme TEXT NOT NULL DEFAULT 'dark',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vault_items (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'snippet',
      language TEXT NOT NULL DEFAULT 'c',
      content TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vault_user ON vault_items(user_id);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Ensure default admin account exists on first boot
  const existingAdmin = queryOne<UserRow>(
    'SELECT * FROM users WHERE username = ?',
    [config.adminUsername],
  );
  const now = new Date().toISOString();

  if (!existingAdmin) {
    const pwdHash = hashPassword(config.adminPassword);
    dbInstance.run(
      'INSERT INTO users (username, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [config.adminUsername, pwdHash, 'admin', now, now],
    );
    const createdAdmin = queryOne<UserRow>(
      'SELECT * FROM users WHERE username = ?',
      [config.adminUsername],
    );
    if (createdAdmin) {
      dbInstance.run(
        'INSERT OR IGNORE INTO user_preferences (user_id, favorites_json, recent_json, theme, updated_at) VALUES (?, ?, ?, ?, ?)',
        [
          createdAdmin.id,
          JSON.stringify(['register-editor', 'crc-calculator', 'wavedrom-editor']),
          JSON.stringify([]),
          'dark',
          now,
        ],
      );

      // Seed useful starter items in the private vault
      const sampleItems = [
        {
          id: 'vault-udev-serial',
          title: 'Linux udev Persistent USB Serial Device Rules',
          category: 'udev',
          language: 'bash',
          tags: ['Linux', 'UART', 'udev', 'Serial'],
          pinned: 1,
          content: `# /etc/udev/rules.d/99-usb-serial.rules
# Inspect USB serial attributes: udevadm info -a -n /dev/ttyUSB0 | grep -E "idVendor|idProduct|serial"
SUBSYSTEM=="tty", ATTRS{idVendor}=="1a86", ATTRS{idProduct}=="7523", ATTRS{serial}=="0001", MODE="0666", SYMLINK+="tty_stm32_dbg"

# Reload rules and apply:
sudo udevadm control --reload-rules && sudo udevadm trigger`,
        },
        {
          id: 'vault-openocd-flash',
          title: 'OpenOCD + ST-Link / J-Link Quick Flash Commands',
          category: 'debug',
          language: 'bash',
          tags: ['STM32', 'OpenOCD', 'SWD', 'Flash'],
          pinned: 0,
          content: `# Flash STM32F4 via ST-Link V2 and reset
openocd -f interface/stlink.cfg -f target/stm32f4x.cfg \\
  -c "program build/firmware.elf verify reset exit"

# Flash raw .bin image to a specific Flash base address
openocd -f interface/cmsis-dap.cfg -f target/stm32f1x.cfg \\
  -c "init; halt; flash write_image erase build/app.bin 0x08000000; reset run; exit"`,
        },
      ];

      for (const item of sampleItems) {
        dbInstance.run(
          `INSERT OR IGNORE INTO vault_items
            (id, user_id, title, category, language, content, tags_json, pinned, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.id,
            createdAdmin.id,
            item.title,
            item.category,
            item.language,
            item.content,
            JSON.stringify(item.tags),
            item.pinned,
            now,
            now,
          ],
        );
      }
    }
    persistDb();
  }
}

export const db = {
  getUserByUsername(username: string): UserRow | null {
    return queryOne<UserRow>('SELECT * FROM users WHERE username = ?', [username]);
  },

  getUserById(id: number): UserRow | null {
    return queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
  },

  updateUserPassword(userId: number, newPasswordHash: string): void {
    execute('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
      newPasswordHash,
      new Date().toISOString(),
      userId,
    ]);
  },

  listPresets(userId: number, toolId?: string): PresetRow[] {
    if (toolId) {
      return queryAll<PresetRow>(
        'SELECT * FROM presets WHERE user_id = ? AND tool_id = ? ORDER BY pinned DESC, updated_at DESC',
        [userId, toolId],
      );
    }
    return queryAll<PresetRow>(
      'SELECT * FROM presets WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC',
      [userId],
    );
  },

  getPresetById(userId: number, id: string): PresetRow | null {
    return queryOne<PresetRow>(
      'SELECT * FROM presets WHERE id = ? AND user_id = ?',
      [id, userId],
    );
  },

  upsertPreset(preset: {
    id: string;
    userId: number;
    toolId: string;
    name: string;
    description: string;
    payload: string;
    pinned: number;
  }): PresetRow {
    const now = new Date().toISOString();
    const existing = this.getPresetById(preset.userId, preset.id);
    if (existing) {
      execute(
        `UPDATE presets
         SET tool_id = ?, name = ?, description = ?, payload = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [
          preset.toolId,
          preset.name,
          preset.description,
          preset.payload,
          preset.pinned,
          now,
          preset.id,
          preset.userId,
        ],
      );
    } else {
      execute(
        `INSERT INTO presets
          (id, user_id, tool_id, name, description, payload, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          preset.id,
          preset.userId,
          preset.toolId,
          preset.name,
          preset.description,
          preset.payload,
          preset.pinned,
          now,
          now,
        ],
      );
    }
    return this.getPresetById(preset.userId, preset.id)!;
  },

  deletePreset(userId: number, id: string): boolean {
    const existing = this.getPresetById(userId, id);
    if (!existing) return false;
    execute('DELETE FROM presets WHERE id = ? AND user_id = ?', [id, userId]);
    return true;
  },

  getPreferences(userId: number): PreferencesRow {
    const existing = queryOne<PreferencesRow>(
      'SELECT * FROM user_preferences WHERE user_id = ?',
      [userId],
    );
    if (existing) return existing;
    const now = new Date().toISOString();
    execute(
      'INSERT INTO user_preferences (user_id, favorites_json, recent_json, theme, updated_at) VALUES (?, ?, ?, ?, ?)',
      [userId, '[]', '[]', 'dark', now],
    );
    return {
      user_id: userId,
      favorites_json: '[]',
      recent_json: '[]',
      theme: 'dark',
      updated_at: now,
    };
  },

  savePreferences(
    userId: number,
    favorites: string[],
    recent: string[],
    theme: string,
  ): PreferencesRow {
    const now = new Date().toISOString();
    const existing = queryOne<PreferencesRow>(
      'SELECT * FROM user_preferences WHERE user_id = ?',
      [userId],
    );
    if (existing) {
      execute(
        'UPDATE user_preferences SET favorites_json = ?, recent_json = ?, theme = ?, updated_at = ? WHERE user_id = ?',
        [JSON.stringify(favorites), JSON.stringify(recent), theme, now, userId],
      );
    } else {
      execute(
        'INSERT INTO user_preferences (user_id, favorites_json, recent_json, theme, updated_at) VALUES (?, ?, ?, ?, ?)',
        [userId, JSON.stringify(favorites), JSON.stringify(recent), theme, now],
      );
    }
    return this.getPreferences(userId);
  },

  listVaultItems(userId: number): VaultItemRow[] {
    return queryAll<VaultItemRow>(
      'SELECT * FROM vault_items WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC',
      [userId],
    );
  },

  getVaultItemById(userId: number, id: string): VaultItemRow | null {
    return queryOne<VaultItemRow>(
      'SELECT * FROM vault_items WHERE id = ? AND user_id = ?',
      [id, userId],
    );
  },

  upsertVaultItem(item: {
    id: string;
    userId: number;
    title: string;
    category: string;
    language: string;
    content: string;
    tags: string[];
    pinned: number;
  }): VaultItemRow {
    const now = new Date().toISOString();
    const existing = this.getVaultItemById(item.userId, item.id);
    if (existing) {
      execute(
        `UPDATE vault_items
         SET title = ?, category = ?, language = ?, content = ?, tags_json = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [
          item.title,
          item.category,
          item.language,
          item.content,
          JSON.stringify(item.tags),
          item.pinned,
          now,
          item.id,
          item.userId,
        ],
      );
    } else {
      execute(
        `INSERT INTO vault_items
          (id, user_id, title, category, language, content, tags_json, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.userId,
          item.title,
          item.category,
          item.language,
          item.content,
          JSON.stringify(item.tags),
          item.pinned,
          now,
          now,
        ],
      );
    }
    return this.getVaultItemById(item.userId, item.id)!;
  },

  deleteVaultItem(userId: number, id: string): boolean {
    const existing = this.getVaultItemById(userId, id);
    if (!existing) return false;
    execute('DELETE FROM vault_items WHERE id = ? AND user_id = ?', [id, userId]);
    return true;
  },

  getSetting(key: string): string | null {
    const row = queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
    return row ? row.value : null;
  },

  setSetting(key: string, value: string): void {
    const now = new Date().toISOString();
    const existing = this.getSetting(key);
    if (existing !== null) {
      execute('UPDATE app_settings SET value = ?, updated_at = ? WHERE key = ?', [value, now, key]);
    } else {
      execute('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)', [
        key,
        value,
        now,
      ]);
    }
  },
};
