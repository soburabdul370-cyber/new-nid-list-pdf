import {
  BarChart3,
  Clock,
  FileText,
  HelpCircle,
  Home,
  Layers,
  Moon,
  Search,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import type { AuthUser } from '../types';

export type AppView = 'home' | 'search' | 'pdfs' | 'geo' | 'reports' | 'history' | 'help' | 'admin';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  user: AuthUser | null;
}

const DESKTOP_LINKS: Array<{ id: AppView; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'হোম', icon: Home },
  { id: 'search', label: 'তথ্য অনুসন্ধান', icon: Search },
  { id: 'pdfs', label: 'PDF ব্যবস্থাপনা', icon: FileText },
  { id: 'geo', label: 'অঞ্চলভিত্তিক তালিকা', icon: Layers },
  { id: 'reports', label: 'রিপোর্ট', icon: BarChart3 },
  { id: 'help', label: 'সাহায্য', icon: HelpCircle },
];

export function Navbar({ activeView, onNavigate, darkMode, onToggleDark, user }: NavbarProps) {
  return (
    <>
      {/* Desktop Top Navigation Bar — faithfully mirrors reference image */}
      <header className="hidden md:block sticky top-0 z-40 border-b border-blue-200/70 dark:border-indigo-500/20 bg-white/88 dark:bg-slate-950/88 backdrop-blur-xl shadow-sm">
        <div className="max-w-[1380px] mx-auto px-5 h-[68px] flex items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 text-left shrink-0 cursor-pointer group"
          >
            <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-cyan-400/80 shadow-md shrink-0 bg-gradient-to-br from-blue-600 to-purple-600">
              <img
                src="/assets/momin-avatar.png"
                alt="MOMIN PDF SEARCH"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="leading-tight">
              <div className="font-display font-extrabold text-[18px] tracking-tight bg-gradient-to-r from-blue-800 via-indigo-700 to-purple-700 dark:from-sky-300 dark:via-indigo-300 dark:to-purple-300 bg-clip-text text-transparent whitespace-nowrap">
                MOMIN PDF SEARCH
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                AI Powered PDF Information System
              </div>
            </div>
          </button>

          {/* Center Nav Links */}
          <nav className="flex items-center gap-1 lg:gap-2 overflow-x-auto no-scrollbar">
            {DESKTOP_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeView === item.id || (item.id === 'pdfs' && activeView === 'admin' && false);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[13.5px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/25'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800/80 hover:text-blue-700 dark:hover:text-sky-300'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Theme + Admin */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Light mode' : 'Dark mode'}
              title={darkMode ? 'লাইট মোড' : 'ডার্ক মোড'}
              className="w-9 h-9 rounded-xl border border-blue-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-amber-300 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="momin-purple-btn text-white px-4 py-2 rounded-xl text-[13.5px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? <UserCheck className="w-4 h-4 shrink-0" /> : <User className="w-4 h-4 shrink-0" />}
              <span>{user ? 'Dashboard' : 'Admin'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation — mirrors left phone mockup in reference image */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-t border-blue-200/80 dark:border-indigo-500/20 shadow-[0_-6px_24px_-8px_rgba(37,99,235,0.2)]">
        <div className="grid grid-cols-5 h-[62px] px-1">
          {[
            { id: 'home' as AppView, label: 'হোম', icon: Home },
            { id: 'search' as AppView, label: 'সার্চ', icon: Search },
            { id: 'pdfs' as AppView, label: 'PDF', icon: FileText },
            { id: 'history' as AppView, label: 'ইতিহাস', icon: Clock },
            { id: 'admin' as AppView, label: 'আমার', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className="flex flex-col items-center justify-center gap-0.5 cursor-pointer"
              >
                <div
                  className={`w-10 h-8 rounded-xl flex items-center justify-center transition-all ${
                    active
                      ? 'bg-gradient-to-br from-blue-600 to-purple-600 text-white shadow-md'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <span
                  className={`text-[11px] font-semibold leading-none ${
                    active ? 'text-blue-700 dark:text-sky-300' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
