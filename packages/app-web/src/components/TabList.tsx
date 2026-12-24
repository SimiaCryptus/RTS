import React, { useRef } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  controls?: string;
  disabled?: boolean;
}

export interface TabListProps<T extends string = string> {
  ariaLabel: string;
  items: readonly TabItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  idPrefix: string;
  className?: string;
  style?: React.CSSProperties;
}

export function TabList<T extends string>({
  ariaLabel,
  items,
  activeId,
  onSelect,
  idPrefix,
  className = 'tabs-strip',
  style,
}: TabListProps<T>): React.ReactElement {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const enabledIndices = items
      .map((item, idx) => (item.disabled ? -1 : idx))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length === 0) return;

    const currentIdx = items.findIndex((item) => item.id === activeId);
    const pos = enabledIndices.indexOf(currentIdx);
    let nextIdx: number | null = null;

    if (e.key === 'ArrowRight') {
      nextIdx = enabledIndices[(pos + 1) % enabledIndices.length];
    } else if (e.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      nextIdx = enabledIndices[0];
    } else if (e.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIdx !== null) {
      e.preventDefault();
      const target = items[nextIdx];
      onSelect(target.id);
      refs.current[nextIdx]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={className}
      style={style}
      onKeyDown={handleKeyDown}
    >
      {items.map((item, idx) => {
        const selected = item.id === activeId;
        const tabId = `${idPrefix}-tab-${item.id}`;
        const panelId = item.controls ?? `${idPrefix}-panel-${item.id}`;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            id={tabId}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            className={`tab ${selected ? 'active' : ''}`}
            onClick={() => onSelect(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
