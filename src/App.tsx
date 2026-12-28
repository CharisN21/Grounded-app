import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BookOpen, ChartNoAxesColumn, Feather, NotebookPen, Settings as SettingsIcon, Sun } from 'lucide-react';
import { cn, Toaster } from './components/ui';
import { navigate, useHashRoute, useProfile } from './lib/hooks';
import { experimentStatus, toLocalDate, deviceTimeZone } from './lib/date';
import { mode, updateProfile } from './lib/db';
import TodayPage from './pages/Today';
const InsightsPage = lazy(() => import('./pages/Insights'));
const ReviewPage = lazy(() => import('./pages/Review'));
import ReflectPage from './pages/Reflect';
import LearnPage from './pages/Learn';
import SettingsPage from './pages/Settings';
import { QuickCheckInSheet } from './features/QuickCheckIn';
import { PauseFlow } from './features/Pause';
import { RecoveryFlow } from './features/Recovery';
import { DetailedEntrySheet } from './features/DetailedEntry';
import { EveningSheet } from './features/Evening';
import type { EmotionalEntry, EveningReflection } from './lib/types';

// ───────────────────────────── global flows ─────────────────────────────

type Flow =
  | { kind: 'quick'; date?: string; edit?: EmotionalEntry }
  | { kind: 'detailed'; date?: string; edit?: EmotionalEntry }
  | { kind: 'recovery'; date?: string; edit?: EmotionalEntry }
  | { kind: 'pause' }
  | { kind: 'evening'; date?: string; edit?: EveningReflection }
  | null;

const FlowCtx = createContext<{ open: (f: Flow) => void }>({ open: () => {} });
export const useFlows = () => useContext(FlowCtx);

const NAV = [
  { path: 'today', label: 'Today', icon: Sun },
  { path: 'reflect', label: 'Reflect', icon: Feather },
  { path: 'learn', label: 'Learn', icon: BookOpen },
  { path: 'insights', label: 'Insights', icon: ChartNoAxesColumn },
  { path: 'review', label: 'Review', icon: NotebookPen },
] as const;

function useTheme(theme: 'system' | 'light' | 'dark') {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#161816' : '#f7f5f0'));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export default function App() {
  const profile = useProfile();
  const route = useHashRoute();
  const [flow, setFlow] = useState<Flow>(null);
  useTheme(profile.theme);

  // Default landing: Today during the experiment; the review once it has ended.
  useEffect(() => {
    if (!route.path) {
      const st = experimentStatus(profile.experimentStartDate, profile.experimentEndDate, toLocalDate());
      navigate(st.phase === 'after' ? '/review' : '/today');
    }
  }, [route.path, profile.experimentStartDate, profile.experimentEndDate]);

  // Keep a note of the device zone (informational; records keep their own local dates).
  useEffect(() => {
    const tz = deviceTimeZone();
    if (profile.timezone !== tz && profile.createdAt) void updateProfile({ timezone: tz });
  }, [profile.timezone, profile.createdAt]);

  const open = useCallback((f: Flow) => setFlow(f), []);
  const close = useCallback(() => setFlow(null), []);
  const ctx = useMemo(() => ({ open }), [open]);

  const path = route.path.replace(/^\//, '').split('/')[0] || 'today';
  let page: ReactNode;
  switch (path) {
    case 'reflect':
      page = <ReflectPage params={route.params} />;
      break;
    case 'learn':
      page = <LearnPage params={route.params} />;
      break;
    case 'insights':
      page = <InsightsPage />;
      break;
    case 'review':
      page = <ReviewPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    default:
      page = <TodayPage />;
  }

  useEffect(() => {
    window.scrollTo({ top: 0 });
    const titles: Record<string, string> = { today: 'Today', reflect: 'Reflect', learn: 'Learn', insights: 'Insights', review: 'Review', settings: 'Settings' };
    document.title = `${titles[path] ?? 'Today'} · Grounded`;
  }, [path]);

  return (
    <FlowCtx.Provider value={ctx}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:bg-surface focus:px-4 focus:py-2 focus:rounded-full">
        Skip to content
      </a>
      <div id="app-shell">
      {mode === 'demo' && (
        <div className="no-print sticky top-0 z-40 bg-clay-soft text-[13.5px] text-center py-1.5 px-4 safe-top">
          Demo mode: sample data only. Your real entries are kept separately.{' '}
          <a href="#/settings" className="underline underline-offset-2 font-medium">
            Leave demo
          </a>
        </div>
      )}
      <div className="lg:flex min-h-dvh">
        {/* Desktop sidebar */}
        <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-line/70 px-4 py-6 sticky top-0 h-dvh">
          <a href="#/today" className="flex items-center gap-2.5 px-3 mb-8">
            <img src="./logo-mark.png" alt="" className="size-10 rounded-full shadow-soft ring-2 ring-sky/70 transition-transform duration-500 hover:rotate-[8deg]" />
            <span>
              <span className="block font-serif text-[23px] leading-none tracking-tight">Grounded</span>
              <span className="block text-[11.5px] text-ink-3 mt-1 tracking-wide">rooted, then growing</span>
            </span>
          </a>
          <nav aria-label="Primary" className="space-y-1 flex-1">
            {NAV.map(({ path: p, label, icon: Icon }) => (
              <a
                key={p}
                href={`#/${p}`}
                aria-current={path === p ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-3 rounded-2xl px-3 h-11 text-[15px] transition-[background,color,padding] duration-300',
                  path === p ? 'bg-sage-soft text-ink font-medium pl-4' : 'text-ink-2 hover:bg-surface-2 hover:text-ink hover:pl-4',
                )}
              >
                <span className={cn('absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-clay transition-transform duration-300 origin-center', path === p ? 'scale-y-100' : 'scale-y-0')} aria-hidden />
                <Icon className={cn('size-[19px] transition-transform duration-300 group-hover:scale-110', path === p && 'text-sage-strong')} aria-hidden />
                {label}
              </a>
            ))}
          </nav>
          <a
            href="#/settings"
            aria-current={path === 'settings' ? 'page' : undefined}
            className={cn('flex items-center gap-3 rounded-2xl px-3 h-11 text-[15px]', path === 'settings' ? 'bg-sage-soft font-medium' : 'text-ink-2 hover:bg-surface-2')}
          >
            <SettingsIcon className="size-[19px]" aria-hidden /> Settings & privacy
          </a>
          <p className="px-3 mt-4 text-[12px] leading-relaxed text-ink-3">Stored only on this device.</p>
        </aside>

        <main id="main" className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 pt-6 lg:pt-10 pb-32 lg:pb-16 safe-top">
          <div className="mx-auto max-w-[1080px]">
            <Suspense fallback={<div className="space-y-4" aria-busy="true"><div className="skeleton h-12 w-64 rounded-2xl" /><div className="skeleton h-48 rounded-[26px]" /></div>}>
              <div key={path} className="page-enter">
                {page}
              </div>
            </Suspense>
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav aria-label="Primary" className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line/70 bg-bg/90 backdrop-blur-xl safe-bottom">
        <div className="relative grid grid-cols-5 max-w-lg mx-auto">
          {NAV.findIndex((n) => n.path === path) >= 0 && (
            <span
              aria-hidden
              className="absolute top-2 h-9 rounded-full bg-sage-soft transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: 'calc(20% - 16px)', left: 8, transform: `translateX(calc(${NAV.findIndex((n) => n.path === path)} * (100% + 16px)))` }}
            />
          )}
          {NAV.map(({ path: p, label, icon: Icon }) => (
            <a
              key={p}
              href={`#/${p}`}
              aria-current={path === p ? 'page' : undefined}
              className={cn('relative flex flex-col items-center justify-center gap-1 h-16 text-[11px] font-medium transition-colors duration-300', path === p ? 'text-sage-strong' : 'text-ink-3')}
            >
              <Icon className={cn('size-[22px] transition-transform duration-300', path === p && '-translate-y-0.5')} strokeWidth={path === p ? 2.2 : 1.8} aria-hidden />
              {label}
            </a>
          ))}
        </div>
      </nav>

      </div>

      <QuickCheckInSheet open={flow?.kind === 'quick'} onClose={close} date={flow?.kind === 'quick' ? flow.date : undefined} edit={flow?.kind === 'quick' ? flow.edit : undefined} />
      <DetailedEntrySheet open={flow?.kind === 'detailed'} onClose={close} date={flow?.kind === 'detailed' ? flow.date : undefined} edit={flow?.kind === 'detailed' ? flow.edit : undefined} />
      <EveningSheet open={flow?.kind === 'evening'} onClose={close} date={flow?.kind === 'evening' ? flow.date : undefined} edit={flow?.kind === 'evening' ? flow.edit : undefined} />
      {flow?.kind === 'pause' && <PauseFlow onClose={close} />}
      {flow?.kind === 'recovery' && <RecoveryFlow onClose={close} date={flow.date} edit={flow.edit} />}
      <Toaster />
    </FlowCtx.Provider>
  );
}
