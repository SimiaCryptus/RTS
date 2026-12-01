import { useEffect, useState } from 'react';
import {
  applyTheme,
  defaultTheme,
  getTheme,
  themes,
  type ThemeDescriptor,
} from '../themes.js';

export type { ThemeDescriptor };
export { themes, defaultTheme, getTheme };

export const THEME_STORAGE_KEY = 'observatory:theme';

type Listener = () => void;
const listeners = new Set<Listener>();

let currentPreference: string = readStoredPreference();
let mediaListenerAttached = false;

function readStoredPreference(): string {
  if (typeof localStorage === 'undefined') return defaultTheme;
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'system') return 'system';
    if (saved && getTheme(saved)) return saved;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return defaultTheme;
}

function getSystemColorScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function resolveTheme(preference: string = currentPreference): ThemeDescriptor {
  if (preference === 'system') {
    const scheme = getSystemColorScheme();
    return (
      themes.find((t) => t.colorScheme === scheme) ??
      getTheme(defaultTheme) ??
      themes[0]
    );
  }
  return getTheme(preference) ?? getTheme(defaultTheme) ?? themes[0];
}

function syncMetaThemeColor(theme: ThemeDescriptor): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme.swatches.surface || theme.swatches.canvas);
  }
}

function notify(): void {
  for (const fn of listeners) {
    fn();
  }
}

export function getThemePreference(): string {
  return currentPreference;
}

export function setThemePreference(next: string): ThemeDescriptor {
  const normalized = next === 'system' ? 'system' : getTheme(next) ? next : defaultTheme;
  currentPreference = normalized;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  }
  applyTheme(normalized);
  const resolved = resolveTheme(normalized);
  syncMetaThemeColor(resolved);
  notify();
  return resolved;
}

export function initTheme(): ThemeDescriptor {
  currentPreference = readStoredPreference();
  applyTheme(currentPreference);
  const resolved = resolveTheme(currentPreference);
  syncMetaThemeColor(resolved);

  if (
    !mediaListenerAttached &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
  ) {
    mediaListenerAttached = true;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onMediaChange = () => {
      if (currentPreference === 'system') {
        const nextResolved = resolveTheme('system');
        syncMetaThemeColor(nextResolved);
        notify();
      }
    };
    mq.addEventListener('change', onMediaChange);
  }

  return resolved;
}

export function subscribeTheme(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): {
  preference: string;
  activeTheme: ThemeDescriptor;
  themes: ThemeDescriptor[];
  setTheme: (next: string) => void;
} {
  const [, setVersion] = useState(0);

  useEffect(() => {
    return subscribeTheme(() => setVersion((v) => v + 1));
  }, []);

  return {
    preference: currentPreference,
    activeTheme: resolveTheme(currentPreference),
    themes,
    setTheme: (next: string) => {
      setThemePreference(next);
    },
  };
}

let probeCanvas: HTMLCanvasElement | null = null;

/**
 * Convert any CSS colour string (including oklch() / color-mix()) into #rrggbb hex
 * for consumers that require hex strings (such as Monaco Editor and canvas/webR backgrounds).
 */
export function cssColorToHex(colorValue: string, fallback: string): string {
  if (!colorValue) return fallback;
  const trimmed = colorValue.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (typeof document === 'undefined') return fallback;
  try {
    if (!probeCanvas) {
      probeCanvas = document.createElement('canvas');
      probeCanvas.width = 1;
      probeCanvas.height = 1;
    }
    const ctx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = trimmed;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a === 0) return fallback;
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  } catch {
    return fallback;
  }
}

export function getResolvedTokenHex(tokenName: string, fallback: string): string {
  const active = resolveTheme();
  const raw = active.tokens[tokenName];
  if (raw) {
    return cssColorToHex(raw, fallback);
  }
  if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
    const computed = getComputedStyle(document.documentElement).getPropertyValue(tokenName).trim();
    if (computed) return cssColorToHex(computed, fallback);
  }
  return fallback;
}
