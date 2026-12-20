import { AlertTriangle, Building2, CheckCircle2, Home, Layers, MapPin, Search, Users } from 'lucide-react';
import { useState } from 'react';
import { toBnNumber } from '../lib/api';
import type { GeoTree, GeoVariant } from '../types';

interface GeoViewProps {
  geoTree: GeoTree;
  variants: GeoVariant[];
  onSearchArea: (area: { district?: string; upazila?: string; union?: string; village?: string }) => void;
}

export function GeoView({ geoTree, variants, onSearchArea }: GeoViewProps) {
  const [selectedDistrict, setSelectedDistrict] = useState<string>(geoTree.districts[0]?.name || '');
  const [selectedUpazila, setSelectedUpazila] = useState<string>('');

  const activeDistrict = geoTree.districts.find((d) => d.name === selectedDistrict) || geoTree.districts[0];
  const activeUpazila = activeDistrict?.upazilas.find((u) => u.name === selectedUpazila) || activeDistrict?.upazilas[0];

  const pendingVariants = variants.filter((v) => v.status === 'pending');

  return (
    <div className="space-y-5">
      <div className="momin-card rounded-2xl p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              <span>অঞ্চলভিত্তিক তালিকা (PDF থেকে স্বয়ংক্রিয়ভাবে তৈরি)</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              যে কোনো জেলা, উপজেলা, ইউনিয়ন বা গ্রামে ক্লিক করে সরাসরি সার্চ ইনডেক্স থেকে রেকর্ড দেখুন
            </p>
          </div>
          <div className="flex items-center gap-4 text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            <span>জেলা {toBnNumber(geoTree.totals.districts)}</span>
            <span aria-hidden="true">·</span>
            <span>উপজেলা {toBnNumber(geoTree.totals.upazilas)}</span>
            <span aria-hidden="true">·</span>
            <span>ইউনিয়ন {toBnNumber(geoTree.totals.unions)}</span>
            <span aria-hidden="true">·</span>
            <span>গ্রাম {toBnNumber(geoTree.totals.villages)}</span>
          </div>
        </div>

        {geoTree.districts.length === 0 ? (
          <div className="p-10 text-center text-slate-600 dark:text-slate-400">
            কোনো এলাকা তথ্য এখনো ইনডেক্স হয়নি। অ্যাডমিন প্যানেল থেকে PDF আপলোড করুন।
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Districts */}
            <div className="rounded-2xl border border-blue-200/70 dark:border-slate-700 overflow-hidden bg-white/70 dark:bg-slate-900/60">
              <div className="px-4 py-3 bg-blue-50/90 dark:bg-slate-800 border-b border-blue-100 dark:border-slate-700 font-bold text-sm flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-600" />
                <span>জেলা ({toBnNumber(geoTree.districts.length)})</span>
              </div>
              <div className="divide-y divide-blue-50 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {geoTree.districts.map((d) => {
                  const selected = activeDistrict?.name === d.name;
                  return (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => {
                        setSelectedDistrict(d.name);
                        setSelectedUpazila(d.upazilas[0]?.name || '');
                      }}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
                          : 'hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span className="font-semibold text-sm truncate">{d.name}</span>
                      <span className={`text-xs font-bold tabular-nums ${selected ? 'text-blue-100' : 'text-slate-500'}`}>
                        {toBnNumber(d.count)} রেকর্ড
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Upazilas */}
            <div className="rounded-2xl border border-blue-200/70 dark:border-slate-700 overflow-hidden bg-white/70 dark:bg-slate-900/60">
              <div className="px-4 py-3 bg-blue-50/90 dark:bg-slate-800 border-b border-blue-100 dark:border-slate-700 font-bold text-sm flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span>উপজেলা ({toBnNumber(activeDistrict?.upazilas.length || 0)})</span>
                </span>
                {activeDistrict && (
                  <button
                    type="button"
                    onClick={() => onSearchArea({ district: activeDistrict.name })}
                    className="text-xs text-indigo-700 dark:text-indigo-300 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3 h-3" /> খুঁজুন
                  </button>
                )}
              </div>
              <div className="divide-y divide-blue-50 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {(activeDistrict?.upazilas || []).map((u) => {
                  const selected = activeUpazila?.name === u.name;
                  return (
                    <button
                      key={u.name}
                      type="button"
                      onClick={() => setSelectedUpazila(u.name)}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'hover:bg-blue-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span className="font-semibold text-sm flex items-center gap-1.5 truncate">
                        <span>{u.name}</span>
                        {!u.verified && <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-amber-200' : 'text-amber-600'}`} />}
                      </span>
                      <span className={`text-xs font-bold tabular-nums ${selected ? 'text-indigo-100' : 'text-slate-500'}`}>
                        {toBnNumber(u.count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Unions & Villages */}
            <div className="rounded-2xl border border-blue-200/70 dark:border-slate-700 overflow-hidden bg-white/70 dark:bg-slate-900/60">
              <div className="px-4 py-3 bg-blue-50/90 dark:bg-slate-800 border-b border-blue-100 dark:border-slate-700 font-bold text-sm flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-600" />
                  <span>ইউনিয়ন ও গ্রাম</span>
                </span>
                {activeDistrict && activeUpazila && (
                  <button
                    type="button"
                    onClick={() => onSearchArea({ district: activeDistrict.name, upazila: activeUpazila.name })}
                    className="text-xs text-indigo-700 dark:text-indigo-300 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3 h-3" /> সব দেখুন
                  </button>
                )}
              </div>
              <div className="divide-y divide-blue-50 dark:divide-slate-800 max-h-[420px] overflow-y-auto p-2 space-y-2">
                {(activeUpazila?.unions || []).map((un) => (
                  <div key={un.name} className="rounded-xl p-3 bg-blue-50/50 dark:bg-slate-800/50">
                    <button
                      type="button"
                      onClick={() =>
                        onSearchArea({
                          district: activeDistrict?.name,
                          upazila: activeUpazila?.name,
                          union: un.name,
                        })
                      }
                      className="w-full text-left flex items-center justify-between font-bold text-sm text-slate-900 dark:text-white hover:text-indigo-700 cursor-pointer"
                    >
                      <span>{un.name}</span>
                      <span className="text-xs text-slate-500 tabular-nums">{toBnNumber(un.count)} রেকর্ড</span>
                    </button>
                    {un.villages.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {un.villages.map((v) => (
                          <button
                            key={v.name}
                            type="button"
                            onClick={() =>
                              onSearchArea({
                                district: activeDistrict?.name,
                                upazila: activeUpazila?.name,
                                union: un.name,
                                village: v.name,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 dark:text-sky-300 hover:underline cursor-pointer"
                          >
                            <Home className="w-3 h-3" />
                            <span>{v.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Flagged Spelling Variants */}
      <div className="momin-card rounded-2xl p-5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
          {pendingVariants.length > 0 ? (
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          )}
          <span>শনাক্তকৃত সম্ভাব্য বানান ভিন্নতা ({toBnNumber(pendingVariants.length)} টি যাচাই বাকি)</span>
        </h2>
        {variants.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            বর্তমানে কোনো এলাকার একাধিক বানান পাওয়া যায়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-blue-100 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2 pr-4">স্তর</th>
                  <th className="py-2 pr-4">মূল বানান</th>
                  <th className="py-2 pr-4">শনাক্তকৃত বানানসমূহ</th>
                  <th className="py-2 pr-4">মোট উপস্থিতি</th>
                  <th className="py-2">অবস্থা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-50 dark:divide-slate-800">
                {variants.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-4 font-semibold capitalize">{v.level}</td>
                    <td className="py-2.5 pr-4 font-bold text-indigo-700 dark:text-indigo-300">{v.canonical}</td>
                    <td className="py-2.5 pr-4">{v.variants.join(' / ')}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{toBnNumber(v.occurrences)}</td>
                    <td className="py-2.5 font-semibold">
                      {v.status === 'pending' ? (
                        <span className="text-amber-700 dark:text-amber-400">অ্যাডমিন যাচাই প্রয়োজন</span>
                      ) : v.status === 'merged' ? (
                        <span className="text-emerald-700 dark:text-emerald-400">একীভূত</span>
                      ) : (
                        <span className="text-slate-600 dark:text-slate-400">আলাদা রাখা হয়েছে</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
