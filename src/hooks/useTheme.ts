import { useEffect, useState } from 'react';
import type { AccentColor, ThemeMode } from '../types/study';

export function resolveThemeMode(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system' && typeof window !== 'undefined') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode === 'light' ? 'light' : 'dark';
}

export function applyThemeToDom(mode: ThemeMode, accent: AccentColor): 'dark' | 'light' {
  const resolved = resolveThemeMode(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(resolved);
    root.setAttribute('data-accent', accent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'light' ? '#F6F4EF' : '#111110');
    }
  }
  try {
    localStorage.setItem('studyhq-theme', mode);
    localStorage.setItem('studyhq-accent', accent);
  } catch {
    // ignore storage failures
  }
  return resolved;
}

export function useSystemThemeListener(mode: ThemeMode, accent: AccentColor) {
  const [resolved, setResolved] = useState<'dark' | 'light'>(() => resolveThemeMode(mode));

  useEffect(() => {
    setResolved(applyThemeToDom(mode, accent));
    if (mode !== 'system' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolved(applyThemeToDom('system', accent));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mode, accent]);

  return resolved;
}
