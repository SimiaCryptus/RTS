import { useEffect, useState } from 'react';

export type NavTab = 'explore' | 'workspace' | 'dashboards' | 'monitors' | 'events' | 'settings';

export const VALID_NAV_TABS: readonly NavTab[] = [
  'explore',
  'workspace',
  'dashboards',
  'monitors',
  'events',
  'settings',
];

export const DEFAULT_NAV_TAB: NavTab = 'explore';
export const DEFAULT_TIME_RANGE = 'now-5y';

const GLOBAL_PARAM_KEYS = new Set(['view', 'range']);

type Listener = () => void;
const listeners = new Set<Listener>();

function notifyListeners() {
  for (const fn of listeners) {
    fn();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    notifyListeners();
  });
}

export function getSearchParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function getUrlParam(key: string): string | null {
  return getSearchParams().get(key);
}

export function getNavTabFromUrl(): NavTab {
  const raw = getUrlParam('view');
  if (raw && (VALID_NAV_TABS as readonly string[]).includes(raw)) {
    return raw as NavTab;
  }
  return DEFAULT_NAV_TAB;
}

export function getTimeRangeFromUrl(): string {
  return getUrlParam('range') || DEFAULT_TIME_RANGE;
}

export interface UpdateUrlOptions {
  /** Use pushState instead of replaceState (defaults to false). */
  push?: boolean;
}

/**
 * Updates one or more URL search parameters without reloading the page.
 * Passing `null`, `undefined`, or `''` removes the parameter from the URL.
 */
export function updateUrlParams(
  updates: Record<string, string | number | boolean | null | undefined>,
  options: UpdateUrlOptions = {},
): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  let changed = false;

  for (const [key, rawVal] of Object.entries(updates)) {
    const prev = params.get(key);
    if (rawVal === null || rawVal === undefined || rawVal === '') {
      if (prev !== null) {
        params.delete(key);
        changed = true;
      }
    } else {
      const next = String(rawVal);
      if (prev !== next) {
        params.set(key, next);
        changed = true;
      }
    }
  }

  if (!changed) return;

  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
  if (options.push) {
    window.history.pushState(null, '', nextUrl);
  } else {
    window.history.replaceState(null, '', nextUrl);
  }
  notifyListeners();
}

/**
 * Navigates to a top-level view, preserving global parameters (such as `range`)
 * while replacing view-specific parameters with `viewParams`.
 */
export function navigateToView(
  view: NavTab,
  viewParams: Record<string, string | number | boolean | null | undefined> = {},
  options: UpdateUrlOptions = { push: true },
): void {
  if (typeof window === 'undefined') return;
  const current = new URLSearchParams(window.location.search);
  const next = new URLSearchParams();

  // Preserve global parameters
  for (const key of GLOBAL_PARAM_KEYS) {
    const val = current.get(key);
    if (val !== null && key !== 'view') {
      next.set(key, val);
    }
  }

  next.set('view', view);

  for (const [key, rawVal] of Object.entries(viewParams)) {
    if (rawVal !== null && rawVal !== undefined && rawVal !== '') {
      next.set(key, String(rawVal));
    }
  }

  const nextQs = next.toString();
  const currentQs = current.toString();
  if (nextQs === currentQs) return;

  const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
  if (options.push) {
    window.history.pushState(null, '', nextUrl);
  } else {
    window.history.replaceState(null, '', nextUrl);
  }
  notifyListeners();
}

/**
 * React hook that re-renders whenever URL query parameters change
 * (via `updateUrlParams`, `navigateToView`, or browser Back/Forward `popstate`).
 */
export function useUrlSearch(): string {
  const [search, setSearch] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.search : '',
  );

  useEffect(() => {
    const sync = () => setSearch(window.location.search);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return search;
}
