import { useCallback, useEffect, useState } from 'preact/hooks';
import type { ThemeMode } from '../types/nodeseek';
import { resolveTheme } from '../router/routes';

export interface UseThemeModeOptions {
  initialMode: ThemeMode;
  onModeChange?: (mode: ThemeMode) => void;
  /** When true, also mirrors `dark-layout` / `light-layout` on `document.body` (for Tier 3 native panels). */
  syncBodyLayout?: boolean;
}

/**
 * Manages `auto` / `light` / `dark` mode with live `prefers-color-scheme`
 * tracking and automatic `html[data-ns-theme]` synchronization.
 */
export function useThemeMode({
  initialMode,
  onModeChange,
  syncBodyLayout = false,
}: UseThemeModeOptions) {
  const [mode, setModeState] = useState<ThemeMode>(initialMode);
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolveTheme(initialMode));

  // Keep internal mode aligned when `initialMode` changes externally (e.g. SettingsModal or Side Panel sync)
  useEffect(() => {
    setModeState((prev) => (prev === initialMode ? prev : initialMode));
  }, [initialMode]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setModeState(next);
      setResolved(resolveTheme(next));
      onModeChange?.(next);
    },
    [onModeChange]
  );

  const toggleTheme = useCallback(() => {
    setMode(resolved === 'dark' ? 'light' : 'dark');
  }, [resolved, setMode]);

  useEffect(() => {
    const nextResolved = resolveTheme(mode);
    setResolved(nextResolved);

    const apply = (scheme: 'light' | 'dark') => {
      if (typeof document === 'undefined') return;
      document.documentElement?.setAttribute('data-ns-theme', scheme);
      if (syncBodyLayout && document.body) {
        document.body.classList.toggle('dark-layout', scheme === 'dark');
        document.body.classList.toggle('light-layout', scheme === 'light');
      }
    };

    apply(nextResolved);

    if (mode !== 'auto' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      const scheme = mq.matches ? 'dark' : 'light';
      setResolved(scheme);
      apply(scheme);
    };
    mq.addEventListener?.('change', onSystemChange);
    return () => {
      mq.removeEventListener?.('change', onSystemChange);
    };
  }, [mode, syncBodyLayout]);

  return { mode, resolved, setMode, toggleTheme };
}
