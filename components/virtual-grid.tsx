"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface VirtualGridProps<T> {
  items: T[];
  children: (item: T) => ReactNode;
}

const INITIAL_ROWS = { columns: 1, rowHeight: 0, startRow: 0, endRow: 30 };

export function VirtualGrid<T>({ items, children }: VirtualGridProps<T>) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(INITIAL_ROWS);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const update = () => {
      const cardHeight = grid.firstElementChild?.getBoundingClientRect().height ?? 0;
      if (cardHeight === 0) return;

      const style = getComputedStyle(grid);
      const columns = style.gridTemplateColumns.split(" ").length;
      const rowHeight = cardHeight + parseFloat(style.rowGap);
      const gridTop = grid.getBoundingClientRect().top;
      const viewport = window.innerHeight;
      const startRow = Math.max(0, Math.floor((-gridTop - viewport) / rowHeight));
      const endRow = Math.max(startRow + 1, Math.ceil((viewport * 2 - gridTop) / rowHeight));

      setRows((prev) =>
        prev.columns === columns &&
        prev.rowHeight === rowHeight &&
        prev.startRow === startRow &&
        prev.endRow === endRow
          ? prev
          : { columns, rowHeight, startRow, endRow }
      );
    };

    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(grid);
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
    };
  }, []);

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
