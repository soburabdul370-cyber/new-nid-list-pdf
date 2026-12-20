import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuthUser,
  BackupEntry,
  GeoTree,
  GeoVariant,
  LogEntry,
  PdfMetadata,
  ProcessingReport,
  SearchHistoryItem,
  SystemSettings,
  UserRole,
} from '../src/types.ts';

export const ROOT_DIR = process.cwd();
export const STORAGE_DIR = path.resolve(ROOT_DIR, 'storage');

export const PATHS = {
  pdfs: path.join(STORAGE_DIR, 'pdfs'),
  chunks: path.join(STORAGE_DIR, 'chunks'),
  metadata: path.join(STORAGE_DIR, 'metadata'),
  index: path.join(STORAGE_DIR, 'index'),
  config: path.join(STORAGE_DIR, 'config'),
  logs: path.join(STORAGE_DIR, 'logs'),
  backups: path.join(STORAGE_DIR, 'backups'),
  sessions: path.join(STORAGE_DIR, 'sessions'),
  usersFile: path.join(STORAGE_DIR, 'config', 'users.json'),
  settingsFile: path.join(STORAGE_DIR, 'config', 'settings.json'),
  geoFile: path.join(STORAGE_DIR, 'metadata', 'geo.json'),
  variantsFile: path.join(STORAGE_DIR, 'metadata', 'geo_variants.json'),
  historyFile: path.join(STORAGE_DIR, 'logs', 'search_history.json'),
  processingLog: path.join(STORAGE_DIR, 'logs', 'processing.log'),
  errorLog: path.join(STORAGE_DIR, 'logs', 'errors.log'),
  installLock: path.join(STORAGE_DIR, 'config', 'installed.lock'),
};

export interface StoredUserRecord extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  siteName: 'MOMIN PDF SEARCH',
  siteSubtitle: 'AI Powered PDF Information System',
  maxUploadSizeMb: 1024,
  chunkSizeMb: 2,
  allowPublicSearch: true,
  allowRestrictedPublicMetadata: false,
  requireLoginForDownloads: true,
  defaultLanguage: 'bn',
  aiVerificationEnabled: true,
  retentionDays: 90,
  rateLimitPerMinute: 60,
  updatedAt: new Date().toISOString(),
};

export function ensureStorageDirectories(): void {
  const dirs = [
    STORAGE_DIR,
    PATHS.pdfs,
    PATHS.chunks,
    PATHS.metadata,
    PATHS.index,
    PATHS.config,
    PATHS.logs,
    PATHS.backups,
    PATHS.sessions,
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  if (!fs.existsSync(PATHS.settingsFile)) {
    atomicWriteJson(PATHS.settingsFile, DEFAULT_SETTINGS);
  }
  if (!fs.existsSync(PATHS.usersFile)) {
    atomicWriteJson(PATHS.usersFile, []);
  }
  if (!fs.existsSync(PATHS.geoFile)) {
    atomicWriteJson(PATHS.geoFile, {
      districts: [],
      totals: { districts: 0, upazilas: 0, unions: 0, villages: 0 },
    });
  }
  if (!fs.existsSync(PATHS.variantsFile)) {
    atomicWriteJson(PATHS.variantsFile, []);
  }
  if (!fs.existsSync(PATHS.historyFile)) {
    atomicWriteJson(PATHS.historyFile, []);
  }
}

export function safeResolveInside(baseDir: string, userSegment: string): string {
  const cleaned = path.basename(userSegment);
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

export function sanitizeId(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export function directorySizeBytes(dirPath: string): number {
  let total = 0;
  if (!fs.existsSync(dirPath)) return 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += directorySizeBytes(full);
    } else if (entry.isFile()) {
      try {
        total += fs.statSync(full).size;
      } catch {
        // ignore transient file removals
      }
    }
  }
  return total;
}

export function appendLog(entry: Omit<LogEntry, 'timestamp'>): void {
  const line: LogEntry = { timestamp: new Date().toISOString(), ...entry };
  const target = entry.level === 'error' ? PATHS.errorLog : PATHS.processingLog;
  try {
    fs.appendFileSync(target, JSON.stringify(line) + '\n', 'utf8');
  } catch {
    // avoid crashing on log write error
  }
}

export function readLogs(limit = 100): LogEntry[] {
  const items: LogEntry[] = [];
  for (const file of [PATHS.processingLog, PATHS.errorLog]) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean);
    for (const line of lines.slice(-limit)) {
      try {
        items.push(JSON.parse(line) as LogEntry);
      } catch {
        // skip malformed line
      }
    }
  }
  items.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  return items.slice(0, limit);
}

// --- Password & Session Security ---

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET || 'momin-pdf-local-salt';
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

export function toPublicUser(user: StoredUserRecord): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    canViewRestricted: user.canViewRestricted,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function loadUsers(): StoredUserRecord[] {
  return readJson<StoredUserRecord[]>(PATHS.usersFile, []);
}

export function saveUsers(users: StoredUserRecord[]): void {
  atomicWriteJson(PATHS.usersFile, users);
}

export function hasConfiguredAdmin(): boolean {
  const envPw = (process.env.ADMIN_PASSWORD || '').trim();
  if (envPw.length > 0) return true;
  const users = loadUsers();
  return users.some((u) => u.role === 'super_admin' || u.role === 'admin');
}

export function createAdminUser(params: {
  email: string;
  name: string;
  password: string;
  role: UserRole;
  mustChangePassword?: boolean;
  canViewRestricted?: boolean;
}): StoredUserRecord {
  const { hash, salt } = hashPassword(params.password);
  return {
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    email: params.email.trim().toLowerCase(),
    name: params.name.trim(),
    role: params.role,
    passwordHash: hash,
    passwordSalt: salt,
    mustChangePassword: params.mustChangePassword ?? false,
    canViewRestricted: params.canViewRestricted ?? (params.role === 'super_admin' || params.role === 'admin'),
    createdAt: new Date().toISOString(),
  };
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const session: StoredSession = {
    tokenHash,
    userId,
    createdAt: new Date().toISOString(),
    expiresAt,
  };
  atomicWriteJson(safeResolveInside(PATHS.sessions, `${tokenHash}.json`), session);
  return { token, expiresAt };
}

export function getUserFromToken(token: string | undefined): AuthUser | null {
  if (!token || token.length < 16) return null;
  const tokenHash = hashToken(token);
  const sessionPath = safeResolveInside(PATHS.sessions, `${tokenHash}.json`);
  const session = readJson<StoredSession | null>(sessionPath, null);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    try {
      fs.unlinkSync(sessionPath);
    } catch {
      // ignore
    }
    return null;
  }
  const users = loadUsers();
  const found = users.find((u) => u.id === session.userId);
  return found ? toPublicUser(found) : null;
}

export function destroySession(token: string | undefined): void {
  if (!token) return;
  const tokenHash = hashToken(token);
  const sessionPath = safeResolveInside(PATHS.sessions, `${tokenHash}.json`);
  try {
    if (fs.existsSync(sessionPath)) fs.unlinkSync(sessionPath);
  } catch {
    // ignore
  }
}

// --- Settings ---

export function getSettings(): SystemSettings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<SystemSettings>>(PATHS.settingsFile, {}) };
}

export function saveSettings(patch: Partial<SystemSettings>): SystemSettings {
  const current = getSettings();
  const next: SystemSettings = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(PATHS.settingsFile, next);
  return next;
}

// --- PDF Metadata & Reports ---

export function listPdfMetadata(): PdfMetadata[] {
  if (!fs.existsSync(PATHS.metadata)) return [];
  const items: PdfMetadata[] = [];
  for (const file of fs.readdirSync(PATHS.metadata)) {
    if (!file.startsWith('pdf_') || !file.endsWith('.json') || file.endsWith('_report.json')) continue;
    const meta = readJson<PdfMetadata | null>(path.join(PATHS.metadata, file), null);
    if (meta) items.push(meta);
  }
  items.sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1));
  return items;
}

export function getPdfMetadata(pdfId: string): PdfMetadata | null {
  const cleanId = sanitizeId(pdfId);
  return readJson<PdfMetadata | null>(safeResolveInside(PATHS.metadata, `${cleanId}.json`), null);
}

export function savePdfMetadata(meta: PdfMetadata): void {
  const cleanId = sanitizeId(meta.id);
  atomicWriteJson(safeResolveInside(PATHS.metadata, `${cleanId}.json`), meta);
}

export function saveProcessingReport(report: ProcessingReport): void {
  const cleanId = sanitizeId(report.pdfId);
  atomicWriteJson(safeResolveInside(PATHS.metadata, `${cleanId}_report.json`), report);
}

export function getProcessingReport(pdfId: string): ProcessingReport | null {
  const cleanId = sanitizeId(pdfId);
  return readJson<ProcessingReport | null>(safeResolveInside(PATHS.metadata, `${cleanId}_report.json`), null);
}

// --- Geo & Variants ---

export function getGeoTree(): GeoTree {
  return readJson<GeoTree>(PATHS.geoFile, {
    districts: [],
    totals: { districts: 0, upazilas: 0, unions: 0, villages: 0 },
  });
}

export function saveGeoTree(tree: GeoTree): void {
  atomicWriteJson(PATHS.geoFile, tree);
}

export function getGeoVariants(): GeoVariant[] {
  return readJson<GeoVariant[]>(PATHS.variantsFile, []);
}

export function saveGeoVariants(variants: GeoVariant[]): void {
  atomicWriteJson(PATHS.variantsFile, variants);
}

// --- Search History ---

export function getSearchHistory(limit = 50): SearchHistoryItem[] {
  const items = readJson<SearchHistoryItem[]>(PATHS.historyFile, []);
  return items.slice(0, limit);
}

export function addSearchHistory(entry: Omit<SearchHistoryItem, 'id' | 'timestamp'>): void {
  const trimmed = entry.query.trim();
  if (!trimmed && !entry.district && !entry.upazila) return;
  const items = readJson<SearchHistoryItem[]>(PATHS.historyFile, []);
  const nextItem: SearchHistoryItem = {
    id: `srch_${crypto.randomBytes(5).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
    query: trimmed || [entry.district, entry.upazila, entry.union, entry.village].filter(Boolean).join(', '),
  };
  const deduped = [nextItem, ...items.filter((x) => !(x.query === nextItem.query && x.mode === nextItem.mode))].slice(0, 120);
  atomicWriteJson(PATHS.historyFile, deduped);
}

export function clearSearchHistory(): void {
  atomicWriteJson(PATHS.historyFile, []);
}

// --- Backups (JSON Metadata + Indexes + Settings) ---

export function createBackup(): BackupEntry {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `backup-${stamp}.json`;
  const metas = listPdfMetadata();
  const payload = {
    createdAt: new Date().toISOString(),
    version: '1.0',
    settings: getSettings(),
    geo: getGeoTree(),
    variants: getGeoVariants(),
    history: getSearchHistory(100),
    pdfMetadata: metas,
  };
  const fullPath = safeResolveInside(PATHS.backups, name);
  atomicWriteJson(fullPath, payload);
  const sizeBytes = fs.statSync(fullPath).size;
  const recordCount = metas.reduce((sum, m) => sum + m.recordCount, 0);
  appendLog({
    level: 'info',
    category: 'backup',
    message: `Created metadata backup ${name} (${formatBytes(sizeBytes)})`,
  });
  return {
    name,
    createdAt: payload.createdAt,
    sizeBytes,
    sizeFormatted: formatBytes(sizeBytes),
    pdfMetadataCount: metas.length,
    recordCount,
  };
}

export function listBackups(): BackupEntry[] {
  if (!fs.existsSync(PATHS.backups)) return [];
  const entries: BackupEntry[] = [];
  for (const file of fs.readdirSync(PATHS.backups)) {
    if (!file.endsWith('.json')) continue;
    const full = safeResolveInside(PATHS.backups, file);
    try {
      const stat = fs.statSync(full);
      const data = readJson<{ createdAt?: string; pdfMetadata?: PdfMetadata[] }>(full, {});
      const metas = Array.isArray(data.pdfMetadata) ? data.pdfMetadata : [];
      entries.push({
        name: file,
        createdAt: data.createdAt || stat.mtime.toISOString(),
        sizeBytes: stat.size,
        sizeFormatted: formatBytes(stat.size),
        pdfMetadataCount: metas.length,
        recordCount: metas.reduce((s, m) => s + (m.recordCount || 0), 0),
      });
    } catch {
      // ignore
    }
  }
  entries.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return entries;
}

export function restoreBackup(name: string): { restoredMetadata: number } {
  const full = safeResolveInside(PATHS.backups, name);
  if (!fs.existsSync(full)) throw new Error('Backup file not found');
  const data = readJson<{
    settings?: Partial<SystemSettings>;
    geo?: GeoTree;
    variants?: GeoVariant[];
    pdfMetadata?: PdfMetadata[];
  }>(full, {});
  if (data.settings) saveSettings(data.settings);
  if (data.geo) saveGeoTree(data.geo);
  if (data.variants) saveGeoVariants(data.variants);
  let restoredMetadata = 0;
  if (Array.isArray(data.pdfMetadata)) {
    for (const meta of data.pdfMetadata) {
      if (meta && meta.id) {
        savePdfMetadata(meta);
        restoredMetadata++;
      }
    }
  }
  appendLog({
    level: 'info',
    category: 'backup',
    message: `Restored backup ${name} (${restoredMetadata} PDF metadata entries)`,
  });
  return { restoredMetadata };
}

export function deleteBackup(name: string): void {
  const full = safeResolveInside(PATHS.backups, name);
  if (fs.existsSync(full)) fs.unlinkSync(full);
}
