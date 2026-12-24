import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSidebarWidth,
  clampThreeColumnSizes,
  createDefaultLayout,
  deserializeLayout,
  EXPLORE_BOUNDS,
  LAYOUT_STORAGE_KEY,
  loadLayout,
  saveLayout,
  SIDEBAR_BOUNDS,
  type StorageLike,
} from '../src/lib/layout.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

describe('@observatory/app-web workspace layout state', () => {
  it('round-trips valid layout state under rts.layout.v1', () => {
    const storage = createMemoryStorage();
    const state = createDefaultLayout();
    state.sidebar.width = 240;
    state.sidebar.collapsed = true;
    state.explore.leftWidth = 300;
    state.explore.rightCollapsed = true;
    state.workspace.maximized = 'center';

    saveLayout(state, storage);
    assert.ok(storage.store.has(LAYOUT_STORAGE_KEY));

    const restored = loadLayout(storage);
    assert.deepEqual(restored, state);
  });

  it('defensively deserializes malformed, out-of-range, or wrong-version payloads', () => {
    const defaults = createDefaultLayout();

    assert.deepEqual(deserializeLayout(null), defaults);
    assert.deepEqual(deserializeLayout('garbage'), defaults);
    assert.deepEqual(deserializeLayout({ version: 99, sidebar: { width: 200 } }), defaults);

    const sanitized = deserializeLayout({
      version: 1,
      sidebar: { width: 9999, collapsed: 'yes' },
      explore: {
        leftWidth: -50,
        rightWidth: Number.NaN,
        leftCollapsed: true,
        rightCollapsed: 123,
        maximized: 'bogus',
      },
      workspace: {
        leftWidth: 250,
        rightWidth: 500,
        maximized: 'right',
      },
    });

    assert.equal(sanitized.sidebar.width, SIDEBAR_BOUNDS.max);
    assert.equal(sanitized.sidebar.collapsed, false);
    assert.equal(sanitized.explore.leftWidth, EXPLORE_BOUNDS.minLeft);
    assert.equal(sanitized.explore.rightWidth, EXPLORE_BOUNDS.defaultRight);
    assert.equal(sanitized.explore.leftCollapsed, true);
    assert.equal(sanitized.explore.rightCollapsed, false);
    assert.equal(sanitized.explore.maximized, null);
    assert.equal(sanitized.workspace.leftWidth, 250);
    assert.equal(sanitized.workspace.rightWidth, 500);
    assert.equal(sanitized.workspace.maximized, 'right');
  });

  it('recovers silently from corrupted JSON and throwing storage', () => {
    const corrupt = createMemoryStorage({ [LAYOUT_STORAGE_KEY]: '{bad json' });
    const recovered = loadLayout(corrupt);
    assert.deepEqual(recovered, createDefaultLayout());
    assert.equal(corrupt.store.has(LAYOUT_STORAGE_KEY), false);

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    assert.deepEqual(loadLayout(throwing), createDefaultLayout());
    assert.doesNotThrow(() => saveLayout(createDefaultLayout(), throwing));
  });

  it('proportionally clamps three-column sizes to preserve MIN_CENTER', () => {
    const clamped = clampThreeColumnSizes(800, 350, 400, true, true, EXPLORE_BOUNDS);
    // 800 - 320 (minCenter) - 12 (2 splitters) = 468 available for left + right
    assert.ok(clamped.left + clamped.right <= 469);
    assert.ok(clamped.left > 0 && clamped.right > 0);

    const leftOnly = clampThreeColumnSizes(1200, 260, 310, true, false, EXPLORE_BOUNDS);
    assert.equal(leftOnly.left, 260);
    assert.equal(leftOnly.right, 0);

    assert.equal(clampSidebarWidth(400, 1200), SIDEBAR_BOUNDS.max);
    assert.equal(clampSidebarWidth(100, 1200), SIDEBAR_BOUNDS.min);
  });
});
