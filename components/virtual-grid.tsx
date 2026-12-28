"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

interface VirtualGridProps<T> {
  items: T[];
  scrollRef?: RefObject<HTMLElement | null>;
  children: (item: T) => ReactNode;
}

const INITIAL_ROWS = { columns: 2, rowHeight: 0, startRow: 0, endRow: 8 };

export function VirtualGrid<T>({ items, scrollRef, children }: VirtualGridProps<T>) {
  const gridRef = useRef<HTMLDivElement>(null);
  const metricsRef = useRef({ columns: 2, rowHeight: 0 });
  const rafRef = useRef<number | null>(null);
  const [rows, setRows] = useState(INITIAL_ROWS);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const scrollTarget = scrollRef?.current ?? window;

    const updateRange = () => {
      const { columns, rowHeight } = metricsRef.current;
      if (rowHeight === 0) return;

      const gridTop = grid.getBoundingClientRect().top;
      const viewport = window.innerHeight;
      const isNarrow = window.innerWidth < 640;
      const overscanTop = isNarrow ? viewport * 0.6 : viewport;
      const overscanBottom = isNarrow ? viewport * 1.1 : viewport * 1.6;
      const startRow = Math.max(0, Math.floor((-gridTop - overscanTop) / rowHeight));
      const endRow = Math.max(
        startRow + 1,
        Math.ceil((viewport + overscanBottom - gridTop) / rowHeight)
      );

      setRows((prev) =>
        prev.columns === columns &&
        prev.rowHeight === rowHeight &&
        prev.startRow === startRow &&
        prev.endRow === endRow
          ? prev
          : { columns, rowHeight, startRow, endRow }
      );
    };

    const measure = () => {
      const firstChild = grid.firstElementChild;
      const cardHeight = firstChild?.getBoundingClientRect().height ?? 0;
      if (cardHeight === 0) return;

      const style = getComputedStyle(grid);
      const columns = Math.max(
        1,
        style.gridTemplateColumns.split(" ").filter(Boolean).length
      );
      const rowHeight = cardHeight + (parseFloat(style.rowGap) || 0);
      metricsRef.current = { columns, rowHeight };
      updateRange();
    };

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (metricsRef.current.rowHeight === 0) {
          measure();
        } else {
          updateRange();
        }
      });
    };

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(grid);
    scrollTarget.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure, { passive: true });

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      resizeObserver.disconnect();
      scrollTarget.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
    };
  }, [scrollRef, items.length]);

  const { columns, rowHeight } = rows;
  const totalRows = Math.ceil(items.length / columns);
  const startRow = Math.min(rows.startRow, Math.max(0, totalRows - 1));
  const endRow = Math.min(Math.max(rows.endRow, startRow + 1), totalRows);

  return (
    <div
      ref={gridRef}
      className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5"
      style={{
        paddingTop: startRow * rowHeight,
        paddingBottom: (totalRows - endRow) * rowHeight,
      }}
    >
      {items.slice(startRow * columns, endRow * columns).map(children)}
    </div>
  );
}
