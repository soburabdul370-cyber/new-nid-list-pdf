import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Filter,
  Loader2,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch, toBnNumber } from '../lib/api';
import type { GeoTree, PdfMetadata, SearchResponse } from '../types';

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  mode: string;
  onModeChange: (m: string) => void;
  district: string;
  upazila: string;
  union: string;
  village: string;
  pdfId: string;
  onGeoChange: (patch: { district?: string; upazila?: string; union?: string; village?: string; pdfId?: string }) => void;
  onExecuteSearch: (page?: number) => void;
  searchResult: SearchResponse | null;
  loading: boolean;
  error: string | null;
  geoTree: GeoTree;
  pdfs: PdfMetadata[];
  onOpenAdmin: () => void;
  aiEnabled: boolean;
}

export function SearchView({
  query,
  onQueryChange,
  mode,
  onModeChange,
  district,
  upazila,
  union,
  village,
  pdfId,
  onGeoChange,
  onExecuteSearch,
  searchResult,
  loading,
  error,
  geoTree,
  pdfs,
  onOpenAdmin,
  aiEnabled,
}: SearchViewProps) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<{
    summary: string;
    highlights: string[];
    disclaimer: string;
    modelUsed: string;
    matchedCount: number;
  } | null>(null);

  const selectedDistrictObj = geoTree.districts.find((d) => d.name === district);
  const selectedUpazilaObj = selectedDistrictObj?.upazilas.find((u) => u.name === upazila);
  const selectedUnionObj = selectedUpazilaObj?.unions.find((un) => un.name === union);

  const handleAiVerify = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiAnalysis(null);
    try {
      const res = await apiFetch<typeof aiAnalysis>('/api/ai/verify', {
        method: 'POST',
        body: JSON.stringify({ query, mode, district, upazila, language: 'bn' }),
      });
      setAiAnalysis(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI যাচাই করা সম্ভব হয়নি।');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search Console Card */}
      <div className="momin-card rounded-2xl p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Search className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              <span>AI স্মার্ট PDF অনুসন্ধান</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              প্রতিবার সম্পূর্ণ PDF না পড়ে সরাসরি সার্চ ইনডেক্স থেকে যাচাইযোগ্য ফলাফল
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-blue-100/70 dark:bg-slate-800/80">
            {[
              { id: 'name', label: 'নাম' },
              { id: 'id', label: 'আইডি' },
              { id: 'exact', label: 'হুবহু' },
              { id: 'partial', label: 'আংশিক' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onModeChange(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  mode === m.id
                    ? 'momin-tab-active text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onExecuteSearch(1);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4.5 h-4.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="নাম, আইডি, প্রতিষ্ঠান, গ্রাম বা বাংলা/ইংরেজি কীওয়ার্ড লিখুন..."
              className="w-full h-12 pl-11 pr-10 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="momin-purple-btn h-12 px-7 rounded-xl text-white font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-70"
          >
            {loading ? <Loader2 className="w-4.5 h-4.5 animate-spin" /> : <Search className="w-4.5 h-4.5" />}
            <span>তথ্য অনুসন্ধান</span>
          </button>
        </form>

        {/* Geographic & PDF Filter Strip */}
        <div className="mt-4 pt-4 border-t border-blue-100 dark:border-slate-800 grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <select
            value={district}
            onChange={(e) => onGeoChange({ district: e.target.value, upazila: '', union: '', village: '' })}
            className="h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">সকল জেলা</option>
            {geoTree.districts.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name} ({toBnNumber(d.count)})
              </option>
            ))}
          </select>

          <select
            value={upazila}
            onChange={(e) => onGeoChange({ upazila: e.target.value, union: '', village: '' })}
            disabled={!district}
            className="h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">সকল উপজেলা</option>
            {(selectedDistrictObj?.upazilas || []).map((u) => (
              <option key={u.name} value={u.name}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            value={union}
            onChange={(e) => onGeoChange({ union: e.target.value, village: '' })}
            disabled={!upazila}
            className="h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">সকল ইউনিয়ন</option>
            {(selectedUpazilaObj?.unions || []).map((un) => (
              <option key={un.name} value={un.name}>
                {un.name}
              </option>
            ))}
          </select>

          <select
            value={village}
            onChange={(e) => onGeoChange({ village: e.target.value })}
            disabled={!union}
            className="h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">সকল গ্রাম</option>
            {(selectedUnionObj?.villages || []).map((v) => (
              <option key={v.name} value={v.name}>
                {v.name}
              </option>
            ))}
          </select>

          <select
            value={pdfId}
            onChange={(e) => onGeoChange({ pdfId: e.target.value })}
            className="col-span-2 md:col-span-1 h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200/80 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">সকল অনুমোদিত PDF</option>
            {pdfs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fileName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search Meta Summary + AI Verify Trigger */}
      {searchResult && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="text-sm text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2">
            <span className="font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
              {toBnNumber(searchResult.total)} টি ফলাফল পাওয়া গেছে
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{toBnNumber(searchResult.elapsedMs)} ms</span>
            {searchResult.notice && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-amber-700 dark:text-amber-300 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{searchResult.notice}</span>
                </button>
              </>
            )}
          </div>

          {aiEnabled && searchResult.results.length > 0 && (
            <button
              type="button"
              onClick={handleAiVerify}
              disabled={aiLoading}
              className="px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 text-xs font-semibold flex items-center gap-2 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer disabled:opacity-60"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />}
              <span>AI সারাংশ ও যাচাই</span>
            </button>
          )}
        </div>
      )}

      {/* AI Verification Result Box */}
      {aiError && (
        <div className="momin-card rounded-2xl p-4 border-amber-300 dark:border-amber-700 text-sm text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{aiError}</span>
        </div>
      )}

      {aiAnalysis && (
        <div className="momin-card rounded-2xl p-5 border-indigo-300/80 dark:border-indigo-500/40 bg-gradient-to-br from-indigo-50/80 via-white to-purple-50/70 dark:from-indigo-950/60 dark:via-slate-900 dark:to-purple-950/40">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-sm font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
              <Bot className="w-4.5 h-4.5" />
              <span>AI যাচাইকৃত সারাংশ (শুধুমাত্র PDF ইনডেক্স ভিত্তিক)</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {toBnNumber(aiAnalysis.matchedCount)} টি রেকর্ড বিশ্লেষিত
            </span>
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{aiAnalysis.summary}</p>
          {aiAnalysis.highlights.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
              {aiAnalysis.highlights.map((h, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 pt-2.5 border-t border-indigo-200/60 dark:border-indigo-800/50 text-xs text-slate-600 dark:text-slate-400">
            {aiAnalysis.disclaimer}
          </p>
        </div>
      )}

      {/* Results List */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="momin-card rounded-2xl p-5 animate-pulse">
              <div className="h-5 w-1/3 bg-blue-100 dark:bg-slate-800 rounded mb-3" />
              <div className="h-4 w-2/3 bg-blue-50 dark:bg-slate-800/70 rounded" />
            </div>
          ))}
        </div>
      )}

      {!loading && searchResult && searchResult.results.length === 0 && (
        <div className="momin-card rounded-2xl p-10 text-center">
          <Filter className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-slate-800 dark:text-white">কোনো মিল পাওয়া যায়নি</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-md mx-auto">
            PDF-তে নেই এমন কোনো তথ্য অনুমান বা তৈরি করা হয় না। বানান পরিবর্তন করে অথবা এলাকা ফিল্টার শিথিল করে আবার চেষ্টা করুন।
          </p>
        </div>
      )}

      {!loading && searchResult && searchResult.results.length > 0 && (
        <div className="space-y-3">
          {searchResult.results.map((item) => {
            const loc = [item.district, item.upazila, item.union, item.village].filter(Boolean).join(', ');
            return (
              <div key={item.id} className="momin-card rounded-2xl p-4 md:p-5 hover:border-indigo-400/70 transition-colors">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span className="font-mono-num font-semibold text-indigo-700 dark:text-indigo-300">
                        {item.refCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        {item.pdfFileName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        পৃষ্ঠা {toBnNumber(item.pageNumber)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.recordType}</span>
                    </div>

                    <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {item.primaryName}
                    </h3>
                    {item.primaryNameEn && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.primaryNameEn}</div>
                    )}

                    {loc && (
                      <div className="mt-2 flex items-center gap-1.5 text-sm text-blue-800 dark:text-sky-300 font-medium">
                        <MapPin className="w-4 h-4 shrink-0" />
                        <span>{loc}</span>
                      </div>
                    )}

                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed break-words bg-blue-50/60 dark:bg-slate-900/70 rounded-xl px-3 py-2 border border-blue-100/80 dark:border-slate-800">
                      {item.rawText}
                    </p>
                  </div>

                  {/* Right meta column — zero static pill sandwiches */}
                  <div className="flex md:flex-col items-center md:items-end justify-between md:justify-start gap-2 shrink-0 md:min-w-[140px]">
                    <div className="text-right">
                      <div className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {toBnNumber(item.matchConfidence)}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.matchReason}</div>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        item.verificationStatus === 'duplicate_flagged'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {item.verificationStatus === 'duplicate_flagged' ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>সম্ভাব্য ডুপ্লিকেট</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>ইনডেক্স যাচাইকৃত</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          {searchResult.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={searchResult.page <= 1}
                onClick={() => onExecuteSearch(searchResult.page - 1)}
                className="px-3.5 py-2 rounded-xl momin-tile text-sm font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>পূর্ববর্তী</span>
              </button>
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                পৃষ্ঠা {toBnNumber(searchResult.page)} / {toBnNumber(searchResult.totalPages)}
              </span>
              <button
                type="button"
                disabled={searchResult.page >= searchResult.totalPages}
                onClick={() => onExecuteSearch(searchResult.page + 1)}
                className="px-3.5 py-2 rounded-xl momin-tile text-sm font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <span>পরবর্তী</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
