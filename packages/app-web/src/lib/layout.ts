export const LAYOUT_STORAGE_KEY = 'rts.layout.v1';

export type PaneId = 'left' | 'center' | 'right';

export interface SplitViewLayout {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  maximized: PaneId | null;
}

export interface RtsLayoutState {
  version: 1;
  sidebar: {
    width: number;
    collapsed: boolean;
  };
  explore: SplitViewLayout;
  workspace: SplitViewLayout;
}

export const SPLITTER_SIZE = 6;

export const SIDEBAR_BOUNDS = {
  min: 140,
  max: 320,
  defaultWidth: 176,
} as const;

export const EXPLORE_BOUNDS = {
  minLeft: 180,
  maxLeft: 460,
  defaultLeft: 245,
  minRight: 220,
  maxRight: 520,
  defaultRight: 310,
  minCenter: 320,
} as const;

export const WORKSPACE_BOUNDS = {
  minLeft: 160,
  maxLeft: 420,
  defaultLeft: 220,
  minRight: 260,
  maxRight: 720,
  defaultRight: 420,
  minCenter: 320,
} as const;

export function createDefaultLayout(): RtsLayoutState {
  return {
    version: 1,
    sidebar: {
      width: SIDEBAR_BOUNDS.defaultWidth,
      collapsed: false,
    },
    explore: {
      leftWidth: EXPLORE_BOUNDS.defaultLeft,
      rightWidth: EXPLORE_BOUNDS.defaultRight,
      leftCollapsed: false,
      rightCollapsed: false,
      maximized: null,
    },
    workspace: {
      leftWidth: WORKSPACE_BOUNDS.defaultLeft,
      rightWidth: WORKSPACE_BOUNDS.defaultRight,
      leftCollapsed: false,
      rightCollapsed: false,
      maximized: null,
    },
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function clampSidebarWidth(width: number, viewportWidth?: number): number {
  const maxByViewport =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.min(SIDEBAR_BOUNDS.max, Math.floor(viewportWidth * 0.32))
      : SIDEBAR_BOUNDS.max;
  return Math.round(clamp(width, SIDEBAR_BOUNDS.min, maxByViewport));
}

export interface ThreeColumnClampOptions {
  minLeft: number;
  maxLeft: number;
  minRight: number;
  maxRight: number;
  minCenter: number;
  splitterSize?: number;
}

/**
 * Proportionally clamps left and right pane widths so the center pane always
 * retains at least `minCenter` pixels (following the tartlet panels.ts rule).
 */
export function clampThreeColumnSizes(
  containerWidth: number,
  desiredLeft: number,
  desiredRight: number,
  hasLeft: boolean,
  hasRight: boolean,
  opts: ThreeColumnClampOptions,
): { left: number; right: number } {
  const splitter = opts.splitterSize ?? SPLITTER_SIZE;
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return {
      left: hasLeft ? Math.round(clamp(desiredLeft, opts.minLeft, opts.maxLeft)) : 0,
      right: hasRight ? Math.round(clamp(desiredRight, opts.minRight, opts.maxRight)) : 0,
    };
  }

  let l = hasLeft
    ? clamp(desiredLeft, opts.minLeft, Math.min(opts.maxLeft, containerWidth * 0.45))
    : 0;
  let r = hasRight
    ? clamp(desiredRight, opts.minRight, Math.min(opts.maxRight, containerWidth * 0.5))
    : 0;

  const splitterTotal = (hasLeft ? splitter : 0) + (hasRight ? splitter : 0);
  const avail = containerWidth - opts.minCenter - splitterTotal;

  if (l + r > avail && l + r > 0) {
    const scale = Math.max(avail, 0) / (l + r);
    l *= scale;
    r *= scale;
  }

  return {
    left: hasLeft ? Math.round(l) : 0,
    right: hasRight ? Math.round(r) : 0,
  };
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
}

function readFiniteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function readBoolean(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function readPaneId(v: unknown): PaneId | null {
  return v === 'left' || v === 'center' || v === 'right' ? v : null;
}

function deserializeSplitView(
  raw: unknown,
  defaults: SplitViewLayout,
  bounds: { minLeft: number; maxLeft: number; minRight: number; maxRight: number },
): SplitViewLayout {
  const r = asRecord(raw);
  return {
    leftWidth: Math.round(clamp(readFiniteNumber(r.leftWidth, defaults.leftWidth), bounds.minLeft, bounds.maxLeft)),
    rightWidth: Math.round(clamp(readFiniteNumber(r.rightWidth, defaults.rightWidth), bounds.minRight, bounds.maxRight)),
    leftCollapsed: readBoolean(r.leftCollapsed, defaults.leftCollapsed),
    rightCollapsed: readBoolean(r.rightCollapsed, defaults.rightCollapsed),
    maximized: readPaneId(r.maximized),
  };
}

export function deserializeLayout(raw: unknown): RtsLayoutState {
  const defaults = createDefaultLayout();
  if (typeof raw !== 'object' || raw === null) return defaults;
  const root = raw as Record<string, unknown>;
  if (root.version !== undefined && root.version !== 1) return defaults;

  const sb = asRecord(root.sidebar);
  return {
    version: 1,
    sidebar: {
      width: clampSidebarWidth(readFiniteNumber(sb.width, defaults.sidebar.width)),
      collapsed: readBoolean(sb.collapsed, defaults.sidebar.collapsed),
    },
    explore: deserializeSplitView(root.explore, defaults.explore, EXPLORE_BOUNDS),
    workspace: deserializeSplitView(root.workspace, defaults.workspace, WORKSPACE_BOUNDS),
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function loadLayout(storage?: StorageLike | null): RtsLayoutState {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return createDefaultLayout();
  try {
    const raw = store.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return createDefaultLayout();
    const parsed: unknown = JSON.parse(raw);
    return deserializeLayout(parsed);
  } catch {
    try {
      store.removeItem?.(LAYOUT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return createDefaultLayout();
  }
}

export function saveLayout(state: RtsLayoutState, storage?: StorageLike | null): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota / sandboxed iframe errors
  }
}
