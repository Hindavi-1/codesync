import { useCallback } from 'react';

/**
 * A draggable divider between two panes (IDE-style). While dragging it reports the pane size,
 * clamped to [min, max], through onChange.
 *
 * orientation: 'vertical'   → a vertical bar you drag left/right (resizes a pane's width).
 *              'horizontal' → a horizontal bar you drag up/down (resizes a pane's height).
 * invert:      true when the pane grows as the pointer moves toward the start edge
 *              (right sidebar dragged left, bottom panel dragged up).
 */
export default function Splitter({ orientation, value, min, max, invert = false, onChange }) {
  const onDown = useCallback((e) => {
    e.preventDefault();
    const axis = orientation === 'vertical' ? 'clientX' : 'clientY';
    const startPtr = e[axis];
    const startVal = value;
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    document.body.classList.add('resizing', orientation === 'vertical' ? 'col' : 'row');

    const onMove = (ev) => {
      const delta = (ev[axis] - startPtr) * (invert ? -1 : 1);
      onChange(Math.max(min, Math.min(max, Math.round(startVal + delta))));
    };
    const onUp = () => {
      target.releasePointerCapture?.(e.pointerId);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      document.body.classList.remove('resizing', orientation === 'vertical' ? 'col' : 'row');
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
  }, [orientation, value, min, max, invert, onChange]);

  return (
    <div
      className={`splitter ${orientation}`}
      onPointerDown={onDown}
      role="separator"
      aria-orientation={orientation === 'vertical' ? 'vertical' : 'horizontal'}
    />
  );
}
