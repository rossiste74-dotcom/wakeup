import { Activity, BookOpenCheck, Calendar, Footprints } from 'lucide-react';
import type { AppTab } from '../../types/domain';
import { useAppState } from '../../state/AppStateContext';
import { cn } from '../../utils/cn';

const TABS: Array<{ id: AppTab; icon: typeof Activity }> = [
  { id: 'dash', icon: Activity },
  { id: 'fitness', icon: Footprints },
  { id: 'plan', icon: Calendar },
  { id: 'quiz', icon: BookOpenCheck },
];

export function BottomNav() {
  const { activeTab, setTab, strings } = useAppState();

  return (
    <nav
      aria-label="Navigazione principale"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md pb-safe"
    >
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-4 px-2">
        {TABS.map(({ id, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition',
                active ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200',
              )}
            >
              <Icon className={cn('h-5 w-5 transition-transform', active && 'scale-110')} />
              <span>{strings.tabs[id]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
