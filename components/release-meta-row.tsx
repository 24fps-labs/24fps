"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

interface ReleaseMetaRowProps {
  resolutions: string[];
  releaseTags?: string | null;
  sizeLabel?: string | null;
  className?: string;
}

const EXPAND_EASE = [0.25, 0.1, 0.35, 1] as const;

export function ReleaseMetaRow({
  resolutions,
  releaseTags,
  sizeLabel,
  className,
}: ReleaseMetaRowProps) {
  const tag = releaseTags?.trim() || null;
  const cleanSize = sizeLabel?.trim() || null;
  const hasTagsOrRes = resolutions.length > 0 || Boolean(tag);

  const rowRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!tag || expanded) return;

    const textEl = textRef.current;
    const rowEl = rowRef.current;
    if (!textEl || !rowEl) return;

    const measure = () => {
      const truncated = textEl.scrollWidth > textEl.clientWidth + 1;
      setIsTruncated((prev) => (prev === truncated ? prev : truncated));
    };

    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(rowEl);
    observer.observe(textEl);
    return () => observer.disconnect();
  }, [tag, expanded, resolutions.length, cleanSize]);

  const isInteractive = isTruncated || expanded;

  return (
    <div className={cn("min-w-0", className)}>
      <div
        ref={rowRef}
        className="flex w-full min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground"
      >
        {resolutions.map((res) => (
          <span
            key={res}
            className="shrink-0 whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground/90 border border-border/50"
          >
            {res}
          </span>
        ))}

        {tag && (
          <button
            type="button"
            disabled={!isInteractive}
            aria-expanded={isInteractive ? expanded : undefined}
            title={!expanded && isTruncated ? tag : undefined}
            onClick={(e) => {
              if (!isInteractive) return;
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            onKeyDown={(e) => {
              if (!isInteractive) return;
              if (e.key === "Enter" || e.key === " ") {
                e.stopPropagation();
              }
            }}
            className={cn(
              "inline-flex min-w-0 max-w-fit items-center gap-1 rounded-md bg-muted/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground border border-border/40 transition-colors",
              isInteractive
                ? "cursor-pointer hover:bg-muted hover:text-foreground hover:border-border/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                : "cursor-default"
            )}
          >
            <span ref={textRef} className="truncate">
              {expanded ? "Details" : tag}
            </span>
            {isInteractive && (
              <motion.span
                initial={false}
                animate={{ rotate: expanded ? 180 : 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="inline-flex shrink-0 items-center"
              >
                <ChevronDown size={10} />
              </motion.span>
            )}
          </button>
        )}

        {hasTagsOrRes && cleanSize && (
          <span aria-hidden="true" className="h-3 w-px shrink-0 bg-border/80" />
        )}

        {cleanSize && (
          <span className="shrink-0 whitespace-nowrap tabular-nums">
            {cleanSize}
          </span>
        )}
      </div>

      <AnimatePresence initial={false}>
        {expanded && tag && (
          <motion.div
            key="expanded-release-tags"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              height: { duration: 0.22, ease: EXPAND_EASE },
              opacity: { duration: 0.16 },
            }}
            className="overflow-hidden"
          >
            <div className="pt-1.5">
              <span className="inline-block max-w-full rounded-md bg-muted/70 px-2 py-1 text-[10px] font-medium leading-relaxed text-foreground/85 border border-border/50">
                {tag}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
