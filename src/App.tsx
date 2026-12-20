import {
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminPanel, type AdminTab } from './components/AdminPanel';
import { GeoView } from './components/GeoView';
import { HelpPackageView } from './components/HelpPackageView';
import { HomeView } from './components/HomeView';
import { Navbar, type AppView } from './components/Navbar';
import { ReportsView } from './components/ReportsView';
import { SearchView } from './components/SearchView';
import { apiFetch, formatBnDate, toBnNumber } from './lib/api';
import type {
  AuthUser,
  GeoTree,
  GeoVariant,
  PdfMetadata,
  SearchHistoryItem,
  SearchResponse,
  SystemStatus,
} from './types';

const EMPTY_GEO: GeoTree = {
  districts: [],
  totals: { districts: 0, upazilas: 0, unions: 0, villages: 0 },
};

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('home');
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('pdfs');
  const [user, setUser] = useState<AuthUser | null>(null);

  // Core data state
  const [pdfs, setPdfs] = useState<PdfMetadata[]>([]);
  const [geoTree, setGeoTree] = useState<GeoTree>(EMPTY_GEO);
  const [variants, setVariants] = useState<GeoVariant[]>([]);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [status, setStatus] = useState<SystemStatus | null>(null);

  // Search state
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('name');
  const [district, setDistrict] = useState('');
  const [upazila, setUpazila] = useState('');
  const [union, setUnion] = useState('');
  const [village, setVillage] = useState('');
  const [pdfId, setPdfId] = useState('');
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const refreshCoreData = useCallback(async () => {
    try {
      const [pRes, gRes, vRes, hRes, sRes] = await Promise.all([
        apiFetch<{ pdfs: PdfMetadata[] }>('/api/pdfs'),
        apiFetch<GeoTree>('/api/geo'),
        apiFetch<{ variants: GeoVariant[] }>('/api/geo/variants'),
        apiFetch<{ history: SearchHistoryItem[] }>('/api/search/history'),
        apiFetch<SystemStatus>('/api/system/status'),
      ]);
      setPdfs(pRes.pdfs || []);
      setGeoTree(gRes || EMPTY_GEO);
      setVariants(vRes.variants || []);
      setHistory(hRes.history || []);
      setStatus(sRes);
    } catch {
      // keep previous state on transient network error
    }
  }, []);

  useEffect(() => {
    refreshCoreData();
  }, [refreshCoreData]);

  const executeSearch = useCallback(
    async (opts?: {
      page?: number;
      overrideQuery?: string;
      overrideGeo?: { district?: string; upazila?: string; union?: string; village?: string; pdfId?: string };
    }) => {
      const q = opts?.overrideQuery !== undefined ? opts.overrideQuery : query;
      const d = opts?.overrideGeo?.district !== undefined ? opts.overrideGeo.district : district;
      const u = opts?.overrideGeo?.upazila !== undefined ? opts.overrideGeo.upazila : upazila;
      const un = opts?.overrideGeo?.union !== undefined ? opts.overrideGeo.union : union;
      const v = opts?.overrideGeo?.village !== undefined ? opts.overrideGeo.village : village;
      const p = opts?.overrideGeo?.pdfId !== undefined ? opts.overrideGeo.pdfId : pdfId;

      setSearchLoading(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        params.set('mode', mode);
        if (d) params.set('district', d);
        if (u) params.set('upazila', u);
        if (un) params.set('union', un);
        if (v) params.set('village', v);
        if (p) params.set('pdfId', p);
        params.set('page', String(opts?.page || 1));
        params.set('limit', '20');

        const res = await apiFetch<SearchResponse>(`/api/search?${params.toString()}`);
        setSearchResult(res);
        // Refresh history list silently
        apiFetch<{ history: SearchHistoryItem[] }>('/api/search/history')
          .then((h) => setHistory(h.history || []))
          .catch(() => {});
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'অনুসন্ধানে সমস্যা হয়েছে।');
      } finally {
        setSearchLoading(false);
      }
    },
    [query, mode, district, upazila, union, village, pdfId]
  );

  const handleHomeSearchSubmit = (overrideQuery?: string) => {
    setActiveView('search');
    executeSearch({ page: 1, overrideQuery });
  };

  const handleAreaSearch = (area: { district?: string; upazila?: string; union?: string; village?: string }) => {
    setDistrict(area.district || '');
    setUpazila(area.upazila || '');
    setUnion(area.union || '');
    setVillage(area.village || '');
    setQuery('');
    setActiveView('search');
    executeSearch({ page: 1, overrideQuery: '', overrideGeo: area });
  };

  const handleOpenUpload = () => {
    setAdminInitialTab('pdfs');
    setActiveView('admin');
  };

  const handleGeoChange = (patch: {
    district?: string;
    upazila?: string;
    union?: string;
    village?: string;
    pdfId?: string;
  }) => {
    if (patch.district !== undefined) setDistrict(patch.district);
    if (patch.upazila !== undefined) setUpazila(patch.upazila);
    if (patch.union !== undefined) setUnion(patch.union);
    if (patch.village !== undefined) setVillage(patch.village);
    if (patch.pdfId !== undefined) setPdfId(patch.pdfId);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        activeView={activeView}
        onNavigate={(v) => setActiveView(v)}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        user={user}
      />

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-3.5 sm:px-5 pt-4 pb-24 md:pb-8">
        {activeView === 'home' && (
          <HomeView
            query={query}
            onQueryChange={setQuery}
            mode={mode}
            onModeChange={setMode}
            district={district}
            upazila={upazila}
            union={union}
            village={village}
            onGeoChange={handleGeoChange}
            onSearchSubmit={handleHomeSearchSubmit}
            onNavigate={(v) => setActiveView(v)}
            onOpenUpload={handleOpenUpload}
            latestPdf={pdfs[0] || null}
            geoTree={geoTree}
            history={history}
            status={status}
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
          />
        )}

        {activeView === 'search' && (
          <SearchView
            query={query}
            onQueryChange={setQuery}
            mode={mode}
            onModeChange={setMode}
            district={district}
            upazila={upazila}
            union={union}
            village={village}
            pdfId={pdfId}
            onGeoChange={handleGeoChange}
            onExecuteSearch={(page) => executeSearch({ page })}
            searchResult={searchResult}
            loading={searchLoading}
            error={searchError}
            geoTree={geoTree}
            pdfs={pdfs}
            onOpenAdmin={() => setActiveView('admin')}
            aiEnabled={Boolean(status?.aiConfigured)}
          />
        )}

        {activeView === 'pdfs' && (
          <div className="space-y-5">
            <div className="momin-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-6 h-6 text-rose-500" />
                  <span>PDF লাইব্রেরি ও ইনডেক্স তথ্য</span>
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  অনুমোদিত PDF ফাইলসমূহ এবং স্বয়ংক্রিয়ভাবে তৈরি সার্চ ইনডেক্সের অবস্থা
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenUpload}
                className="momin-purple-btn text-white px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <UploadCloud className="w-4.5 h-4.5" />
                <span>PDF আপলোড করুন</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pdfs.length === 0 ? (
                <div className="md:col-span-2 momin-card rounded-2xl p-10 text-center text-slate-600 dark:text-slate-400">
                  কোনো পাবলিক PDF পাওয়া যায়নি। অ্যাডমিন প্যানেল থেকে লগইন করে PDF আপলোড করুন।
                </div>
              ) : (
                pdfs.map((p) => (
                  <div key={p.id} className="momin-card rounded-2xl p-5 flex gap-4">
                    <div className="w-16 h-20 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex flex-col items-center justify-center shrink-0 shadow-md">
                      <FileText className="w-7 h-7" />
                      <span className="text-[11px] font-bold">PDF</span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-slate-900 dark:text-white truncate">{p.title}</h3>
                        <span
                          className={`text-[11px] font-bold shrink-0 flex items-center gap-1 ${
                            p.visibility === 'public' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {p.visibility === 'restricted' && <Lock className="w-3 h-3" />}
                          {p.visibility === 'public' ? 'Public' : 'Restricted'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {p.fileName} · {p.sizeFormatted} · {toBnNumber(p.pageCount)} পৃষ্ঠা · {toBnNumber(p.recordCount)} রেকর্ড
                      </div>
                      <div className="text-xs text-slate-500">আপলোড: {formatBnDate(p.uploadedAt)}</div>
                      {p.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                          {p.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>বিশ্লেষণ সম্পন্ন ({toBnNumber(p.progress)}%)</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPdfId(p.id);
                            setActiveView('search');
                            executeSearch({ page: 1, overrideGeo: { pdfId: p.id } });
                          }}
                          className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Search className="w-3.5 h-3.5" />
                          <span>এই PDF-এ খুঁজুন</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeView === 'geo' && (
          <GeoView geoTree={geoTree} variants={variants} onSearchArea={handleAreaSearch} />
        )}

        {activeView === 'reports' && <ReportsView />}

        {activeView === 'history' && (
          <div className="momin-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                <span>সাম্প্রতিক অনুসন্ধান ইতিহাস</span>
              </h1>
              {user && (user.role === 'super_admin' || user.role === 'admin') && history.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/search/history', { method: 'DELETE' });
                    setHistory([]);
                  }}
                  className="text-xs font-bold text-rose-600 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> ইতিহাস মুছুন
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="text-sm text-slate-500">এখনো কোনো অনুসন্ধান ইতিহাস নেই।</p>
            ) : (
              <div className="divide-y divide-blue-100 dark:divide-slate-800">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setQuery(item.query);
                      setActiveView('search');
                      executeSearch({ page: 1, overrideQuery: item.query });
                    }}
                    className="w-full py-3 px-2 rounded-lg hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">{item.query}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {toBnNumber(item.resultCount)} টি ফলাফল · {item.mode}
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 whitespace-nowrap">{item.relativeTime || 'সম্প্রতি'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeView === 'help' && <HelpPackageView />}

        {activeView === 'admin' && (
          <AdminPanel
            user={user}
            onUserChange={setUser}
            pdfs={pdfs}
            geoTree={geoTree}
            variants={variants}
            onDataChanged={refreshCoreData}
            initialTab={adminInitialTab}
          />
        )}
      </main>

      {/* Dark Navy Footer — faithfully matches reference bottom bar */}
      <footer className="hidden md:block bg-gradient-to-r from-[#071952] via-[#0c2374] to-[#141e61] text-white border-t border-white/10">
        <div className="max-w-[1380px] mx-auto px-5 h-12 flex items-center justify-between gap-4 text-[13px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/momin-avatar.png"
              alt="MOMIN PDF SEARCH"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover ring-1 ring-cyan-400/70 shrink-0"
            />
            <span className="font-bold truncate">MOMIN PDF SEARCH</span>
            <span className="text-blue-200/80 hidden lg:inline">— AI Powered PDF Search System</span>
          </div>
          <div className="flex items-center gap-5 text-blue-100/85 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('help')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              cPanel ZIP ও Android Source
            </button>
            <span>© 2026 MOMIN PDF SEARCH. All Rights Reserved.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
