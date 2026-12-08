import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Inspector } from './Inspector/Inspector';
import { TablePanel } from './Table/TablePanel';

const MIN = 140;
const HANDLE = 12;

/**
 * Wide windows: the inspector and the table as two boxes in one 520 px column, so the charts and
 * the table are visible together. The inspector takes the height of its content and the table
 * the rest. Dragging the handle between them sets the height of the inspector instead (it then
 * scrolls when it is shorter than its content); a double click goes back to automatic.
 */
export function RightColumn() {
  const column = useRef<HTMLDivElement>(null);
  const [inspectorHeight, setInspectorHeight] = useState<number | null>(null);
  const current = () => column.current?.firstElementChild?.getBoundingClientRect().height ?? 300;
  const clamp = (h: number) => {
    const max = (column.current?.clientHeight ?? 800) - MIN - HANDLE;
    return Math.round(Math.max(MIN, Math.min(max, h)));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Without this the browser starts a text selection instead of a drag.
    e.preventDefault();
    const start = { y: e.clientY, height: current() };
    const move = (ev: globalThis.PointerEvent) =>
      setInspectorHeight(clamp(start.height + ev.clientY - start.y));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    setInspectorHeight(clamp(current() + (e.key === 'ArrowDown' ? 40 : -40)));
  };
  return (
    <div ref={column} className="flex w-[520px] shrink-0 flex-col py-3 pr-3">
      <Inspector docked height={inspectorHeight} />
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the inspector and the table"
        tabIndex={0}
        title="Drag to resize. Double-click to fit the inspector again."
        onPointerDown={onPointerDown}
        onDoubleClick={() => setInspectorHeight(null)}
        onKeyDown={onKeyDown}
        className="group flex shrink-0 cursor-row-resize touch-none items-center justify-center rounded focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        style={{ height: HANDLE }}
      >
        <span className="h-[3px] w-10 rounded-full bg-border group-hover:bg-muted group-active:bg-accent" />
      </div>
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-panel"
        style={{ minHeight: MIN }}
      >
        <TablePanel compact />
      </div>
    </div>
  );
}
