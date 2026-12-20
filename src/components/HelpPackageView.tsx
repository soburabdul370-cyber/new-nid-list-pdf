import {
  CheckCircle2,
  Download,
  FileCode2,
  FolderArchive,
  HelpCircle,
  Lock,
  Server,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, toBnNumber } from '../lib/api';

interface PackageManifest {
  packageName: string;
  files: string[];
  fileCount: number;
  frontendDistIncluded: boolean;
  readme: string;
  androidGuide: string;
  testingReport: string;
}

export function HelpPackageView() {
  const [manifest, setManifest] = useState<PackageManifest | null>(null);
  const [docTab, setDocTab] = useState<'readme' | 'android' | 'testing' | 'files'>('readme');

  useEffect(() => {
    apiFetch<PackageManifest>('/api/package/manifest')
      .then(setManifest)
      .catch(() => setManifest(null));
  }, []);

  return (
    <div className="space-y-5">
      {/* Hero Summary Card */}
      <div className="momin-card rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-full overflow-hidden avatar-glow-ring shrink-0">
            <img
              src="/assets/momin-avatar.png"
              alt="MOMIN PDF SEARCH"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FolderArchive className="w-6 h-6 text-indigo-600" />
              <span>cPanel PHP 8.2 ডিপ্লয়মেন্ট প্যাকেজ ও Android Source</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              MySQL বা PostgreSQL ছাড়াই HostNeko cPanel Shared Hosting (PHP 8.2, 5 GB Storage)-এ
              চালানোর জন্য সম্পূর্ণ ওয়েবসাইট, PHP API, One-Click Installer Wizard, `.htaccess`,
              Android Kotlin Source এবং ডকুমেন্টেশন একটি ZIP ফাইলে ডাউনলোড করুন।
            </p>
          </div>
        </div>

        <a
          href="/api/package/download"
          className="momin-purple-btn text-white px-6 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Download className="w-5 h-5" />
          <span>Download cPanel Ready ZIP</span>
        </a>
      </div>

      {/* Key Architecture & Honest Limitations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="momin-card rounded-2xl p-5">
          <Server className="w-6 h-6 text-blue-600 mb-2" />
          <h3 className="font-bold text-slate-900 dark:text-white">HostNeko cPanel Ready</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            PHP 8.2 API, `.htaccess` স্টোরেজ সিকিউরিটি, এবং `install.php` ওয়ান-ক্লিক উইজার্ড
            অন্তর্ভুক্ত। কোনো Node.js, Docker বা VPS বাধ্যতামূলক নয়।
          </p>
        </div>
        <div className="momin-card rounded-2xl p-5">
          <Smartphone className="w-6 h-6 text-purple-600 mb-2" />
          <h3 className="font-bold text-slate-900 dark:text-white">Android Studio Source (Kotlin)</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            একই Backend API ব্যবহার করে Android অ্যাপ তৈরি করা হয়েছে। HTTPS বাধ্যতামূলক, Swipe-to-refresh
            এবং APK বিল্ড গাইড ZIP-এর ভেতর আছে।
          </p>
        </div>
        <div className="momin-card rounded-2xl p-5">
          <ShieldCheck className="w-6 h-6 text-emerald-600 mb-2" />
          <h3 className="font-bold text-slate-900 dark:text-white">নিরাপত্তা ও সীমাবদ্ধতা</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            ২০০ MB–১ GB PDF চাঙ্ক আকারে আপলোড হয়। তবে Shared Hosting-এ বড় স্ক্যানকৃত PDF OCR করতে
            সার্ভারের CPU/RAM সীমাবদ্ধতা থাকতে পারে; প্রি-এক্সট্রাক্টেড টেক্সট বা `pdftotext` ব্যবহার বাঞ্ছনীয়।
          </p>
        </div>
      </div>

      {/* Interactive Documentation & File Tree */}
      <div className="momin-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-blue-100/70 dark:bg-slate-800 w-fit mb-4">
          {[
            { id: 'readme', label: 'README ও cPanel সেটআপ', icon: HelpCircle },
            { id: 'android', label: 'Android APK গাইড', icon: Smartphone },
            { id: 'testing', label: 'Testing Report', icon: CheckCircle2 },
            { id: 'files', label: `প্যাকেজ ফাইল (${toBnNumber(manifest?.fileCount || 0)})`, icon: FileCode2 },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDocTab(tab.id as typeof docTab)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                  docTab === tab.id ? 'momin-tab-active text-white' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {docTab === 'files' ? (
          <div className="rounded-xl bg-slate-950 text-sky-100 p-4 font-mono text-xs max-h-[420px] overflow-y-auto space-y-1">
            {(manifest?.files || []).map((f) => (
              <div key={f} className="flex items-center gap-2">
                <FileCode2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{f}</span>
              </div>
            ))}
            <div className="pt-2 mt-2 border-t border-slate-800 text-emerald-300 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              <span>storage/ (protected via .htaccess — auto-created on install)</span>
            </div>
            {manifest?.frontendDistIncluded && (
              <div className="text-amber-300">+ public_html/ (compiled production website assets included automatically)</div>
            )}
          </div>
        ) : (
          <pre className="rounded-xl bg-blue-50/70 dark:bg-slate-900 border border-blue-100 dark:border-slate-800 p-4 text-xs md:text-[13px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed font-sans max-h-[460px] overflow-y-auto">
            {docTab === 'readme'
              ? manifest?.readme || 'Loading README...'
              : docTab === 'android'
                ? manifest?.androidGuide || 'Loading Android build guide...'
                : manifest?.testingReport || 'Loading Testing report...'}
          </pre>
        )}
      </div>
    </div>
  );
}
