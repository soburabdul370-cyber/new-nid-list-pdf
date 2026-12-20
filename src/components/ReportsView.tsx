import { AlertTriangle, BarChart3, Clock, FileText, MapPin, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, toBnNumber } from '../lib/api';

interface OverviewReport {
  totals: {
    pdfs: number;
    pages: number;
    records: number;
    duplicates: number;
    variantsPending: number;
    searchesLogged: number;
  };
  byDistrict: Array<{ name: string; count: number; upazilas: number; verified: boolean }>;
  byPdf: Array<{
    id: string;
    title: string;
    fileName: string;
    sizeFormatted: string;
    pages: number;
    records: number;
    duplicates: number;
    status: string;
    visibility: string;
  }>;
  recentSearches: Array<{ id: string; query: string; resultCount: number; relativeTime: string }>;
}

export function ReportsView() {
  const [data, setData] = useState<OverviewReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<OverviewReport>('/api/reports/overview')
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load reports'));
  }, []);

  if (error) {
    return (
      <div className="momin-card rounded-2xl p-6 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
        <AlertTriangle className="w-4 h-4" /> {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="momin-card rounded-2xl p-8 text-center text-sm text-slate-600 dark:text-slate-400">
        রিপোর্ট লোড হচ্ছে...
      </div>
    );
  }

  const maxDist = Math.max(1, ...data.byDistrict.map((d) => d.count));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'মোট PDF', val: data.totals.pdfs, icon: FileText, color: 'text-rose-600' },
          { label: 'মোট পৃষ্ঠা', val: data.totals.pages, icon: BarChart3, color: 'text-blue-600' },
          { label: 'মোট রেকর্ড', val: data.totals.records, icon: Search, color: 'text-indigo-600' },
          { label: 'সম্ভাব্য ডুপ্লিকেট', val: data.totals.duplicates, icon: AlertTriangle, color: 'text-amber-600' },
          { label: 'বানান যাচাই বাকি', val: data.totals.variantsPending, icon: MapPin, color: 'text-purple-600' },
          { label: 'লগকৃত সার্চ', val: data.totals.searchesLogged, icon: Clock, color: 'text-emerald-600' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="momin-card rounded-2xl p-4">
              <Icon className={`w-5 h-5 ${kpi.color} mb-2`} />
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">{kpi.label}</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {toBnNumber(kpi.val)}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 momin-card rounded-2xl p-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-indigo-600" />
            <span>জেলা ভিত্তিক রেকর্ড বণ্টন</span>
          </h2>
          {data.byDistrict.length === 0 ? (
            <p className="text-sm text-slate-500">এখনো কোনো জেলা তথ্য ইনডেক্স হয়নি।</p>
          ) : (
            <div className="space-y-3">
              {data.byDistrict.map((d) => {
                const widthPct = Math.max(4, Math.round((d.count / maxDist) * 100));
                return (
                  <div key={d.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{d.name}</span>
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                        {toBnNumber(d.count)} রেকর্ড · {toBnNumber(d.upazilas)} উপজেলা
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-purple-600 transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 momin-card rounded-2xl p-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-rose-500" />
            <span>PDF ভিত্তিক পরিসংখ্যান</span>
          </h2>
          <div className="divide-y divide-blue-100 dark:divide-slate-800">
            {data.byPdf.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">{p.fileName}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {p.sizeFormatted} · {toBnNumber(p.pages)} পৃষ্ঠা · {p.visibility === 'public' ? 'Public' : 'Restricted'}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-sm text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {toBnNumber(p.records)} রেকর্ড
                  </div>
                  {p.duplicates > 0 && (
                    <div className="text-[11px] text-amber-600 tabular-nums">
                      {toBnNumber(p.duplicates)} ডুপ্লিকেট
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
