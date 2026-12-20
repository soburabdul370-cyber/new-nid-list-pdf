import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudUpload,
  Database,
  FileText,
  Home,
  Layers,
  MapPin,
  Mic,
  MicOff,
  Search,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  User,
  Users,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, formatBnDate, toBnNumber } from '../lib/api';
import type { GeoTree, PdfMetadata, SearchHistoryItem, SystemStatus } from '../types';
import type { AppView } from './Navbar';

interface HomeViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  mode: string;
  onModeChange: (m: string) => void;
  district: string;
  upazila: string;
  union: string;
  village: string;
  onGeoChange: (patch: { district?: string; upazila?: string; union?: string; village?: string }) => void;
  onSearchSubmit: (overrideQuery?: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenUpload: () => void;
  latestPdf: PdfMetadata | null;
  geoTree: GeoTree;
  history: SearchHistoryItem[];
  status: SystemStatus | null;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function HomeView({
  query,
  onQueryChange,
  mode,
  onModeChange,
  district,
  upazila,
  union,
  village,
  onGeoChange,
  onSearchSubmit,
  onNavigate,
  onOpenUpload,
  latestPdf,
  geoTree,
  history,
  status,
}: HomeViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const selectedDistrictObj = geoTree.districts.find((d) => d.name === district);
  const selectedUpazilaObj = selectedDistrictObj?.upazilas.find((u) => u.name === upazila);
  const selectedUnionObj = selectedUpazilaObj?.unions.find((un) => un.name === union);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ suggestions: string[] }>(
          `/api/search/suggestions?q=${encodeURIComponent(trimmed)}`
        );
        setSuggestions(res.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNote('এই ব্রাউজারে ভয়েস সার্চ সমর্থিত নয়। অনুগ্রহ করে টাইপ করে অনুসন্ধান করুন।');
      setTimeout(() => setVoiceNote(null), 4000);
      return;
    }

    try {
      const recognition = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      recognition.lang = 'bn-BD';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setListening(true);
      setVoiceNote('বলুন... (বাংলা বা ইংরেজি)');
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          onQueryChange(transcript);
          setVoiceNote(null);
          onSearchSubmit(transcript);
        }
      };
      recognition.onerror = () => {
        setVoiceNote('ভয়েস শনাক্ত করা যায়নি। আবার চেষ্টা করুন।');
        setTimeout(() => setVoiceNote(null), 3000);
      };
      recognition.onend = () => setListening(false);
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const readiness = status?.readinessPercent ?? 100;
  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - readiness / 100);

  return (
    <div className="space-y-4 md:space-y-5">
      {/* ================================================================
          MOBILE HERO & APP LAYOUT (Matches Left Phone Mockup in Reference)
         ================================================================ */}
      <div className="md:hidden space-y-4">
        <div className="momin-mobile-header rounded-3xl p-5 text-white shadow-xl shadow-indigo-950/25 overflow-hidden relative">
          <div className="absolute inset-0 momin-circuit-overlay opacity-40 pointer-events-none" />
          <div className="relative z-10 flex items-center gap-4">
            <div className="w-[84px] h-[84px] rounded-full overflow-hidden avatar-glow-ring shrink-0 bg-blue-900">
              <img
                src="/assets/momin-avatar.png"
                alt="MOMIN PDF SEARCH"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display font-extrabold text-[22px] leading-tight tracking-tight">
                MOMIN
              </div>
              <div className="font-display font-extrabold text-[20px] leading-tight bg-gradient-to-r from-fuchsia-300 via-sky-200 to-emerald-300 bg-clip-text text-transparent">
                PDF SEARCH
              </div>
              <div className="text-[11.5px] text-sky-100/90 mt-1">AI Powered PDF Smart Search</div>
            </div>
          </div>

          {/* 4 Quick Icon Tiles inside Mobile Header */}
          <div className="relative z-10 grid grid-cols-4 gap-2 mt-5">
            {[
              { label: 'তথ্য অনুসন্ধান', icon: Search, color: 'text-blue-600', action: () => inputRef.current?.focus() },
              { label: 'PDF ব্যবস্থাপনা', icon: FileText, color: 'text-rose-500', action: () => onNavigate('pdfs') },
              { label: 'অঞ্চলভিত্তিক তালিকা', icon: Layers, color: 'text-indigo-600', action: () => onNavigate('geo') },
              { label: 'রিপোর্ট', icon: BarChart3, color: 'text-violet-600', action: () => onNavigate('reports') },
            ].map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.label}
                  type="button"
                  onClick={tile.action}
                  className="bg-white/95 rounded-2xl py-2.5 px-1 flex flex-col items-center gap-1 shadow-md cursor-pointer active:scale-95 transition-transform"
                >
                  <Icon className={`w-6 h-6 ${tile.color}`} />
                  <span className="text-[10px] font-bold text-slate-800 text-center leading-tight">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile Search Card */}
        <div className="momin-card rounded-3xl p-4 space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-blue-100/80 dark:bg-slate-800">
            {[
              { id: 'name', label: 'নাম দিয়ে' },
              { id: 'id', label: 'আইডি দিয়ে' },
              { id: 'advanced', label: 'একাধিক শর্ত' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onModeChange(t.id)}
                className={`py-2 rounded-xl text-[12px] font-bold transition-all cursor-pointer ${
                  mode === t.id ? 'momin-tab-active text-white' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchSubmit();
            }}
            className="space-y-2.5"
          >
            <div className="relative">
              <User className="w-4.5 h-4.5 text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="ব্যক্তির বা প্রতিষ্ঠানের নাম লিখুন..."
                className="w-full h-11 pl-10 pr-10 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleVoiceInput}
                aria-label="Voice search"
                className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                  listening ? 'text-rose-500' : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {listening ? <MicOff className="w-4.5 h-4.5" /> : <Mic className="w-4.5 h-4.5" />}
              </button>
            </div>
            <button
              type="submit"
              className="momin-purple-btn w-full h-11 rounded-2xl text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>অনুসন্ধান করুন</span>
            </button>
          </form>
        </div>

        {/* Mobile Geographic Selector Card */}
        <div className="momin-card rounded-3xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-[15px] text-slate-900 dark:text-white mb-1">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <span>অঞ্চল নির্বাচন করুন</span>
          </div>
          {[
            {
              value: district,
              placeholder: 'জেলা নির্বাচন',
              options: geoTree.districts.map((d) => d.name),
              onChange: (v: string) => onGeoChange({ district: v, upazila: '', union: '', village: '' }),
            },
            {
              value: upazila,
              placeholder: 'উপজেলা নির্বাচন',
              options: (selectedDistrictObj?.upazilas || []).map((u) => u.name),
              onChange: (v: string) => onGeoChange({ upazila: v, union: '', village: '' }),
            },
            {
              value: union,
              placeholder: 'ইউনিয়ন নির্বাচন',
              options: (selectedUpazilaObj?.unions || []).map((u) => u.name),
              onChange: (v: string) => onGeoChange({ union: v, village: '' }),
            },
            {
              value: village,
              placeholder: 'গ্রাম নির্বাচন',
              options: (selectedUnionObj?.villages || []).map((v) => v.name),
              onChange: (v: string) => onGeoChange({ village: v }),
            },
          ].map((sel) => (
            <div key={sel.placeholder} className="relative">
              <select
                value={sel.value}
                onChange={(e) => sel.onChange(e.target.value)}
                className="w-full h-10 pl-3.5 pr-9 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 appearance-none"
              >
                <option value="">{sel.placeholder}</option>
                {sel.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          ))}
        </div>

        {/* Mobile 3 KPI Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="momin-tile rounded-2xl p-3 text-center">
            <FileText className="w-6 h-6 text-rose-500 mx-auto mb-1" />
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">মোট PDF</div>
            <div className="text-[16px] font-extrabold text-slate-900 dark:text-white tabular-nums">
              {toBnNumber(status?.totalPdfs ?? 0)} টি
            </div>
          </div>
          <div className="momin-tile rounded-2xl p-3 text-center">
            <Users className="w-6 h-6 text-blue-600 mx-auto mb-1" />
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">মোট রেকর্ড</div>
            <div className="text-[16px] font-extrabold text-slate-900 dark:text-white tabular-nums">
              {toBnNumber(status?.totalRecords ?? 0)}
            </div>
          </div>
          <div className="momin-tile rounded-2xl p-3 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1" />
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">বিশ্লেষিত</div>
            <div className="text-[16px] font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {toBnNumber(status?.processedPercent ?? 100)}%
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================
          DESKTOP HERO BANNER (Faithful Mirror of Right Side of Reference)
         ================================================================ */}
      <section className="hidden md:block momin-hero-bg rounded-[22px] p-6 lg:px-8 lg:py-6 text-white shadow-xl shadow-indigo-950/20 relative overflow-hidden">
        <div className="absolute inset-0 momin-circuit-overlay opacity-45 pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-px momin-shimmer pointer-events-none" />

        <div className="relative z-10 grid grid-cols-12 gap-5 items-center">
          {/* Left Headline + 4 Green Checkmarks */}
          <div className="col-span-12 lg:col-span-5 space-y-3">
            <h1 className="text-[30px] lg:text-[35px] font-extrabold leading-[1.18] tracking-tight">
              <span className="text-white block">বড় PDF ফাইল থেকে</span>
              <span className="bg-gradient-to-r from-amber-300 via-yellow-200 to-lime-200 bg-clip-text text-transparent block mt-0.5">
                তাৎক্ষণিক তথ্য অনুসন্ধান
              </span>
            </h1>

            <ul className="space-y-1.5 text-[14.5px] font-medium text-blue-50/95 pt-1">
              {[
                'কোনো ডাটাবেজ ছাড়াই কাজ করে',
                'AI দিয়ে PDF বিশ্লেষণ',
                'নাম অনুযায়ী সঠিক তথ্য',
                'জেলা-উপজেলা-ইউনিয়ন-গ্রাম স্বয়ংক্রিয় তৈরি',
              ].map((line) => (
                <li key={line} className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Center Glowing Portrait + 3D PDF/AI Graphic */}
          <div className="col-span-12 lg:col-span-5 flex items-center justify-center gap-3 lg:gap-4">
            <div className="w-[148px] h-[148px] lg:w-[172px] lg:h-[172px] rounded-full overflow-hidden avatar-glow-ring shrink-0 bg-blue-950">
              <img
                src="/assets/momin-avatar.png"
                alt="MOMIN Profile"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="w-[185px] lg:w-[218px] shrink-0 animate-momin-float rounded-2xl overflow-hidden shadow-2xl shadow-cyan-500/20">
              <img
                src="/assets/hero-ai-pdf.png"
                alt="AI PDF Search Engine"
                referrerPolicy="no-referrer"
                className="w-full h-auto object-contain block"
              />
            </div>
          </div>

          {/* Right 4 Translucent Feature Glass Tiles */}
          <div className="col-span-12 lg:col-span-2 grid grid-cols-2 lg:grid-cols-1 gap-2.5">
            {[
              { icon: Database, label: 'Database ছাড়া' },
              { icon: Zap, label: 'AI Powered' },
              { icon: ShieldCheck, label: 'নির্ভুল ও দ্রুত' },
              { icon: CloudUpload, label: '২০০MB – ১GB PDF সাপোর্ট' },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.label}
                  className="rounded-xl px-3 py-2 bg-white/12 border border-white/25 backdrop-blur-md flex items-center gap-2.5 shadow-sm hover:bg-white/18 transition-colors"
                >
                  <Icon className="w-4.5 h-4.5 text-sky-200 shrink-0" />
                  <span className="text-[12.5px] font-bold text-white leading-tight">{feat.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================
          DESKTOP ROUNDED SEARCH BAR CARD
         ================================================================ */}
      <section className="hidden md:block momin-card rounded-[20px] p-4 lg:p-5 relative z-20">
        {/* 3-Tab Gradient Switcher */}
        <div className="grid grid-cols-3 rounded-2xl bg-blue-100/75 dark:bg-slate-800/90 p-1 mb-3.5">
          {[
            { id: 'name', label: 'ব্যক্তির নাম দিয়ে অনুসন্ধান' },
            { id: 'id', label: 'আইডি / রেফারেন্স নম্বর দিয়ে' },
            { id: 'advanced', label: 'উন্নত অনুসন্ধান' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onModeChange(tab.id)}
              className={`h-10 rounded-xl text-[14px] font-bold transition-all cursor-pointer whitespace-nowrap px-3 ${
                mode === tab.id
                  ? 'momin-tab-active text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Input + Button */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setShowSuggestions(false);
            onSearchSubmit();
          }}
          className="flex gap-3 relative"
        >
          <div className="relative flex-1">
            <User className="w-5 h-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => {
                onQueryChange(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder={
                mode === 'id'
                  ? 'এখানে আইডি বা রেফারেন্স নম্বর লিখুন (যেমন: PUB-1010)...'
                  : 'এখানে নাম, প্রতিষ্ঠান বা এলাকার নাম লিখুন (যেমন: পঞ্চগড়, তেঁতুলিয়া)...'
              }
              className="w-full h-[50px] pl-12 pr-12 rounded-2xl bg-white dark:bg-slate-900 border border-blue-300/80 dark:border-slate-700 text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 shadow-inner focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={handleVoiceInput}
              title="ভয়েস সার্চ"
              aria-label="Voice search"
              className={`absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors cursor-pointer ${
                listening
                  ? 'text-rose-500 bg-rose-50 dark:bg-rose-950/60'
                  : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800'
              }`}
            >
              {listening ? <MicOff className="w-4.5 h-4.5" /> : <Mic className="w-4.5 h-4.5" />}
            </button>

            {/* Live Autocomplete Suggestions */}
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-[56px] z-30 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 shadow-xl overflow-hidden">
                {suggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onMouseDown={() => {
                      onQueryChange(sug);
                      setShowSuggestions(false);
                      onSearchSubmit(sug);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{sug}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="momin-purple-btn h-[50px] px-8 rounded-2xl text-white text-[15px] font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
          >
            <Search className="w-5 h-5" />
            <span>তথ্য অনুসন্ধান</span>
          </button>
        </form>

        {voiceNote && (
          <div className="mt-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" />
            <span>{voiceNote}</span>
          </div>
        )}

        {/* Expandable Advanced Geo Search Strip */}
        {mode === 'advanced' && (
          <div className="mt-3.5 pt-3.5 border-t border-blue-100 dark:border-slate-800 grid grid-cols-4 gap-3">
            {[
              {
                label: 'জেলা',
                value: district,
                options: geoTree.districts.map((d) => d.name),
                onChange: (v: string) => onGeoChange({ district: v, upazila: '', union: '', village: '' }),
              },
              {
                label: 'উপজেলা',
                value: upazila,
                options: (selectedDistrictObj?.upazilas || []).map((u) => u.name),
                onChange: (v: string) => onGeoChange({ upazila: v, union: '', village: '' }),
              },
              {
                label: 'ইউনিয়ন',
                value: union,
                options: (selectedUpazilaObj?.unions || []).map((u) => u.name),
                onChange: (v: string) => onGeoChange({ union: v, village: '' }),
              },
              {
                label: 'গ্রাম',
                value: village,
                options: (selectedUnionObj?.villages || []).map((v) => v.name),
                onChange: (v: string) => onGeoChange({ village: v }),
              },
            ].map((item) => (
              <select
                key={item.label}
                value={item.value}
                onChange={(e) => item.onChange(e.target.value)}
                className="h-10 px-3 rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200"
              >
                <option value="">সকল {item.label}</option>
                {item.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}
      </section>

      {/* ================================================================
          4 QUICK ACTION CARDS ROW (Desktop)
         ================================================================ */}
      <section className="hidden md:grid grid-cols-4 gap-4">
        {[
          {
            title: 'PDF আপলোড করুন',
            sub: '(স্বয়ংক্রিয় বিশ্লেষণ)',
            icon: UploadCloud,
            iconColor: 'text-purple-600 dark:text-purple-400',
            onClick: onOpenUpload,
          },
          {
            title: 'অঞ্চল তালিকা',
            sub: '(জেলা-উপজেলা-ইউনিয়ন-গ্রাম)',
            icon: Layers,
            iconColor: 'text-indigo-600 dark:text-indigo-400',
            onClick: () => onNavigate('geo'),
          },
          {
            title: 'দ্রুত অনুসন্ধান',
            sub: '(নাম / আইডি / অন্যান্য)',
            icon: Users,
            iconColor: 'text-violet-600 dark:text-violet-400',
            onClick: () => {
              onNavigate('search');
            },
          },
          {
            title: 'রিপোর্ট ও পরিসংখ্যান',
            sub: '(মোট রেকর্ড, এলাকা ভিত্তিক)',
            icon: BarChart3,
            iconColor: 'text-blue-600 dark:text-blue-400',
            onClick: () => onNavigate('reports'),
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className="momin-tile rounded-[18px] px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer"
            >
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <Icon className={`w-6 h-6 ${card.iconColor}`} />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-[14.5px] text-slate-900 dark:text-white truncate">
                  {card.title}
                </div>
                <div className="text-[12px] text-slate-600 dark:text-slate-400 truncate">{card.sub}</div>
              </div>
            </button>
          );
        })}
      </section>

      {/* ================================================================
          MID 2-COLUMN ROW: LATEST PDF & AUTO GEO LIST
         ================================================================ */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Latest Uploaded PDF */}
        <div className="lg:col-span-6 momin-card rounded-[20px] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h2 className="font-bold text-[16.5px] text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-700 dark:text-sky-400" />
              <span>সর্বশেষ আপলোডকৃত PDF</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('pdfs')}
              className="momin-purple-btn text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg cursor-pointer whitespace-nowrap"
            >
              দেখুন সব
            </button>
          </div>

          {latestPdf ? (
            <button
              type="button"
              onClick={() => onNavigate('pdfs')}
              className="w-full text-left rounded-2xl p-4 bg-gradient-to-r from-blue-50/90 to-indigo-50/70 dark:from-slate-800/80 dark:to-indigo-950/50 border border-blue-200/70 dark:border-slate-700/80 flex items-center gap-4 hover:border-indigo-400 transition-colors cursor-pointer"
            >
              <div className="w-16 h-20 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex flex-col items-center justify-center shadow-lg shadow-rose-500/25 shrink-0">
                <FileText className="w-7 h-7" />
                <span className="text-[11px] font-extrabold tracking-wide mt-0.5">PDF</span>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-bold text-[16px] text-slate-900 dark:text-white truncate">
                  {latestPdf.fileName}
                </div>
                <div className="text-[12.5px] text-slate-600 dark:text-slate-300 tabular-nums">
                  আকার: {latestPdf.sizeFormatted} · {toBnNumber(latestPdf.pageCount)} পৃষ্ঠা ·{' '}
                  {toBnNumber(latestPdf.recordCount)} রেকর্ড
                </div>
                <div className="text-[12px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>আপলোড: {formatBnDate(latestPdf.uploadedAt)}</span>
                </div>
                <div className="text-[12.5px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 pt-0.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {latestPdf.status === 'completed'
                      ? `বিশ্লেষণ সম্পন্ন (${toBnNumber(latestPdf.progress)}%)`
                      : latestPdf.status === 'processing'
                        ? `বিশ্লেষণ চলছে (${toBnNumber(latestPdf.progress)}%)`
                        : 'প্রসেসিং ত্রুটি'}
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <div className="rounded-2xl p-6 text-center bg-blue-50/70 dark:bg-slate-800/50 border border-dashed border-blue-200 dark:border-slate-700">
              <p className="text-sm text-slate-600 dark:text-slate-400">এখনো কোনো PDF আপলোড করা হয়নি।</p>
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-2.5 text-sm font-bold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
              >
                প্রথম PDF আপলোড করুন
              </button>
            </div>
          )}
        </div>

        {/* Auto-Generated Geo Tree Summary */}
        <div className="lg:col-span-6 momin-card rounded-[20px] p-5">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h2 className="font-bold text-[16.5px] text-slate-900 dark:text-white flex items-center gap-2">
              <Home className="w-5 h-5 text-blue-700 dark:text-sky-400" />
              <span>স্বয়ংক্রিয়ভাবে তৈরি এলাকা তালিকা (PDF থেকে)</span>
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'জেলা', count: geoTree.totals.districts, icon: MapPin, color: 'text-blue-600 dark:text-sky-400' },
              { label: 'উপজেলা', count: geoTree.totals.upazilas, icon: Building2, color: 'text-indigo-600 dark:text-indigo-400' },
              { label: 'ইউনিয়ন', count: geoTree.totals.unions, icon: Users, color: 'text-purple-600 dark:text-purple-400' },
              { label: 'গ্রাম', count: geoTree.totals.villages, icon: Home, color: 'text-teal-600 dark:text-teal-400' },
            ].map((g) => {
              const Icon = g.icon;
              return (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => onNavigate('geo')}
                  className="rounded-2xl py-4 px-2 bg-gradient-to-b from-blue-50/90 to-indigo-50/60 dark:from-slate-800/80 dark:to-slate-900/70 border border-blue-200/70 dark:border-slate-700 hover:border-indigo-400 transition-all text-center flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full bg-white dark:bg-slate-800 shadow-sm flex items-center justify-center">
                    <Icon className={`w-5 h-5 ${g.color}`} />
                  </div>
                  <div className="text-[13px] font-bold text-slate-700 dark:text-slate-300">{g.label}</div>
                  <div className="text-[18px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {toBnNumber(g.count)} টি
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================
          BOTTOM 2-COLUMN ROW: RECENT SEARCHES & SYSTEM STATUS
         ================================================================ */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Recent Searches */}
        <div className="lg:col-span-7 momin-card rounded-[20px] p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-[16.5px] text-slate-900 dark:text-white flex items-center gap-2">
              <User className="w-5 h-5 text-blue-700 dark:text-sky-400" />
              <span>সাম্প্রতিক অনুসন্ধান</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="momin-purple-btn text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg cursor-pointer"
            >
              দেখুন সব
            </button>
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl p-5 bg-blue-50/60 dark:bg-slate-800/40 text-center text-sm text-slate-600 dark:text-slate-400">
              এখনো কোনো অনুসন্ধান রেকর্ড করা হয়নি। উপরের সার্চ বার থেকে একটি অনুসন্ধান চালিয়ে দেখুন।
            </div>
          ) : (
            <div className="divide-y divide-blue-100 dark:divide-slate-800">
              {history.slice(0, 4).map((item) => {
                const loc = [item.district, item.upazila, item.union, item.village].filter(Boolean).join(', ');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onQueryChange(item.query);
                      onSearchSubmit(item.query);
                    }}
                    className="w-full py-2.5 px-2 rounded-lg hover:bg-blue-50/80 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <span className="font-bold text-[14px] text-slate-900 dark:text-white truncate">
                        {item.query}
                      </span>
                    </div>
                    <div className="hidden sm:block text-[12.5px] text-slate-600 dark:text-slate-400 truncate">
                      {loc || `${toBnNumber(item.resultCount)} টি ফলাফল`}
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-slate-400 whitespace-nowrap flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{item.relativeTime || 'সম্প্রতি'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* System Status with Crisp Green Circular Progress Ring */}
        <div className="lg:col-span-5 momin-card rounded-[20px] p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-[16.5px] text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-700 dark:text-sky-400" />
              <span>সিস্টেম স্ট্যাটাস</span>
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex-1 space-y-2">
              {[
                { label: 'PDF বিশ্লেষণ ইঞ্জিন', value: status?.engineStatus === 'busy' ? 'চলছে' : 'সক্রিয়' },
                { label: 'এলাকা ডেটা তৈরি', value: (status?.geoTotals.districts ?? 0) > 0 ? 'সম্পন্ন' : 'প্রস্তুত' },
                { label: 'অনুসন্ধান ব্যবস্থা', value: 'সক্রিয়' },
                { label: 'স্টোরেজ ব্যবহার', value: status?.storageUsedFormatted || '0 KB' },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 text-[13px] bg-blue-50/70 dark:bg-slate-800/60 border border-blue-100/80 dark:border-slate-700/70 rounded-xl px-3 py-1.5"
                >
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium truncate">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{row.label}</span>
                  </span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Iconic Circular SVG Ring Gauge */}
            <div className="relative w-[104px] h-[104px] shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  strokeWidth="8"
                  fill="none"
                  className="stroke-emerald-100 dark:stroke-emerald-950"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  strokeWidth="8"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="stroke-emerald-500 transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[20px] font-extrabold text-emerald-700 dark:text-emerald-400 leading-none tabular-nums">
                  {toBnNumber(readiness)}%
                </span>
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mt-1">প্রস্তুত</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet About & Responsible Use Note */}
      <section className="momin-card rounded-[20px] p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-[15px] text-slate-900 dark:text-white">
              MOMIN PDF SEARCH সম্পর্কে
            </h3>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
              MySQL বা PostgreSQL ছাড়াই ফাইল-ভিত্তিক সার্চ ইনডেক্সে চালিত একটি দ্রুত ও নিরাপদ PDF অনুসন্ধান প্ল্যাটফর্ম।
              ব্যক্তিগত পরিচয়সংক্রান্ত বা সংরক্ষিত PDF অনুমোদিত অ্যাডমিন লগইন ছাড়া প্রকাশ বা অনুসন্ধান করা হয় না। AI কখনো PDF-তে নেই এমন তথ্য তৈরি করে না।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('help')}
          className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 text-blue-800 dark:text-sky-300 text-sm font-bold whitespace-nowrap hover:bg-blue-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
        >
          cPanel ZIP ও গাইড দেখুন
        </button>
      </section>
    </div>
  );
}
