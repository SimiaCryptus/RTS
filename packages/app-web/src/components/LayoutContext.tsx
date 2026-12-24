import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  clampSidebarWidth,
  createDefaultLayout,
  EXPLORE_BOUNDS,
  loadLayout,
  saveLayout,
  WORKSPACE_BOUNDS,
  type PaneId,
  type RtsLayoutState,
  type SplitViewLayout,
} from '../lib/layout';

type SplitViewKey = 'explore' | 'workspace';

interface LayoutContextValue {
  layout: RtsLayoutState;
  isCompact: boolean;
  isMobile: boolean;
  viewportWidth: number;
  setSidebarWidth: (width: number, commit?: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  resetSidebarWidth: () => void;
  updateSplitView: (
    view: SplitViewKey,
    updater: (prev: SplitViewLayout) => SplitViewLayout,
    commit?: boolean,
  ) => void;
  togglePaneCollapsed: (view: SplitViewKey, side: 'left' | 'right') => void;
  togglePaneMaximized: (view: SplitViewKey, pane: PaneId) => void;
  clearMaximized: (view?: SplitViewKey) => void;
  commitLayout: () => void;
  resetLayout: () => void;
}

const LayoutContext = createContext<LayoutContextValue | null>(null);

function queryMatches(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(query).matches;
}

export const LayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [layout, setLayout] = useState<RtsLayoutState>(() => loadLayout());
  const layoutRef = useRef<RtsLayoutState>(layout);
  layoutRef.current = layout;

  const [isCompact, setIsCompact] = useState<boolean>(() => queryMatches('(max-width: 1024px)'));
  const [isMobile, setIsMobile] = useState<boolean>(() => queryMatches('(max-width: 760px)'));
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );

  useEffect(() => {
    const mqCompact = window.matchMedia('(max-width: 1024px)');
    const mqMobile = window.matchMedia('(max-width: 760px)');
    const syncMedia = () => {
      setIsCompact(mqCompact.matches);
      setIsMobile(mqMobile.matches);
    };
    syncMedia();
    mqCompact.addEventListener('change', syncMedia);
    mqMobile.addEventListener('change', syncMedia);

    let rafId = 0;
    const onResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setViewportWidth(window.innerWidth);
      });
    };
    window.addEventListener('resize', onResize);

    return () => {
      mqCompact.removeEventListener('change', syncMedia);
      mqMobile.removeEventListener('change', syncMedia);
      window.removeEventListener('resize', onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('is-mobile', isMobile);
    document.body.classList.toggle('is-compact', isCompact);
    return () => {
      document.body.classList.remove('is-mobile', 'is-compact');
    };
  }, [isMobile, isCompact]);

  const commitLayout = useCallback(() => {
    saveLayout(layoutRef.current);
  }, []);

  const setSidebarWidth = useCallback((width: number, commit = false) => {
    setLayout((prev) => {
      const next: RtsLayoutState = {
        ...prev,
        sidebar: {
          ...prev.sidebar,
          width: clampSidebarWidth(width, typeof window !== 'undefined' ? window.innerWidth : undefined),
        },
      };
      layoutRef.current = next;
      if (commit) saveLayout(next);
      return next;
    });
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setLayout((prev) => {
      const next: RtsLayoutState = {
        ...prev,
        sidebar: {
          ...prev.sidebar,
          collapsed: !prev.sidebar.collapsed,
        },
      };
      layoutRef.current = next;
      saveLayout(next);
      return next;
    });
  }, []);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setLayout((prev) => {
      const next: RtsLayoutState = {
        ...prev,
        sidebar: {
          ...prev.sidebar,
          collapsed,
        },
      };
      layoutRef.current = next;
      saveLayout(next);
      return next;
    });
  }, []);

  const resetSidebarWidth = useCallback(() => {
    setSidebarWidth(createDefaultLayout().sidebar.width, true);
  }, [setSidebarWidth]);

  const updateSplitView = useCallback(
    (view: SplitViewKey, updater: (prev: SplitViewLayout) => SplitViewLayout, commit = false) => {
      setLayout((prev) => {
        const bounds = view === 'explore' ? EXPLORE_BOUNDS : WORKSPACE_BOUNDS;
        const updated = updater(prev[view]);
        const clamped: SplitViewLayout = {
          ...updated,
          leftWidth: Math.round(Math.min(Math.max(updated.leftWidth, bounds.minLeft), bounds.maxLeft)),
          rightWidth: Math.round(Math.min(Math.max(updated.rightWidth, bounds.minRight), bounds.maxRight)),
        };
        const next: RtsLayoutState = {
          ...prev,
          [view]: clamped,
        };
        layoutRef.current = next;
        if (commit) saveLayout(next);
        return next;
      });
    },
    [],
  );

  const togglePaneCollapsed = useCallback(
    (view: SplitViewKey, side: 'left' | 'right') => {
      updateSplitView(
        view,
        (prev) => {
          const key = side === 'left' ? 'leftCollapsed' : 'rightCollapsed';
          const nextCollapsed = !prev[key];
          return {
            ...prev,
            [key]: nextCollapsed,
            maximized: nextCollapsed && prev.maximized === side ? null : prev.maximized,
          };
        },
        true,
      );
    },
    [updateSplitView],
  );

  const togglePaneMaximized = useCallback(
    (view: SplitViewKey, pane: PaneId) => {
      updateSplitView(
        view,
        (prev) => {
          const nextMax = prev.maximized === pane ? null : pane;
          return {
            ...prev,
            maximized: nextMax,
            leftCollapsed: nextMax === 'left' ? false : prev.leftCollapsed,
            rightCollapsed: nextMax === 'right' ? false : prev.rightCollapsed,
          };
        },
        true,
      );
    },
    [updateSplitView],
  );

  const clearMaximized = useCallback((view?: SplitViewKey) => {
    setLayout((prev) => {
      const next: RtsLayoutState = {
        ...prev,
        explore: !view || view === 'explore' ? { ...prev.explore, maximized: null } : prev.explore,
        workspace: !view || view === 'workspace' ? { ...prev.workspace, maximized: null } : prev.workspace,
      };
      layoutRef.current = next;
      saveLayout(next);
      return next;
    });
  }, []);

  const resetLayout = useCallback(() => {
    const fresh = createDefaultLayout();
    layoutRef.current = fresh;
    setLayout(fresh);
    saveLayout(fresh);
  }, []);

  return (
    <LayoutContext.Provider
      value={{
        layout,
        isCompact,
        isMobile,
        viewportWidth,
        setSidebarWidth,
        toggleSidebarCollapsed,
        setSidebarCollapsed,
        resetSidebarWidth,
        updateSplitView,
        togglePaneCollapsed,
        togglePaneMaximized,
        clearMaximized,
        commitLayout,
        resetLayout,
      }}
    >
      {children}
    </LayoutContext.Provider>
  );
};

export function useLayout(): LayoutContextValue {
  const ctx = useContext(LayoutContext);
  if (!ctx) throw new Error('useLayout must be used within LayoutProvider');
  return ctx;
}

export function useElementWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState<number>(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setWidth(el.clientWidth);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [ref]);

  return width;
}
