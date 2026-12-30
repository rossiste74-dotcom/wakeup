import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ThemeMode } from '../types/domain';

const THEME_KEY = 'rankapp_theme';

interface SystemBarThemePlugin {
  setStyle(options: { mode: ThemeMode }): Promise<void>;
}

const SystemBarTheme = registerPlugin<SystemBarThemePlugin>('SystemBarTheme');

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  root.classList.remove('dark', 'light');
  root.classList.add(mode);
  root.style.colorScheme = mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', mode === 'dark' ? '#09090b' : '#f4f4f5');
  }

  if (Capacitor.isNativePlatform()) {
    void SystemBarTheme.setStyle({ mode }).catch(() => {});
  }

  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // ignore
  }
}

export function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}
