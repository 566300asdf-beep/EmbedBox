import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Load optional .env file from project root or cwd without extra dependencies
function loadEnvFile(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

loadEnvFile();

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '../../data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function resolveJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16 && !envSecret.startsWith('replace_with_')) {
    return envSecret;
  }
  const secretFile = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretFile)) {
    const stored = fs.readFileSync(secretFile, 'utf-8').trim();
    if (stored.length >= 32) return stored;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const cookieSecureEnv = process.env.COOKIE_SECURE?.toLowerCase();
const cookieSecure =
  cookieSecureEnv === 'true'
    ? true
    : cookieSecureEnv === 'false'
      ? false
      : nodeEnv === 'production';

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv,
  appDomain: process.env.APP_DOMAIN || 'localhost',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'embedbox2026',
  isDefaultPasswordEnv:
    !process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PASSWORD === 'ChangeMe_StrongPassword_2026!' ||
    process.env.ADMIN_PASSWORD === 'embedbox2026',
  jwtSecret: resolveJwtSecret(),
  dataDir,
  dbPath: path.join(dataDir, 'it-tools.sqlite'),
  cookieSecure,
  cookieName: 'embedbox_session',
  tokenTtlSeconds: 7 * 24 * 60 * 60, // 7 days
};
