import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { analyzeSearchMatches, isAiConfigured } from './server/gemini.ts';
import {
  deletePdfIndexShard,
  ensureSampleArchiveIfEmpty,
  getGeoTotals,
  getSuggestions,
  processPdfById,
  rebuildGlobalGeoAndVariants,
  searchIndex,
} from './server/pdfEngine.ts';
import {
  addSearchHistory,
  appendLog,
  clearSearchHistory,
  createAdminUser,
  createBackup,
  createSession,
  deleteBackup,
  destroySession,
  directorySizeBytes,
  ensureStorageDirectories,
  formatBytes,
  getGeoTree,
  getGeoVariants,
  getPdfMetadata,
  getProcessingReport,
  getSearchHistory,
  getSettings,
  getUserFromToken,
  hasConfiguredAdmin,
  hashPassword,
  listBackups,
  listPdfMetadata,
  loadUsers,
  PATHS,
  readLogs,
  restoreBackup,
  ROOT_DIR,
  safeResolveInside,
  sanitizeId,
  saveGeoTree,
  saveGeoVariants,
  savePdfMetadata,
  saveSettings,
  saveUsers,
  STORAGE_DIR,
  toPublicUser,
  verifyPassword,
} from './server/storage.ts';
import type { AuthUser, PdfMetadata, UserRole } from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const STARTED_AT = Date.now();

// Ensure database-free directory structure & sample non-PII archive PDF on boot
ensureStorageDirectories();
ensureSampleArchiveIfEmpty().catch((err) => {
  appendLog({ level: 'error', category: 'system', message: `Sample archive boot failed: ${String(err)}` });
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// --- Auth & Rate Limiting Helpers ---

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count++;
  return true;
}

function getBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return undefined;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (token) {
    req.user = getUserFromToken(token) || undefined;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  const user = getUserFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to the Admin Panel.' });
    return;
  }
  req.user = user;
  next();
}

function requireAdminRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || (req.user.role !== 'super_admin' && req.user.role !== 'admin')) {
      res.status(403).json({ error: 'Admin permission required.' });
      return;
    }
    next();
  });
}

function relativeTimeBn(iso: string): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'এইমাত্র';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} মিনিট আগে`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ঘণ্টা আগে`;
  return `${Math.floor(hrs / 24)} দিন আগে`;
}

// --- Multer for Chunk Uploads ---
const uploadChunkMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

// ==================== HEALTH & STATUS ====================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, databaseFree: true, uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000) });
});

app.get('/api/system/status', optionalAuth, (req: AuthedRequest, res) => {
  const metas = listPdfMetadata();
  const includeRestricted = Boolean(req.user?.canViewRestricted);
  const visibleMetas = includeRestricted ? metas : metas.filter((m) => m.visibility === 'public');
  const completedCount = metas.filter((m) => m.status === 'completed').length;
  const processingCount = metas.filter((m) => m.status === 'processing').length;
  const totalRecords = visibleMetas.reduce((s, m) => s + (m.recordCount || 0), 0);
  const storageUsedBytes = directorySizeBytes(STORAGE_DIR);
  const storageQuotaBytes = 5 * 1024 * 1024 * 1024; // 5 GB HostNeko target
  const geoTotals = getGeoTotals();
  const processedPercent = metas.length === 0 ? 100 : Math.round((completedCount / metas.length) * 100);

  let readinessPercent = 100;
  if (metas.length > 0 && completedCount === 0) readinessPercent = 65;
  else if (metas.some((m) => m.status === 'failed')) readinessPercent = 85;
  else if (processingCount > 0) readinessPercent = 92;

  res.json({
    readinessPercent,
    engineStatus: processingCount > 0 ? 'busy' : 'active',
    geoStatus: geoTotals.districts > 0 ? 'ready' : 'empty',
    searchStatus: 'active',
    totalPdfs: visibleMetas.length,
    publicPdfs: metas.filter((m) => m.visibility === 'public').length,
    restrictedPdfs: includeRestricted ? metas.filter((m) => m.visibility === 'restricted').length : 0,
    totalRecords,
    processedPercent,
    storageUsedBytes,
    storageUsedFormatted: formatBytes(storageUsedBytes),
    storageQuotaBytes,
    aiConfigured: isAiConfigured(),
    phpPackageReady: fs.existsSync(path.join(ROOT_DIR, 'cpanel_package', 'public_html', 'install.php')),
    uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
    geoTotals,
  });
});

// ==================== AUTH ROUTES ====================

app.get('/api/auth/status', (_req, res) => {
  const configured = hasConfiguredAdmin();
  const envManaged = Boolean((process.env.ADMIN_PASSWORD || '').trim());
  const settings = getSettings();
  res.json({
    needsSetup: !configured,
    envManaged,
    siteName: settings.siteName,
    defaultEmailHint: 'admin@gmail.com',
  });
});

// One-time first-run admin setup (atomically locks once claimed)
app.post('/api/auth/setup', (req, res) => {
  if (hasConfiguredAdmin()) {
    res.status(409).json({ error: 'Admin account is already configured. Please sign in.' });
    return;
  }
  const email = String(req.body?.email || 'admin@gmail.com').trim().toLowerCase();
  const name = String(req.body?.name || 'Administrator').trim();
  const password = String(req.body?.password || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const users = loadUsers();
  const admin = createAdminUser({
    email,
    name: name || 'Administrator',
    password,
    role: 'super_admin',
    mustChangePassword: false,
    canViewRestricted: true,
  });
  users.push(admin);
  saveUsers(users);
  fs.writeFileSync(PATHS.installLock, new Date().toISOString(), 'utf8');

  const session = createSession(admin.id);
  appendLog({ level: 'info', category: 'auth', message: `Initial admin account claimed for ${admin.email}` });
  res.status(201).json({ token: session.token, expiresAt: session.expiresAt, user: toPublicUser(admin) });
});

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const envPw = (process.env.ADMIN_PASSWORD || '').trim();
  let users = loadUsers();

  // If ADMIN_PASSWORD secret is configured on server, honor it for admin@gmail.com
  if (envPw && email === 'admin@gmail.com') {
    const a = Buffer.from(password);
    const b = Buffer.from(envPw);
    const matchesEnv = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (matchesEnv) {
      let admin = users.find((u) => u.email === email);
      if (!admin) {
        admin = createAdminUser({
          email,
          name: 'Administrator',
          password: envPw,
          role: 'super_admin',
          mustChangePassword: false,
          canViewRestricted: true,
        });
        users.push(admin);
      }
      admin.lastLoginAt = new Date().toISOString();
      saveUsers(users);
      loginAttempts.delete(ip);
      const session = createSession(admin.id);
      appendLog({ level: 'info', category: 'auth', message: `Admin logged in via server secret: ${email}` });
      res.json({ token: session.token, expiresAt: session.expiresAt, user: toPublicUser(admin) });
      return;
    }
  }

  const found = users.find((u) => u.email === email);
  if (!found || !verifyPassword(password, found.passwordHash, found.passwordSalt)) {
    appendLog({ level: 'warn', category: 'auth', message: `Failed login attempt for ${email}` });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  found.lastLoginAt = new Date().toISOString();
  saveUsers(users);
  loginAttempts.delete(ip);
  const session = createSession(found.id);
  appendLog({ level: 'info', category: 'auth', message: `User signed in: ${found.email} (${found.role})` });
  res.json({ token: session.token, expiresAt: session.expiresAt, user: toPublicUser(found) });
});

app.post('/api/auth/logout', (req, res) => {
  destroySession(getBearerToken(req));
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }
  const users = loadUsers();
  const target = users.find((u) => u.id === req.user?.id);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (!verifyPassword(currentPassword, target.passwordHash, target.passwordSalt)) {
    res.status(403).json({ error: 'Current password is incorrect.' });
    return;
  }
  const { hash, salt } = hashPassword(newPassword);
  target.passwordHash = hash;
  target.passwordSalt = salt;
  target.mustChangePassword = false;
  saveUsers(users);
  appendLog({ level: 'info', category: 'auth', message: `Password updated for ${target.email}` });
  res.json({ ok: true, user: toPublicUser(target) });
});

// ==================== PDF MANAGEMENT & CHUNKED UPLOAD ====================

app.get('/api/pdfs', optionalAuth, (req: AuthedRequest, res) => {
  const all = listPdfMetadata();
  const includeRestricted = Boolean(req.user?.canViewRestricted);
  const filtered = includeRestricted ? all : all.filter((m) => m.visibility === 'public');
  res.json({ pdfs: filtered });
});

app.get('/api/pdfs/:id', optionalAuth, (req: AuthedRequest, res) => {
  const meta = getPdfMetadata(req.params.id);
  if (!meta) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  if (meta.visibility === 'restricted' && !req.user?.canViewRestricted) {
    res.status(403).json({ error: 'Restricted document requires authorized sign-in.' });
    return;
  }
  res.json({ pdf: meta, report: getProcessingReport(meta.id) });
});

app.get('/api/pdfs/:id/report', optionalAuth, (req: AuthedRequest, res) => {
  const meta = getPdfMetadata(req.params.id);
  if (!meta) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  if (meta.visibility === 'restricted' && !req.user?.canViewRestricted) {
    res.status(403).json({ error: 'Restricted document requires authorized sign-in.' });
    return;
  }
  const report = getProcessingReport(meta.id);
  if (!report) {
    res.status(404).json({ error: 'Processing report not available yet.' });
    return;
  }
  res.json({ report });
});

app.get('/api/pdfs/:id/file', optionalAuth, (req: AuthedRequest, res) => {
  const meta = getPdfMetadata(req.params.id);
  if (!meta) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  const settings = getSettings();
  if ((meta.visibility === 'restricted' || settings.requireLoginForDownloads) && !req.user) {
    res.status(401).json({ error: 'Sign in to download source PDF files.' });
    return;
  }
  const filePath = safeResolveInside(PATHS.pdfs, `${sanitizeId(meta.id)}.pdf`);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Source PDF file missing from storage.' });
    return;
  }
  res.download(filePath, path.basename(meta.fileName));
});

app.patch('/api/pdfs/:id', requireAdminRole, (req: AuthedRequest, res) => {
  const meta = getPdfMetadata(req.params.id);
  if (!meta) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    meta.title = req.body.title.trim().slice(0, 120);
  }
  if (typeof req.body?.description === 'string') {
    meta.description = req.body.description.trim().slice(0, 600);
  }
  if (req.body?.visibility === 'public' || req.body?.visibility === 'restricted') {
    meta.visibility = req.body.visibility;
  }
  savePdfMetadata(meta);
  res.json({ pdf: meta });
});

app.delete('/api/pdfs/:id', requireAdminRole, (req: AuthedRequest, res) => {
  const id = sanitizeId(req.params.id);
  const meta = getPdfMetadata(id);
  if (!meta) {
    res.status(404).json({ error: 'PDF not found.' });
    return;
  }
  const files = [
    safeResolveInside(PATHS.pdfs, `${id}.pdf`),
    safeResolveInside(PATHS.metadata, `${id}.json`),
    safeResolveInside(PATHS.metadata, `${id}_report.json`),
  ];
  for (const f of files) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  deletePdfIndexShard(id);
  rebuildGlobalGeoAndVariants();
  appendLog({ level: 'info', category: 'upload', message: `Deleted PDF ${meta.fileName} by ${req.user?.email}` });
  res.json({ ok: true });
});

app.post('/api/pdfs/:id/reindex', requireAdminRole, async (req: AuthedRequest, res) => {
  try {
    const result = await processPdfById(req.params.id);
    res.json({ ok: true, pdf: result.meta, report: result.report });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Reindex failed' });
  }
});

// Chunked Upload Endpoints (supports 200 MB - 1 GB PDFs)
app.post('/api/upload/init', requireAdminRole, (req: AuthedRequest, res) => {
  const fileName = path.basename(String(req.body?.fileName || 'document.pdf'));
  const sizeBytes = Number(req.body?.sizeBytes || 0);
  const settings = getSettings();

  if (!fileName.toLowerCase().endsWith('.pdf')) {
    res.status(400).json({ error: 'Only PDF (.pdf) files are accepted.' });
    return;
  }
  if (sizeBytes > settings.maxUploadSizeMb * 1024 * 1024) {
    res.status(400).json({ error: `File exceeds configured limit (${settings.maxUploadSizeMb} MB).` });
    return;
  }

  const uploadId = `upl_${crypto.randomBytes(6).toString('hex')}`;
  const chunkDir = safeResolveInside(PATHS.chunks, uploadId);
  fs.mkdirSync(chunkDir, { recursive: true });
  res.json({ uploadId, chunkSizeBytes: settings.chunkSizeMb * 1024 * 1024 });
});

app.post('/api/upload/chunk', requireAdminRole, uploadChunkMiddleware.single('chunk'), (req: AuthedRequest, res) => {
  const uploadId = sanitizeId(String(req.body?.uploadId || ''));
  const chunkIndex = Number(req.body?.chunkIndex);
  if (!uploadId || !Number.isInteger(chunkIndex) || chunkIndex < 0 || !req.file) {
    res.status(400).json({ error: 'Invalid chunk upload payload.' });
    return;
  }
  const chunkDir = safeResolveInside(PATHS.chunks, uploadId);
  if (!fs.existsSync(chunkDir)) {
    res.status(404).json({ error: 'Upload session not found.' });
    return;
  }
  const partPath = safeResolveInside(chunkDir, `part_${String(chunkIndex).padStart(6, '0')}`);
  fs.writeFileSync(partPath, req.file.buffer);
  res.json({ ok: true, chunkIndex });
});

app.post('/api/upload/complete', requireAdminRole, async (req: AuthedRequest, res) => {
  const uploadId = sanitizeId(String(req.body?.uploadId || ''));
  const totalChunks = Number(req.body?.totalChunks || 0);
  const fileName = path.basename(String(req.body?.fileName || 'document.pdf'));
  const title = String(req.body?.title || fileName.replace(/\.pdf$/i, '')).trim().slice(0, 120);
  const visibility = req.body?.visibility === 'public' ? 'public' : 'restricted';
  const replacePdfId = req.body?.replacePdfId ? sanitizeId(String(req.body.replacePdfId)) : undefined;
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 600) : '';

  if (!uploadId || !Number.isInteger(totalChunks) || totalChunks <= 0) {
    res.status(400).json({ error: 'Invalid upload completion parameters.' });
    return;
  }

  const chunkDir = safeResolveInside(PATHS.chunks, uploadId);
  if (!fs.existsSync(chunkDir)) {
    res.status(404).json({ error: 'Upload session expired or missing.' });
    return;
  }

  const pdfId = replacePdfId && getPdfMetadata(replacePdfId) ? replacePdfId : `pdf_${crypto.randomBytes(5).toString('hex')}`;
  const pdfPath = safeResolveInside(PATHS.pdfs, `${pdfId}.pdf`);
  const tmpPath = `${pdfPath}.${crypto.randomBytes(4).toString('hex')}.assembling`;

  try {
    const outStream = fs.createWriteStream(tmpPath);
    const hash = crypto.createHash('sha256');
    let totalBytes = 0;

    for (let i = 0; i < totalChunks; i++) {
      const partPath = safeResolveInside(chunkDir, `part_${String(i).padStart(6, '0')}`);
      if (!fs.existsSync(partPath)) {
        outStream.destroy();
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        res.status(400).json({ error: `Missing chunk ${i}. Please retry upload.` });
        return;
      }
      const data = fs.readFileSync(partPath);
      totalBytes += data.length;
      hash.update(data);
      outStream.write(data);
      fs.unlinkSync(partPath);
    }

    await new Promise<void>((resolve, reject) => {
      outStream.on('finish', resolve);
      outStream.on('error', reject);
      outStream.end();
    });

    // Clean up chunk dir
    try {
      fs.rmSync(chunkDir, { recursive: true, force: true });
    } catch {
      // ignore
    }

    // Validate real PDF header bytes
    const fd = fs.openSync(tmpPath, 'r');
    const headBuf = Buffer.alloc(1024);
    fs.readSync(fd, headBuf, 0, 1024, 0);
    fs.closeSync(fd);
    if (!headBuf.toString('latin1').includes('%PDF-')) {
      fs.unlinkSync(tmpPath);
      res.status(400).json({ error: 'Security validation failed: uploaded file is not a valid PDF.' });
      return;
    }

    fs.renameSync(tmpPath, pdfPath);

    const meta: PdfMetadata = {
      id: pdfId,
      title,
      fileName,
      sizeBytes: totalBytes,
      sizeFormatted: formatBytes(totalBytes),
      pageCount: 0,
      recordCount: 0,
      uniqueRecordCount: 0,
      duplicateCount: 0,
      visibility,
      status: 'queued',
      progress: 10,
      uploadedAt: new Date().toISOString(),
      uploadedBy: req.user?.email || 'admin',
      checksumSha256: hash.digest('hex'),
      description,
      geoSummary: { districts: 0, upazilas: 0, unions: 0, villages: 0, variantsPending: 0 },
    };
    savePdfMetadata(meta);

    appendLog({
      level: 'info',
      category: 'upload',
      message: `${replacePdfId ? 'Replaced' : 'Uploaded'} ${fileName} (${meta.sizeFormatted}) by ${meta.uploadedBy}`,
    });

    // Automatically process & index immediately
    const processed = await processPdfById(pdfId);
    res.status(201).json({ ok: true, pdf: processed.meta, report: processed.report });
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDF upload processing failed.' });
  }
});

// ==================== SEARCH & AI VERIFICATION ====================

app.get('/api/search', optionalAuth, (req: AuthedRequest, res) => {
  const settings = getSettings();
  if (!settings.allowPublicSearch && !req.user) {
    res.status(401).json({ error: 'Search requires sign-in based on system settings.' });
    return;
  }

  const query = String(req.query.q || '').trim();
  const mode = String(req.query.mode || 'name');
  const district = String(req.query.district || '').trim();
  const upazila = String(req.query.upazila || '').trim();
  const union = String(req.query.union || '').trim();
  const village = String(req.query.village || '').trim();
  const pdfId = String(req.query.pdfId || '').trim() || undefined;
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 20);
  const recordHistory = req.query.history !== '0';

  const result = searchIndex({
    query,
    mode,
    district,
    upazila,
    union,
    village,
    pdfId,
    page,
    limit,
    includeRestricted: Boolean(req.user?.canViewRestricted),
  });

  if (recordHistory && (query || district || upazila)) {
    addSearchHistory({
      query,
      mode,
      district: district || undefined,
      upazila: upazila || undefined,
      union: union || undefined,
      village: village || undefined,
      resultCount: result.total,
    });
  }

  res.json(result);
});

app.get('/api/search/suggestions', optionalAuth, (req: AuthedRequest, res) => {
  const prefix = String(req.query.q || '');
  res.json({ suggestions: getSuggestions(prefix, Boolean(req.user?.canViewRestricted)) });
});

app.get('/api/search/history', (_req, res) => {
  const items = getSearchHistory(40).map((item) => ({
    ...item,
    relativeTime: relativeTimeBn(item.timestamp),
  }));
  res.json({ history: items });
});

app.delete('/api/search/history', requireAdminRole, (_req, res) => {
  clearSearchHistory();
  res.json({ ok: true });
});

app.post('/api/ai/verify', optionalAuth, async (req: AuthedRequest, res) => {
  const settings = getSettings();
  if (!settings.aiVerificationEnabled) {
    res.status(403).json({ error: 'AI verification is disabled by the administrator.' });
    return;
  }
  const query = String(req.body?.query || '').trim();
  const language = req.body?.language === 'en' ? 'en' : 'bn';
  const district = String(req.body?.district || '').trim();
  const upazila = String(req.body?.upazila || '').trim();

  if (!query && !district && !upazila) {
    res.status(400).json({ error: 'Provide a search query first.' });
    return;
  }

  try {
    const searchRes = searchIndex({
      query,
      mode: String(req.body?.mode || 'name'),
      district,
      upazila,
      includeRestricted: Boolean(req.user?.canViewRestricted),
      limit: 8,
    });

    const analysis = await analyzeSearchMatches({
      query: query || `${district} ${upazila}`.trim(),
      results: searchRes.results,
      language,
    });
    res.json({ ...analysis, matchedCount: searchRes.total });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'AI analysis failed.',
    });
  }
});

// ==================== GEOGRAPHIC EXPLORER & MANAGEMENT ====================

app.get('/api/geo', (_req, res) => {
  res.json(getGeoTree());
});

app.get('/api/geo/variants', (_req, res) => {
  res.json({ variants: getGeoVariants() });
});

app.post('/api/geo/variants/:id/resolve', requireAdminRole, (req: AuthedRequest, res) => {
  const id = req.params.id;
  const action = req.body?.action === 'keep_separate' ? 'kept_separate' : 'merged';
  const canonical = typeof req.body?.canonical === 'string' ? req.body.canonical.trim() : '';

  const variants = getGeoVariants();
  const target = variants.find((v) => v.id === id);
  if (!target) {
    res.status(404).json({ error: 'Variant group not found.' });
    return;
  }
  target.status = action;
  if (canonical) target.canonical = canonical;
  saveGeoVariants(variants);
  appendLog({
    level: 'info',
    category: 'system',
    message: `Geo variant "${target.canonical}" marked ${action} by ${req.user?.email}`,
  });
  res.json({ variant: target });
});

app.post('/api/geo/manage', requireAdminRole, (req: AuthedRequest, res) => {
  const { level, action, district, upazila, union, name } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    res.status(400).json({ error: 'Location name is required.' });
    return;
  }

  const tree = getGeoTree();
  if (action === 'add') {
    if (level === 'district') {
      if (!tree.districts.some((d) => d.name === cleanName)) {
        tree.districts.push({ name: cleanName, count: 0, verified: true, upazilas: [] });
        tree.totals.districts++;
      }
    } else if (level === 'upazila' && district) {
      const d = tree.districts.find((x) => x.name === district);
      if (d && !d.upazilas.some((u) => u.name === cleanName)) {
        d.upazilas.push({ name: cleanName, count: 0, verified: true, unions: [] });
        tree.totals.upazilas++;
      }
    } else if (level === 'union' && district && upazila) {
      const u = tree.districts.find((x) => x.name === district)?.upazilas.find((x) => x.name === upazila);
      if (u && !u.unions.some((un) => un.name === cleanName)) {
        u.unions.push({ name: cleanName, count: 0, verified: true, villages: [] });
        tree.totals.unions++;
      }
    } else if (level === 'village' && district && upazila && union) {
      const un = tree.districts
        .find((x) => x.name === district)
        ?.upazilas.find((x) => x.name === upazila)
        ?.unions.find((x) => x.name === union);
      if (un && !un.villages.some((v) => v.name === cleanName)) {
        un.villages.push({ name: cleanName, count: 0, verified: true });
        tree.totals.villages++;
      }
    }
  } else if (action === 'rebuild') {
    const rebuilt = rebuildGlobalGeoAndVariants();
    res.json(rebuilt);
    return;
  }

  saveGeoTree(tree);
  res.json({ geoTree: tree });
});

// ==================== REPORTS ====================

app.get('/api/reports/overview', optionalAuth, (req: AuthedRequest, res) => {
  const metas = listPdfMetadata();
  const includeRestricted = Boolean(req.user?.canViewRestricted);
  const visible = includeRestricted ? metas : metas.filter((m) => m.visibility === 'public');
  const geo = getGeoTree();
  const history = getSearchHistory(20);
  const variants = getGeoVariants();

  res.json({
    totals: {
      pdfs: visible.length,
      pages: visible.reduce((s, m) => s + (m.pageCount || 0), 0),
      records: visible.reduce((s, m) => s + (m.recordCount || 0), 0),
      duplicates: visible.reduce((s, m) => s + (m.duplicateCount || 0), 0),
      variantsPending: variants.filter((v) => v.status === 'pending').length,
      searchesLogged: history.length,
    },
    byDistrict: geo.districts.map((d) => ({
      name: d.name,
      count: d.count,
      upazilas: d.upazilas.length,
      verified: d.verified,
    })),
    byPdf: visible.map((m) => ({
      id: m.id,
      title: m.title,
      fileName: m.fileName,
      sizeFormatted: m.sizeFormatted,
      pages: m.pageCount,
      records: m.recordCount,
      duplicates: m.duplicateCount,
      status: m.status,
      visibility: m.visibility,
    })),
    recentSearches: history.slice(0, 10).map((h) => ({ ...h, relativeTime: relativeTimeBn(h.timestamp) })),
  });
});

// ==================== ADMIN: USERS, SETTINGS, LOGS, BACKUPS ====================

app.get('/api/admin/users', requireAdminRole, (_req, res) => {
  res.json({ users: loadUsers().map(toPublicUser) });
});

app.post('/api/admin/users', requireAdminRole, (req: AuthedRequest, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const name = String(req.body?.name || '').trim();
  const password = String(req.body?.password || '');
  const role: UserRole = ['super_admin', 'admin', 'reviewer', 'viewer'].includes(req.body?.role)
    ? req.body.role
    : 'viewer';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    res.status(400).json({ error: 'Valid email and password (min 8 chars) are required.' });
    return;
  }

  const users = loadUsers();
  if (users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'User with this email already exists.' });
    return;
  }
  const newUser = createAdminUser({
    email,
    name: name || email.split('@')[0],
    password,
    role,
    mustChangePassword: true,
    canViewRestricted: Boolean(req.body?.canViewRestricted ?? role !== 'viewer'),
  });
  users.push(newUser);
  saveUsers(users);
  appendLog({ level: 'info', category: 'auth', message: `Created user ${email} (${role}) by ${req.user?.email}` });
  res.status(201).json({ user: toPublicUser(newUser) });
});

app.patch('/api/admin/users/:id', requireAdminRole, (req: AuthedRequest, res) => {
  const users = loadUsers();
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (['super_admin', 'admin', 'reviewer', 'viewer'].includes(req.body?.role)) {
    user.role = req.body.role;
  }
  if (typeof req.body?.canViewRestricted === 'boolean') {
    user.canViewRestricted = req.body.canViewRestricted;
  }
  saveUsers(users);
  res.json({ user: toPublicUser(user) });
});

app.delete('/api/admin/users/:id', requireAdminRole, (req: AuthedRequest, res) => {
  if (req.params.id === req.user?.id) {
    res.status(400).json({ error: 'You cannot delete your own active admin account.' });
    return;
  }
  const users = loadUsers();
  const next = users.filter((u) => u.id !== req.params.id);
  saveUsers(next);
  res.json({ ok: true });
});

app.get('/api/admin/settings', requireAdminRole, (_req, res) => {
  res.json({ settings: getSettings() });
});

app.patch('/api/admin/settings', requireAdminRole, (req: AuthedRequest, res) => {
  const body = req.body || {};
  const allowed: Record<string, unknown> = {};
  if (typeof body.siteName === 'string' && body.siteName.trim()) allowed.siteName = body.siteName.trim().slice(0, 80);
  if (typeof body.siteSubtitle === 'string') allowed.siteSubtitle = body.siteSubtitle.trim().slice(0, 120);
  if (Number.isFinite(Number(body.maxUploadSizeMb))) allowed.maxUploadSizeMb = Math.min(2048, Math.max(10, Number(body.maxUploadSizeMb)));
  if (Number.isFinite(Number(body.chunkSizeMb))) allowed.chunkSizeMb = Math.min(10, Math.max(1, Number(body.chunkSizeMb)));
  if (typeof body.allowPublicSearch === 'boolean') allowed.allowPublicSearch = body.allowPublicSearch;
  if (typeof body.requireLoginForDownloads === 'boolean') allowed.requireLoginForDownloads = body.requireLoginForDownloads;
  if (typeof body.aiVerificationEnabled === 'boolean') allowed.aiVerificationEnabled = body.aiVerificationEnabled;
  if (body.defaultLanguage === 'bn' || body.defaultLanguage === 'en') allowed.defaultLanguage = body.defaultLanguage;
  const settings = saveSettings(allowed);
  appendLog({ level: 'info', category: 'system', message: `System settings updated by ${req.user?.email}` });
  res.json({ settings });
});

app.get('/api/admin/logs', requireAdminRole, (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 80)));
  res.json({ logs: readLogs(limit) });
});

app.get('/api/admin/backups', requireAdminRole, (_req, res) => {
  res.json({ backups: listBackups() });
});

app.post('/api/admin/backups', requireAdminRole, (_req, res) => {
  const backup = createBackup();
  res.status(201).json({ backup });
});

app.post('/api/admin/backups/restore', requireAdminRole, (req, res) => {
  try {
    const result = restoreBackup(String(req.body?.name || ''));
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

app.delete('/api/admin/backups/:name', requireAdminRole, (req, res) => {
  deleteBackup(req.params.name);
  res.json({ ok: true });
});

// ==================== cPANEL + ANDROID + INSTALLER ZIP PACKAGE ====================

function listFilesRecursive(baseDir: string, prefix = ''): string[] {
  if (!fs.existsSync(baseDir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(baseDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results;
}

app.get('/api/package/manifest', (_req, res) => {
  const pkgDir = path.join(ROOT_DIR, 'cpanel_package');
  const distDir = path.join(ROOT_DIR, 'dist');
  const pkgFiles = listFilesRecursive(pkgDir);
  const distBuilt = fs.existsSync(path.join(distDir, 'index.html'));
  res.json({
    packageName: 'MOMIN_PDF_SEARCH_cPanel_Ready.zip',
    files: pkgFiles,
    fileCount: pkgFiles.length,
    frontendDistIncluded: distBuilt,
    readme: fs.existsSync(path.join(pkgDir, 'README.md')) ? fs.readFileSync(path.join(pkgDir, 'README.md'), 'utf8') : '',
    androidGuide: fs.existsSync(path.join(pkgDir, 'ANDROID_APK_BUILD.md'))
      ? fs.readFileSync(path.join(pkgDir, 'ANDROID_APK_BUILD.md'), 'utf8')
      : '',
    testingReport: fs.existsSync(path.join(pkgDir, 'TESTING_REPORT.md'))
      ? fs.readFileSync(path.join(pkgDir, 'TESTING_REPORT.md'), 'utf8')
      : '',
  });
});

app.get('/api/package/download', async (_req, res) => {
  try {
    const zip = new JSZip();
    const pkgDir = path.join(ROOT_DIR, 'cpanel_package');
    const distDir = path.join(ROOT_DIR, 'dist');

    // Add all cpanel_package source files (PHP 8.2, install.php, .htaccess, Android Kotlin, Docs)
    for (const rel of listFilesRecursive(pkgDir)) {
      const full = path.join(pkgDir, rel);
      zip.file(rel, fs.readFileSync(full));
    }

    // Add compiled frontend dist if built
    if (fs.existsSync(distDir)) {
      for (const rel of listFilesRecursive(distDir)) {
        zip.file(`public_html/${rel}`, fs.readFileSync(path.join(distDir, rel)));
      }
    }

    // Add website React source files for complete source delivery
    for (const srcRel of ['package.json', 'index.html', 'tsconfig.json', 'vite.config.ts']) {
      const full = path.join(ROOT_DIR, srcRel);
      if (fs.existsSync(full)) zip.file(`web_source/${srcRel}`, fs.readFileSync(full));
    }
    for (const rel of listFilesRecursive(path.join(ROOT_DIR, 'src'))) {
      zip.file(`web_source/src/${rel}`, fs.readFileSync(path.join(ROOT_DIR, 'src', rel)));
    }
    for (const rel of listFilesRecursive(path.join(ROOT_DIR, 'server'))) {
      zip.file(`web_source/server/${rel}`, fs.readFileSync(path.join(ROOT_DIR, 'server', rel)));
    }

    // Empty database-free storage folders ready for cPanel
    for (const sub of ['pdfs', 'chunks', 'metadata', 'index', 'config', 'logs', 'backups', 'sessions']) {
      zip.file(`storage/${sub}/.gitkeep`, '');
    }
    zip.file('storage/.htaccess', 'Require all denied\nDeny from all\n');

    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="MOMIN_PDF_SEARCH_cPanel_Ready.zip"');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'ZIP generation failed.' });
  }
});

// ==================== VITE MIDDLEWARE / STATIC SERVE ====================

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MOMIN PDF SEARCH server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
