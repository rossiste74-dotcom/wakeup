import { Moon, RefreshCw, Settings, Sun } from 'lucide-react';
import { useAppState } from '../../state/AppStateContext';
import { RankLogo } from '../brand/RankLogo';
import { cn } from '../../utils/cn';

export function Header() {
  const {
    activeBrand,
    activeAppName,
    readiness,
    userConfig,
    toggleTheme,
    setSettingsOpen,
    isSyncingHealth,
    syncHealthConnect,
  } = useAppState();

  const dotColor =
    readiness.zone === 'GREEN'
      ? 'bg-emerald-500'
      : readiness.zone === 'AMBER'
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const badgeClasses =
    readiness.zone === 'GREEN'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
      : readiness.zone === 'AMBER'
        ? 'border-amber-400/30 bg-amber-400/10 text-amber-400'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-400';

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md pt-safe">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <RankLogo brandId={activeBrand.id} theme={userConfig.theme} className="h-10 w-10" />
          <div className="leading-tight">
            <span className="block text-sm font-extrabold tracking-tight text-zinc-100">
              {activeAppName}
            </span>
            <span className="block text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
              {activeBrand.subtitle}
            </span>
          </div>
          <span
            title={readiness.description}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums',
              badgeClasses,
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', dotColor)} />
            {readiness.score}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void syncHealthConnect()}
            disabled={isSyncingHealth}
            aria-label="Sincronizza Health Connect"
            title="Sincronizza Health Connect / HealthKit"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4', isSyncingHealth && 'animate-spin')} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={userConfig.theme === 'dark' ? 'Attiva tema chiaro' : 'Attiva tema scuro'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            {userConfig.theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Apri impostazioni"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
