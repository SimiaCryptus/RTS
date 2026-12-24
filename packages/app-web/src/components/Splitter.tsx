import React, { useRef, useState } from 'react';

export interface SplitterProps {
  /** 'vertical' splits left/right columns; 'horizontal' splits top/bottom rows. */
  orientation?: 'vertical' | 'horizontal';
  /** Accessible label, e.g. "Resize navigation sidebar". */
  label: string;
  /** Current size in pixels (used for aria-valuenow). */
  valueNow?: number;
  valueMin?: number;
  valueMax?: number;
  /**
   * Direction multiplier for pointer and arrow-key deltas:
   *  1 = dragging right/down grows the controlled pane (e.g. left sidebar/pane)
   * -1 = dragging left/up grows the controlled pane (e.g. right inspector pane)
   */
  direction?: 1 | -1;
  /** Called during drag with delta in px from pointerdown start, or on keydown with incremental delta. */
  onDelta: (deltaPx: number, mode: 'absolute-from-start' | 'step') => void;
  /** Called on pointerdown before drag begins so caller can snapshot starting width. */
  onDragStart?: () => void;
  /** Called once on pointerup / pointercancel or after keyboard resize to persist layout. */
  onCommit: () => void;
  /** Called on double-click (or Home key) to reset the split size to default. */
  onReset: () => void;
  hidden?: boolean;
  className?: string;
}

export const Splitter: React.FC<SplitterProps> = ({
  orientation = 'vertical',
  label,
  valueNow,
  valueMin,
  valueMax,
  direction = 1,
  onDelta,
  onDragStart,
  onCommit,
  onReset,
  hidden = false,
  className = '',
}) => {
  const [active, setActive] = useState(false);
  const startCoordRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    startCoordRef.current = orientation === 'vertical' ? e.clientX : e.clientY;
    setActive(true);
    document.body.classList.add('is-resizing');
    if (orientation === 'horizontal') {
      document.body.classList.add('is-resizing-row');
    }
    onDragStart?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    const coord = orientation === 'vertical' ? e.clientX : e.clientY;
    const rawDelta = coord - startCoordRef.current;
    onDelta(rawDelta * direction, 'absolute-from-start');
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointerIdRef.current = null;
    setActive(false);
    document.body.classList.remove('is-resizing', 'is-resizing-row');
    onCommit();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    if (orientation === 'vertical') {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onDelta(step * direction, 'step');
        onCommit();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onDelta(-step * direction, 'step');
        onCommit();
      } else if (e.key === 'Home') {
        e.preventDefault();
        onReset();
      }
    } else {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onDelta(step * direction, 'step');
        onCommit();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onDelta(-step * direction, 'step');
        onCommit();
      } else if (e.key === 'Home') {
        e.preventDefault();
        onReset();
      }
    }
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={valueNow !== undefined ? Math.round(valueNow) : undefined}
      aria-valuemin={valueMin}
      aria-valuemax={valueMax}
      tabIndex={hidden ? -1 : 0}
      hidden={hidden}
      title={`${label} (drag, Arrow keys, or double-click to reset)`}
      className={`splitter splitter-${orientation} ${active ? 'is-active' : ''} ${className}`.trim()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={(e) => {
        e.preventDefault();
        onReset();
      }}
    />
  );
};
