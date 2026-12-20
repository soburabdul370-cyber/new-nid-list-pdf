import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  Shield,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatBnDate, roleLabel, setAuthToken, toBnNumber, uploadPdfInChunks } from '../lib/api';
import type {
  AuthUser,
  BackupEntry,
  GeoTree,
  GeoVariant,
  LogEntry,
  PdfMetadata,
  PdfVisibility,
  ProcessingReport,
  SystemSettings,
  UserRole,
} from '../types';

interface AdminPanelProps {
  user: AuthUser | null;
  onUserChange: (u: AuthUser | null) => void;
  pdfs: PdfMetadata[];
  geoTree: GeoTree;
  variants: GeoVariant[];
  onDataChanged: () => void;
  initialTab?: AdminTab;
}

export type AdminTab = 'pdfs' | 'geo' | 'users' | 'settings' | 'backups' | 'logs';

export function AdminPanel({
  user,
  onUserChange,
  pdfs,
  geoTree,
  variants,
  onDataChanged,
  initialTab = 'pdfs',
}: AdminPanelProps) {
  const [authStatus, setAuthStatus] = useState<{
    needsSetup: boolean;
    envManaged: boolean;
    defaultEmailHint: string;
  } | null>(null);

  // Login / First-run setup form state
  const [email, setEmail] = useState('admin@gmail.com');
  const [name, setName] = useState('Administrator');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Mandatory password change state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  // Admin Workspace State
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfDesc, setPdfDesc] = useState('');
  const [pdfVisibility, setPdfVisibility] = useState<PdfVisibility>('public');
  const [replaceId, setReplaceId] = useState<string>('');
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploading, setUploading] = useState(false);
  const [activeReport, setActiveReport] = useState<ProcessingReport | null>(null);

  // Admin secondary data
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPw, setNewUserPw] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('viewer');
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Geo manual add
  const [geoLevel, setGeoLevel] = useState<'district' | 'upazila' | 'union' | 'village'>('district');
  const [geoName, setGeoName] = useState('');
  const [geoParentDistrict, setGeoParentDistrict] = useState('');
  const [geoParentUpazila, setGeoParentUpazila] = useState('');
  const [geoParentUnion, setGeoParentUnion] = useState('');

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean; envManaged: boolean; defaultEmailHint: string }>('/api/auth/status')
      .then((s) => {
        setAuthStatus(s);
        if (s.defaultEmailHint) setEmail(s.defaultEmailHint);
      })
      .catch(() => setAuthStatus({ needsSetup: false, envManaged: false, defaultEmailHint: 'admin@gmail.com' }));
  }, [user]);

  const loadAdminExtras = useCallback(async () => {
    if (!user || (user.role !== 'super_admin' && user.role !== 'admin')) return;
    try {
      const [uRes, sRes, bRes, lRes] = await Promise.all([
        apiFetch<{ users: AuthUser[] }>('/api/admin/users'),
        apiFetch<{ settings: SystemSettings }>('/api/admin/settings'),
        apiFetch<{ backups: BackupEntry[] }>('/api/admin/backups'),
        apiFetch<{ logs: LogEntry[] }>('/api/admin/logs'),
      ]);
      setUsers(uRes.users);
      setSettings(sRes.settings);
      setBackups(bRes.backups);
      setLogs(lRes.logs);
    } catch {
      // ignore if viewer role
    }
  }, [user]);

  useEffect(() => {
    loadAdminExtras();
  }, [loadAdminExtras]);

  // --- Auth Handlers ---
  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 8) return setAuthError('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
    if (password !== confirmPw) return setAuthError('দুটি পাসওয়ার্ড মেলেনি।');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ email, name, password }),
      });
      setAuthToken(res.token);
      onUserChange(res.user);
      setPassword('');
      setConfirmPw('');
      onDataChanged();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'সেটআপ ব্যর্থ হয়েছে।');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onUserChange(res.user);
      setPassword('');
      onDataChanged();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'লগইন ব্যর্থ হয়েছে।');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    onUserChange(null);
    onDataChanged();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      onUserChange(res.user);
      setCurPw('');
      setNewPw('');
      notify('ok', 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে।');
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন করা যায়নি।');
    }
  };

  // --- PDF Handlers ---
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return notify('err', 'প্রথমে একটি PDF ফাইল নির্বাচন করুন।');
    if (!selectedFile.name.toLowerCase().endsWith('.pdf')) return notify('err', 'শুধুমাত্র .pdf ফাইল অনুমোদিত।');
    setUploading(true);
    setUploadPct(0);
    try {
      const result = await uploadPdfInChunks({
        file: selectedFile,
        title: pdfTitle || selectedFile.name.replace(/\.pdf$/i, ''),
        visibility: pdfVisibility,
        description: pdfDesc,
        replacePdfId: replaceId || undefined,
        onProgress: (pct, stage) => {
          setUploadPct(pct);
          setUploadStage(stage);
        },
      });
      setSelectedFile(null);
      setPdfTitle('');
      setPdfDesc('');
      setReplaceId('');
      if (result.report) setActiveReport(result.report as ProcessingReport);
      notify('ok', 'PDF আপলোড, টেক্সট বিশ্লেষণ ও সার্চ ইনডেক্সিং সম্পন্ন হয়েছে!');
      onDataChanged();
      loadAdminExtras();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePdf = async (id: string) => {
    try {
      await apiFetch(`/api/pdfs/${id}`, { method: 'DELETE' });
      notify('ok', 'PDF ও এর ইনডেক্স মুছে ফেলা হয়েছে।');
      onDataChanged();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'মুছতে ব্যর্থ।');
    }
  };

  const handleToggleVisibility = async (pdf: PdfMetadata) => {
    const next: PdfVisibility = pdf.visibility === 'public' ? 'restricted' : 'public';
    try {
      await apiFetch(`/api/pdfs/${pdf.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility: next }),
      });
      notify('ok', `অ্যাক্সেস মোড পরিবর্তন: ${next === 'public' ? 'Public' : 'Restricted'}`);
      onDataChanged();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'আপডেট ব্যর্থ।');
    }
  };

  const handleReindex = async (id: string) => {
    try {
      const res = await apiFetch<{ report: ProcessingReport }>(`/api/pdfs/${id}/reindex`, { method: 'POST' });
      setActiveReport(res.report);
      notify('ok', 'PDF পুনরায় ইনডেক্স সম্পন্ন হয়েছে।');
      onDataChanged();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'রি-ইনডেক্স ব্যর্থ।');
    }
  };

  const handleViewReport = async (id: string) => {
    try {
      const res = await apiFetch<{ report: ProcessingReport }>(`/api/pdfs/${id}/report`);
      setActiveReport(res.report);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'রিপোর্ট পাওয়া যায়নি।');
    }
  };

  // --- If NOT Authenticated: Render Setup / Login Card ---
  if (!user) {
    const needsSetup = Boolean(authStatus?.needsSetup);
    return (
      <div className="max-w-lg mx-auto py-4">
        <div className="momin-card rounded-3xl p-6 md:p-8 shadow-xl">
          <div className="flex items-center gap-3.5 mb-5">
            <div className="w-14 h-14 rounded-full overflow-hidden avatar-glow-ring shrink-0">
              <img
                src="/assets/momin-avatar.png"
                alt="Admin"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {needsSetup ? 'প্রথমবার অ্যাডমিন সেটআপ' : 'নিরাপদ অ্যাডমিন লগইন'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {needsSetup
                  ? 'নিরাপত্তার জন্য সোর্স কোডে কোনো পাসওয়ার্ড রাখা হয়নি। এখনই আপনার পাসওয়ার্ড সেট করুন।'
                  : 'MOMIN PDF SEARCH Admin Dashboard'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">অ্যাডমিন নাম</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">ইমেইল</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  নতুন পাসওয়ার্ড (ন্যূনতম ৮ অক্ষর, scrypt হ্যাশড)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">পাসওয়ার্ড নিশ্চিত করুন</label>
                <input
                  type="password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  minLength={8}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="momin-purple-btn w-full h-12 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                <span>অ্যাডমিন অ্যাকাউন্ট চালু করুন</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">ইমেইল</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">পাসওয়ার্ড</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="momin-purple-btn w-full h-12 rounded-xl text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>লগইন করুন</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // --- Authenticated Admin Panel ---
  return (
    <div className="space-y-5">
      {/* Admin Header Strip */}
      <div className="momin-card rounded-2xl p-4 md:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-indigo-500/60 shrink-0">
            <img src="/assets/momin-avatar.png" alt="Admin" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{user.name}</span>
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                · {roleLabel(user.role)}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{user.email}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/package/download"
            className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 text-xs font-bold text-blue-800 dark:text-sky-300 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>cPanel ZIP</span>
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>লগআউট</span>
          </button>
        </div>
      </div>

      {/* Mandatory Password Change Banner */}
      {user.mustChangePassword && (
        <form onSubmit={handleChangePassword} className="momin-card rounded-2xl p-5 border-amber-400 dark:border-amber-600 space-y-3">
          <div className="font-bold text-sm text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <KeyRound className="w-4 h-4" />
            <span>প্রথম লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যতামূলক</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              type="password"
              placeholder="বর্তমান পাসওয়ার্ড"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              required
              className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 text-sm"
            />
            <input
              type="password"
              placeholder="নতুন পাসওয়ার্ড (৮+ অক্ষর)"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              minLength={8}
              required
              className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 text-sm"
            />
            <button type="submit" className="momin-purple-btn h-10 rounded-xl text-white text-sm font-bold cursor-pointer">
              পাসওয়ার্ড আপডেট করুন
            </button>
          </div>
          {pwMsg && <p className="text-xs text-red-600">{pwMsg}</p>}
        </form>
      )}

      {toast && (
        <div
          className={`p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-blue-100/75 dark:bg-slate-800/80">
        {[
          { id: 'pdfs' as AdminTab, label: 'PDF আপলোড ও ব্যবস্থাপনা', icon: FileText },
          { id: 'geo' as AdminTab, label: 'অঞ্চল ও বানান যাচাই', icon: Layers },
          { id: 'users' as AdminTab, label: 'ব্যবহারকারী ও অনুমতি', icon: Users },
          { id: 'settings' as AdminTab, label: 'সিস্টেম সেটিংস', icon: Settings },
          { id: 'backups' as AdminTab, label: 'ব্যাকআপ ও রিস্টোর', icon: Archive },
          { id: 'logs' as AdminTab, label: 'লগ সমূহ', icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs md:text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                tab === t.id ? 'momin-tab-active text-white' : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PDF UPLOAD & MANAGEMENT */}
      {tab === 'pdfs' && (
        <div className="space-y-5">
          <form onSubmit={handleUploadSubmit} className="momin-card rounded-2xl p-5 space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-purple-600" />
              <span>PDF আপলোড করুন (Chunk-Based · 200 MB – 1 GB সাপোর্ট)</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSelectedFile(f);
                  if (f && !pdfTitle) setPdfTitle(f.name.replace(/\.pdf$/i, ''));
                }}
                className="text-sm file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:text-white file:font-semibold file:cursor-pointer"
              />
              <input
                type="text"
                placeholder="PDF শিরোনাম"
                value={pdfTitle}
                onChange={(e) => setPdfTitle(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              />
              <select
                value={pdfVisibility}
                onChange={(e) => setPdfVisibility(e.target.value as PdfVisibility)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              >
                <option value="public">Public (সকলেই সার্চ করতে পারবে)</option>
                <option value="restricted">Restricted (শুধুমাত্র অনুমোদিত অ্যাডমিন)</option>
              </select>
              <select
                value={replaceId}
                onChange={(e) => setReplaceId(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              >
                <option value="">নতুন PDF হিসেবে যুক্ত করুন</option>
                {pdfs.map((p) => (
                  <option key={p.id} value={p.id}>
                    প্রতিস্থাপন: {p.fileName}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              placeholder="সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)"
              value={pdfDesc}
              onChange={(e) => setPdfDesc(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
            />

            {uploading && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                  <span>{uploadStage}</span>
                  <span className="tabular-nums">{toBnNumber(uploadPct)}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-600 to-blue-600 transition-all duration-300"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="momin-purple-btn px-6 py-2.5 rounded-xl text-white font-bold text-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>আপলোড ও স্বয়ংক্রিয় বিশ্লেষণ শুরু করুন</span>
            </button>
          </form>

          {/* Processing Report Viewer */}
          {activeReport && (
            <div className="momin-card rounded-2xl p-5 border-emerald-300 dark:border-emerald-700 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-emerald-800 dark:text-emerald-300">
                  প্রসেসিং রিপোর্ট: {activeReport.fileName}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveReport(null)}
                  className="text-xs text-slate-500 hover:underline cursor-pointer"
                >
                  বন্ধ করুন
                </button>
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap gap-3 tabular-nums">
                <span>পৃষ্ঠা: {toBnNumber(activeReport.pagesScanned)}</span>
                <span>·</span>
                <span>রেকর্ড: {toBnNumber(activeReport.recordsIdentified)}</span>
                <span>·</span>
                <span>ডুপ্লিকেট: {toBnNumber(activeReport.duplicatesDetected)}</span>
                <span>·</span>
                <span>টোকেন: {toBnNumber(activeReport.indexTokenCount)}</span>
                <span>·</span>
                <span>সময়: {toBnNumber(activeReport.durationMs)} ms</span>
              </div>
              <ul className="text-xs text-slate-600 dark:text-slate-400 list-disc pl-5 space-y-1">
                {activeReport.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          {/* PDF Table */}
          <div className="momin-card rounded-2xl p-5 overflow-x-auto">
            <h3 className="font-bold text-slate-900 dark:text-white mb-3">আপলোডকৃত PDF তালিকা ({toBnNumber(pdfs.length)})</h3>
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-blue-100 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 pr-3">ফাইল</th>
                  <th className="py-2 pr-3">আকার / পৃষ্ঠা</th>
                  <th className="py-2 pr-3">রেকর্ড</th>
                  <th className="py-2 pr-3">অ্যাক্সেস</th>
                  <th className="py-2 pr-3">অবস্থা</th>
                  <th className="py-2 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-50 dark:divide-slate-800">
                {pdfs.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pr-3">
                      <div className="font-bold text-slate-900 dark:text-white">{p.fileName}</div>
                      <div className="text-xs text-slate-500">{formatBnDate(p.uploadedAt)}</div>
                    </td>
                    <td className="py-3 pr-3 text-xs tabular-nums whitespace-nowrap">
                      {p.sizeFormatted} · {toBnNumber(p.pageCount)} পৃষ্ঠা
                    </td>
                    <td className="py-3 pr-3 text-xs font-bold tabular-nums">
                      {toBnNumber(p.recordCount)}
                      {p.duplicateCount > 0 && (
                        <span className="text-amber-600 font-normal"> ({toBnNumber(p.duplicateCount)} ডুপ্লিকেট)</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => handleToggleVisibility(p)}
                        className={`text-xs font-bold underline cursor-pointer ${
                          p.visibility === 'public' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {p.visibility === 'public' ? 'Public' : 'Restricted'}
                      </button>
                    </td>
                    <td className="py-3 pr-3 text-xs font-semibold">
                      {p.status === 'completed' ? 'সম্পন্ন (100%)' : p.status}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleViewReport(p.id)}
                        className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                      >
                        রিপোর্ট
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReindex(p.id)}
                        className="text-xs font-semibold text-blue-700 dark:text-sky-300 hover:underline cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 inline" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePdf(p.id)}
                        className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: GEO & VARIANT MANAGEMENT */}
      {tab === 'geo' && (
        <div className="space-y-5">
          <div className="momin-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 dark:text-white">নতুন এলাকা যোগ করুন / রিবিল্ড করুন</h2>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/geo/manage', { method: 'POST', body: JSON.stringify({ action: 'rebuild', name: 'rebuild' }) });
                  notify('ok', 'এলাকা ইনডেক্স পুনরায় তৈরি সম্পন্ন হয়েছে।');
                  onDataChanged();
                }}
                className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> অটো রিবিল্ড
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <select
                value={geoLevel}
                onChange={(e) => setGeoLevel(e.target.value as typeof geoLevel)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              >
                <option value="district">জেলা</option>
                <option value="upazila">উপজেলা</option>
                <option value="union">ইউনিয়ন</option>
                <option value="village">গ্রাম</option>
              </select>
              {geoLevel !== 'district' && (
                <select
                  value={geoParentDistrict}
                  onChange={(e) => setGeoParentDistrict(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                >
                  <option value="">জেলা নির্বাচন</option>
                  {geoTree.districts.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
              {(geoLevel === 'union' || geoLevel === 'village') && (
                <input
                  placeholder="উপজেলার নাম"
                  value={geoParentUpazila}
                  onChange={(e) => setGeoParentUpazila(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              )}
              {geoLevel === 'village' && (
                <input
                  placeholder="ইউনিয়নের নাম"
                  value={geoParentUnion}
                  onChange={(e) => setGeoParentUnion(e.target.value)}
                  className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
                />
              )}
              <input
                placeholder="নতুন এলাকার নাম"
                value={geoName}
                onChange={(e) => setGeoName(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch('/api/geo/manage', {
                      method: 'POST',
                      body: JSON.stringify({
                        action: 'add',
                        level: geoLevel,
                        district: geoParentDistrict,
                        upazila: geoParentUpazila,
                        union: geoParentUnion,
                        name: geoName,
                      }),
                    });
                    setGeoName('');
                    notify('ok', 'এলাকা যুক্ত হয়েছে।');
                    onDataChanged();
                  } catch (err) {
                    notify('err', err instanceof Error ? err.message : 'ব্যর্থ হয়েছে।');
                  }
                }}
                className="momin-purple-btn h-10 rounded-xl text-white text-sm font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> যোগ করুন
              </button>
            </div>
          </div>

          <div className="momin-card rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-slate-900 dark:text-white">শনাক্তকৃত বানান ভিন্নতা যাচাই</h2>
            {variants.length === 0 ? (
              <p className="text-sm text-slate-500">কোনো বানান ভিন্নতা নেই।</p>
            ) : (
              <div className="space-y-2.5">
                {variants.map((v) => (
                  <div
                    key={v.id}
                    className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-slate-800/60 border border-blue-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {v.canonical} <span className="text-xs font-normal text-slate-500">({v.level} · {v.variants.join(' / ')})</span>
                      </div>
                      <div className="text-xs text-slate-500">অবস্থা: {v.status}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/geo/variants/${v.id}/resolve`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'merge', canonical: v.canonical }),
                          });
                          notify('ok', 'বানান একীভূত হিসেবে চিহ্নিত হয়েছে।');
                          onDataChanged();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                      >
                        একীভূত করুন
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/geo/variants/${v.id}/resolve`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'keep_separate' }),
                          });
                          notify('ok', 'আলাদা এলাকা হিসেবে রাখা হয়েছে।');
                          onDataChanged();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
                      >
                        আলাদা রাখুন
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: USERS & PERMISSIONS */}
      {tab === 'users' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/users', {
                  method: 'POST',
                  body: JSON.stringify({ email: newUserEmail, name: newUserName, password: newUserPw, role: newUserRole }),
                });
                setNewUserEmail('');
                setNewUserName('');
                setNewUserPw('');
                notify('ok', 'নতুন ব্যবহারকারী যুক্ত হয়েছে (প্রথম লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যতামূলক)।');
                loadAdminExtras();
              } catch (err) {
                notify('err', err instanceof Error ? err.message : 'ব্যর্থ হয়েছে।');
              }
            }}
            className="momin-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-5 gap-2.5"
          >
            <input placeholder="নাম" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} required className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm" />
            <input type="email" placeholder="ইমেইল" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} required className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm" />
            <input type="password" placeholder="অস্থায়ী পাসওয়ার্ড (৮+)" value={newUserPw} onChange={(e) => setNewUserPw(e.target.value)} minLength={8} required className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm" />
            <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as UserRole)} className="h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm">
              <option value="viewer">Viewer</option>
              <option value="reviewer">Reviewer</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="momin-purple-btn h-10 rounded-xl text-white text-sm font-bold cursor-pointer">
              ব্যবহারকারী যোগ করুন
            </button>
          </form>

          <div className="momin-card rounded-2xl p-5 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-blue-100 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 pr-3">নাম / ইমেইল</th>
                  <th className="py-2 pr-3">ভূমিকা</th>
                  <th className="py-2 pr-3">Restricted PDF অনুমতি</th>
                  <th className="py-2 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-50 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-3">
                      <div className="font-bold">{u.name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 pr-3 font-semibold">{roleLabel(u.role)}</td>
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ canViewRestricted: !u.canViewRestricted }),
                          });
                          loadAdminExtras();
                        }}
                        className="text-xs font-bold underline text-indigo-700 dark:text-indigo-300 cursor-pointer"
                      >
                        {u.canViewRestricted ? 'অনুমোদিত' : 'সীমাবদ্ধ'}
                      </button>
                    </td>
                    <td className="py-3 text-right">
                      {u.id !== user.id && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
                            loadAdminExtras();
                          }}
                          className="text-rose-600 text-xs font-bold cursor-pointer"
                        >
                          মুছুন
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SYSTEM SETTINGS */}
      {tab === 'settings' && settings && (
        <div className="momin-card rounded-2xl p-5 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-600" />
            <span>সিস্টেম সেটিংস (ফাইল-ভিত্তিক JSON কনফিগারেশন)</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block text-xs font-bold">
              সর্বোচ্চ আপলোড সীমা (MB)
              <input
                type="number"
                value={settings.maxUploadSizeMb}
                onChange={(e) => setSettings({ ...settings, maxUploadSizeMb: Number(e.target.value) })}
                className="mt-1 w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              />
            </label>
            <label className="block text-xs font-bold">
              চাঙ্ক সাইজ (MB)
              <input
                type="number"
                value={settings.chunkSizeMb}
                onChange={(e) => setSettings({ ...settings, chunkSizeMb: Number(e.target.value) })}
                className="mt-1 w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm"
              />
            </label>
          </div>
          <div className="space-y-2.5 text-sm">
            {[
              { key: 'allowPublicSearch', label: 'পাবলিক PDF অনুসন্ধান অনুমতি দিন' },
              { key: 'requireLoginForDownloads', label: 'PDF ডাউনলোডের জন্য লগইন বাধ্যতামূলক' },
              { key: 'aiVerificationEnabled', label: 'AI সারাংশ ও যাচাই সক্রিয় রাখুন' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings[item.key as keyof SystemSettings])}
                  onChange={(e) => setSettings({ ...settings, [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await apiFetch<{ settings: SystemSettings }>('/api/admin/settings', {
                method: 'PATCH',
                body: JSON.stringify(settings),
              });
              setSettings(res.settings);
              notify('ok', 'সেটিংস সংরক্ষিত হয়েছে।');
            }}
            className="momin-purple-btn px-6 py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer"
          >
            সেটিংস সংরক্ষণ করুন
          </button>
        </div>
      )}

      {/* TAB 5: BACKUP & RESTORE */}
      {tab === 'backups' && (
        <div className="momin-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-600" />
              <span>মেটাডেটা ও সেটিংস ব্যাকআপ ও রিস্টোর</span>
            </h2>
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/admin/backups', { method: 'POST' });
                notify('ok', 'নতুন JSON ব্যাকআপ তৈরি হয়েছে।');
                loadAdminExtras();
              }}
              className="momin-purple-btn px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
            >
              + ব্যাকআপ তৈরি করুন
            </button>
          </div>
          {backups.length === 0 ? (
            <p className="text-sm text-slate-500">এখনো কোনো ব্যাকআপ তৈরি হয়নি।</p>
          ) : (
            <div className="divide-y divide-blue-100 dark:divide-slate-800">
              {backups.map((b) => (
                <div key={b.name} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200">{b.name}</div>
                    <div className="text-xs text-slate-500">
                      {b.sizeFormatted} · {toBnNumber(b.pdfMetadataCount)} PDF · {formatBnDate(b.createdAt)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/admin/backups/restore', { method: 'POST', body: JSON.stringify({ name: b.name }) });
                        notify('ok', 'ব্যাকআপ রিস্টোর সম্পন্ন হয়েছে।');
                        onDataChanged();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                    >
                      রিস্টোর
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/backups/${encodeURIComponent(b.name)}`, { method: 'DELETE' });
                        loadAdminExtras();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                    >
                      মুছুন
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: SYSTEM & ERROR LOGS */}
      {tab === 'logs' && (
        <div className="momin-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-indigo-600" />
              <span>সিস্টেম ও ত্রুটি লগ</span>
            </h2>
            <button
              type="button"
              onClick={loadAdminExtras}
              className="text-xs font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              রিফ্রেশ
            </button>
          </div>
          <div className="rounded-xl bg-slate-950 text-slate-200 p-4 font-mono text-xs max-h-[420px] overflow-y-auto space-y-1.5">
            {logs.length === 0 ? (
              <div className="text-slate-400">No logs recorded yet.</div>
            ) : (
              logs.map((l, i) => (
                <div key={i} className="flex gap-2">
                  <span className="text-slate-500 shrink-0">{l.timestamp.slice(11, 19)}</span>
                  <span className={l.level === 'error' ? 'text-rose-400' : l.level === 'warn' ? 'text-amber-300' : 'text-emerald-400'}>
                    [{l.category}]
                  </span>
                  <span>{l.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
