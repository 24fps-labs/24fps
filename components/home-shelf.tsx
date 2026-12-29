"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface HomeShelfProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  seeAllLabel?: string;
  onSeeAll?: () => void;
  children: ReactNode;
  className?: string;
}

export function HomeShelf({
  title,
  subtitle,
  actionLabel,
  onAction,
  seeAllLabel,
  onSeeAll,
  children,
  className,
}: HomeShelfProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateScrollState)
        : null;
    observer?.observe(el);
    window.addEventListener("resize", updateScrollState);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState, children]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(320, el.clientWidth * 0.8),
      behavior: "smooth",
    });
  };

  return (
    <section className={cn("space-y-2.5", className)}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-foreground">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
          >
            <span>{actionLabel}</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      <div className="relative group/shelf">
        {canScrollLeft && (
          <button
            type="button"
            aria-label={`Scroll ${title} left`}
            onClick={() => scrollByPage(-1)}
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full bg-background/85 text-foreground shadow-lg border border-border/70 backdrop-blur-md opacity-0 group-hover/shelf:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-background cursor-pointer"
          >
            <ChevronLeft size={18} />
          </button>
        )}

        <div
          ref={scrollerRef}
          onScroll={updateScrollState}
          className="-mx-2 -mt-2 -mb-1 flex gap-3 overflow-x-auto px-2 pt-2 pb-3 scroll-pl-2 scroll-pr-2 snap-x snap-mandatory scrollbar-hide"
        >
          {children}

          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="shrink-0 snap-start w-[144px] sm:w-[168px] aspect-2/3 rounded-xl border border-dashed border-border/80 bg-card/50 hover:bg-card hover:border-primary/50 transition-all flex flex-col items-center justify-center gap-2.5 text-center px-3 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/12 text-primary group-hover:scale-105 transition-transform">
                <ArrowRight size={18} />
              </span>
              <span className="text-sm font-semibold text-foreground">
                {seeAllLabel || "See all"}
              </span>
            </button>
          )}
        </div>

        {canScrollRight && (
          <button
            type="button"
            aria-label={`Scroll ${title} right`}
            onClick={() => scrollByPage(1)}
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full bg-background/85 text-foreground shadow-lg border border-border/70 backdrop-blur-md opacity-0 group-hover/shelf:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-background cursor-pointer"
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </section>
  );
}
