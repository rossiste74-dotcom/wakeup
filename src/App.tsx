import { AppStateProvider, useAppState } from './state/AppStateContext';
import { Header } from './components/layout/Header';
import { BottomNav } from './components/layout/BottomNav';
import { DashboardScreen } from './modules/dashboard/DashboardScreen';
import { FitnessContainer } from './modules/fitness-tests/FitnessContainer';
import { Plan8WeeksScreen } from './modules/fitness-tests/Plan8WeeksScreen';
import { QuizContainer } from './modules/study-quizzes/QuizContainer';
import { SettingsModal } from './components/settings/SettingsModal';

function AppShell() {
  const { activeTab } = useAppState();

  return (
    <div className="min-h-[100dvh] bg-zinc-950 text-zinc-100">
      <Header />

      <main className="mx-auto max-w-2xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-4">
        {activeTab === 'dash' && <DashboardScreen />}
        {activeTab === 'fitness' && <FitnessContainer />}
        {activeTab === 'plan' && <Plan8WeeksScreen />}
        {activeTab === 'quiz' && <QuizContainer />}
      </main>

      <BottomNav />
      <SettingsModal />
    </div>
  );
}

export default function App() {
  return (
    <AppStateProvider>
      <AppShell />
    </AppStateProvider>
  );
}
