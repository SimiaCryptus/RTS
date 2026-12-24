import React, { useEffect, useRef, useState } from 'react';
import { Check, LayoutGrid, RotateCcw } from 'lucide-react';
import type { NavTab } from '../lib/url-state';
import { useLayout } from './LayoutContext';

interface LayoutMenuProps {
  activeNav: NavTab;
}

interface MenuEntry {
  id: string;
  label: string;
  checked?: boolean;
  action: () => void;
}

export const LayoutMenu: React.FC<LayoutMenuProps> = ({ activeNav }) => {
  const {
    layout,
    isCompact,
    toggleSidebarCollapsed,
    togglePaneCollapsed,
    clearMaximized,
    resetLayout,
  } = useLayout();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const items: Array<MenuEntry | 'separator'> = [];

  if (!isCompact) {
    items.push({
      id: 'sidebar',
      label: 'Navigation Sidebar',
      checked: !layout.sidebar.collapsed,
      action: toggleSidebarCollapsed,
    });
  }

  if (activeNav === 'explore') {
    items.push(
      {
        id: 'explore-left',
        label: 'Catalog Browser',
        checked: !layout.explore.leftCollapsed,
        action: () => togglePaneCollapsed('explore', 'left'),
      },
      {
        id: 'explore-right',
        label: 'Statistical Inspector',
        checked: !layout.explore.rightCollapsed,
        action: () => togglePaneCollapsed('explore', 'right'),
      },
    );
    if (layout.explore.maximized) {
      items.push({
        id: 'explore-unmax',
        label: 'Restore Maximized Pane',
        action: () => clearMaximized('explore'),
      });
    }
  } else if (activeNav === 'workspace') {
    items.push(
      {
        id: 'workspace-left',
        label: 'Workspace File Tree',
        checked: !layout.workspace.leftCollapsed,
        action: () => togglePaneCollapsed('workspace', 'left'),
      },
      {
        id: 'workspace-right',
        label: 'Output Deck',
        checked: !layout.workspace.rightCollapsed,
        action: () => togglePaneCollapsed('workspace', 'right'),
      },
    );
    if (layout.workspace.maximized) {
      items.push({
        id: 'workspace-unmax',
        label: 'Restore Maximized Pane',
        action: () => clearMaximized('workspace'),
      });
    }
  }

  if (items.length > 0) items.push('separator');
  items.push({
    id: 'reset',
    label: 'Reset layout',
    action: resetLayout,
  });

  useEffect(() => {
    if (!open) return;
    const firstBtn = menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    firstBtn?.focus();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'Tab') {
      closeMenu(false);
    } else if (e.key === 'ArrowDown' && buttons.length > 0) {
      e.preventDefault();
      buttons[(idx + 1) % buttons.length]?.focus();
    } else if (e.key === 'ArrowUp' && buttons.length > 0) {
      e.preventDefault();
      buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === 'Home' && buttons.length > 0) {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === 'End' && buttons.length > 0) {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  return (
    <div className="layout-menu-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="btn sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="rts-layout-menu"
        title="Show/hide panes or reset layout"
        onClick={() => setOpen((prev) => !prev)}
      >
        <LayoutGrid size={13} />
        <span className="topbar-btn-label">Layout</span>
      </button>

      {open && (
        <div
          ref={menuRef}
          id="rts-layout-menu"
          role="menu"
          aria-label="Layout and panes"
          className="layout-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, idx) => {
            if (item === 'separator') {
              return <hr key={`sep-${idx}`} role="separator" className="layout-menu-sep" />;
            }
            const isCheck = item.checked !== undefined;
            return (
              <button
                key={item.id}
                type="button"
                role={isCheck ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={isCheck ? item.checked : undefined}
                className="layout-menu-item"
                onClick={() => {
                  item.action();
                  closeMenu(true);
                }}
              >
                <span className="layout-menu-check" aria-hidden="true">
                  {item.id === 'reset' ? (
                    <RotateCcw size={12} />
                  ) : isCheck && item.checked ? (
                    <Check size={12} />
                  ) : null}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
