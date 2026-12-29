"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronLeft, ChevronRight, Clock, Film, Play, Tv } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useResolvedBackdrop } from "@/components/media-detail-drawer";
import { HeroBannerSkeleton } from "@/components/skeletons";
import { extractBannerThemeColors } from "@/lib/banner-color";
import { cn, tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
import type { MovieGroup, TvShowItem } from "@/lib/types";

export interface BannerItem {
  key: string;
  kind: "movie" | "tv";
  mediaId: number;
  tmdbId: number;
  title: string;
  year: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string | null;
  genres?: string[] | null;
  runtimeMinutes?: number | null;
  percent?: number;
  completed?: boolean;
}

function formatRuntime(minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const AUTO_ADVANCE_MS = 4500;
const EDGE_ZONE_MAX_PX = 112;
const SWIPE_THRESHOLD_PX = 48;

const SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    x: dir > 0 ? "100%" : "-100%",
    opacity: 0.75,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? "-100%" : "100%",
    opacity: 0.75,
  }),
};

const TEXT_VARIANTS = {
  enter: (dir: number) => ({
    x: dir > 0 ? 28 : -28,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -20 : 20,
    opacity: 0,
  }),
};

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickRandomBannerItems(
  items: BannerItem[],
  count = 5
): BannerItem[] {
  if (items.length === 0) return [];
  const withBackdrop = shuffleArray(items.filter((i) => Boolean(i.backdropUrl)));
  const withoutBackdrop = shuffleArray(items.filter((i) => !i.backdropUrl));
  return [...withBackdrop, ...withoutBackdrop].slice(0, Math.min(count, items.length));
}

export function moviesToBannerItems(movies: MovieGroup[]): BannerItem[] {
  return movies.map((m) => ({
    key: `movie:${m.media_id}`,
    kind: "movie",
    mediaId: m.media_id,
    tmdbId: m.tmdb_id,
    title: m.title,
    year: m.year,
    posterUrl: m.poster_url,
    backdropUrl: m.backdrop_url,
    overview: m.overview,
    percent: m.percent,
    completed: m.completed,
  }));
}

export function tvShowsToBannerItems(shows: TvShowItem[]): BannerItem[] {
  return shows.map((s) => ({
    key: `tv:${s.media_id}`,
    kind: "tv",
    mediaId: s.media_id,
    tmdbId: s.tmdb_id,
    title: s.show_title,
    year: s.start_year,
    posterUrl: s.poster_url,
    backdropUrl: s.backdrop_url,
    overview: s.overview,
  }));
}

function toBannerBackdropUrl(raw: string): string {
  return tmdbSizedUrl(raw, "original");
}

function heroBackdropSrcSet(raw: string): string | undefined {
  if (!raw.includes("image.tmdb.org/t/p/")) return undefined;
  return `${tmdbSizedUrl(raw, "w780")} 780w, ${tmdbSizedUrl(raw, "w1280")} 1280w, ${tmdbSizedUrl(raw, "original")} 1920w`;
}

function BannerSlideBackdrop({
  item,
  priority = false,
}: {
  item: BannerItem;
  priority?: boolean;
}) {
  const backdropUrl = useResolvedBackdrop(item.tmdbId, item.kind, item.backdropUrl);

  if (backdropUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={toBannerBackdropUrl(backdropUrl)}
        srcSet={heroBackdropSrcSet(backdropUrl)}
        sizes="100vw"
        alt=""
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        draggable={false}
        className="h-full w-full object-cover object-[center_22%] select-none"
      />
    );
  }

  if (item.posterUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={tmdbSizedUrl(item.posterUrl, "w500")}
        srcSet={tmdbPosterSrcSet(item.posterUrl)}
        sizes="100vw"
        alt=""
        decoding="async"
        fetchPriority={priority ? "high" : "auto"}
        draggable={false}
        className="h-full w-full object-cover object-center scale-110 blur-xl sm:blur-2xl opacity-75 select-none"
      />
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/60 via-card to-background text-muted-foreground/20">
      {item.kind === "tv" ? <Tv size={72} /> : <Film size={72} />}
    </div>
  );
}

interface HeroBannerProps {
  items: BannerItem[];
  isLoading: boolean;
  paused?: boolean;
  preloadColors?: boolean;
  onActiveItemChange?: (item: BannerItem | null) => void;
  onSelect: (item: BannerItem) => void;
}

export const HeroBanner = memo(function HeroBanner({
  items,
  isLoading,
  paused = false,
  preloadColors = false,
  onActiveItemChange,
  onSelect,
}: HeroBannerProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const pointerStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const [slideState, setSlideState] = useState<{ index: number; direction: number }>({
    index: 0,
    direction: 1,
  });
  const [hoveredEdge, setHoveredEdge] = useState<"left" | "right" | null>(null);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [isInView, setIsInView] = useState(true);

  const count = items.length;
  const safeIndex = count > 0 ? slideState.index % count : 0;
  const direction = slideState.direction;
  const current = count > 0 ? items[safeIndex] : null;
  const slideKey = current?.key ?? "";

  useEffect(() => {
    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState !== "visible");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isLoading, count]);

  useEffect(() => {
    onActiveItemChange?.(current);
  }, [current, onActiveItemChange]);

  useEffect(() => {
    if (count <= 1 || !isInView) return;
    const nextItem = items[(safeIndex + 1) % count];
    if (!nextItem) return;
    if (nextItem.backdropUrl) {
      const srcSet = heroBackdropSrcSet(nextItem.backdropUrl);
      const img = new window.Image();
      img.decoding = "async";
      if (srcSet) {
        img.sizes = "100vw";
        img.srcset = srcSet;
      }
      img.src = toBannerBackdropUrl(nextItem.backdropUrl);
    }
    if (preloadColors) {
      const sampleSource = nextItem.backdropUrl || nextItem.posterUrl;
      if (sampleSource) {
        const run = () => {
          void extractBannerThemeColors(sampleSource);
        };
        if (typeof window.requestIdleCallback === "function") {
          const idleId = window.requestIdleCallback(run, { timeout: 1200 });
          return () => window.cancelIdleCallback(idleId);
        }
        const timerId = window.setTimeout(run, 250);
        return () => window.clearTimeout(timerId);
      }
    }
  }, [count, items, safeIndex, preloadColors, isInView]);

  useEffect(() => {
    if (count <= 1 || paused || isTabHidden || !isInView) return;
    const timer = window.setTimeout(() => {
      setSlideState((prev) => ({
        index: (prev.index + 1) % count,
        direction: 1,
      }));
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [count, paused, isTabHidden, isInView, safeIndex, slideKey]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setSlideState((prev) => ({
      index: (prev.index - 1 + count) % count,
      direction: -1,
    }));
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setSlideState((prev) => ({
      index: (prev.index + 1) % count,
      direction: 1,
    }));
  }, [count]);

  const handleMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (count <= 1) return;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const zoneWidth = Math.min(EDGE_ZONE_MAX_PX, rect.width * 0.2);

      if (x <= zoneWidth) {
        setHoveredEdge((prev) => (prev === "left" ? prev : "left"));
      } else if (x >= rect.width - zoneWidth) {
        setHoveredEdge((prev) => (prev === "right" ? prev : "right"));
      } else {
        setHoveredEdge((prev) => (prev === null ? prev : null));
      }
    },
    [count]
  );

  const handleMouseLeave = useCallback(() => {
    setHoveredEdge(null);
  }, []);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (count <= 1) return;
      if ((e.target as HTMLElement).closest("button")) return;
      pointerStartXRef.current = e.clientX;
      didSwipeRef.current = false;
    },
    [count]
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const startX = pointerStartXRef.current;
      pointerStartXRef.current = null;
      if (startX === null || count <= 1) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) >= SWIPE_THRESHOLD_PX) {
        didSwipeRef.current = true;
        if (dx < 0) goNext();
        else goPrev();
      }
    },
    [count, goNext, goPrev]
  );

  if (isLoading) {
    return <HeroBannerSkeleton />;
  }

  if (!current) {
    return null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <section
        ref={sectionRef}
        aria-label="Featured media"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onClick={(e) => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          if ((e.target as HTMLElement).closest("button")) return;
          onSelect(current);
        }}
        className="relative h-[460px] sm:h-[540px] lg:h-[640px] w-full overflow-hidden bg-background cursor-pointer"
      >
        <AnimatePresence initial={false} mode="sync" custom={direction}>
          <motion.div
            key={current.key}
            custom={direction}
            variants={SLIDE_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              x: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
              opacity: { duration: 0.45, ease: "easeOut" },
            }}
            className="absolute inset-0 will-change-transform"
          >
            <BannerSlideBackdrop item={current} priority={safeIndex === 0} />
          </motion.div>
        </AnimatePresence>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-linear-to-b from-black/55 via-black/20 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-3/4 sm:w-2/3 bg-linear-to-r from-black/70 via-black/30 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56 sm:h-64 bg-linear-to-t from-background via-background/45 to-transparent"
        />

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous featured title"
              className={cn(
                "pointer-events-auto absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 inline-flex items-center justify-center rounded-lg p-1 text-white/80 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition-all duration-200 hover:scale-110 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer",
                hoveredEdge === "left" ? "opacity-100" : "opacity-0"
              )}
            >
              <ChevronLeft size={34} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next featured title"
              className={cn(
                "pointer-events-auto absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 inline-flex items-center justify-center rounded-lg p-1 text-white/80 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition-all duration-200 hover:scale-110 hover:text-white focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer",
                hoveredEdge === "right" ? "opacity-100" : "opacity-0"
              )}
            >
              <ChevronRight size={34} strokeWidth={1.75} />
            </button>
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 md:px-6 pb-2 sm:pb-3">
          <div className="flex w-full items-end justify-between gap-6">
            <AnimatePresence initial={false} mode="wait" custom={direction}>
              <motion.div
                key={current.key}
                custom={direction}
                variants={TEXT_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="min-w-0 max-w-xl space-y-2.5 sm:space-y-3 pb-5 sm:pb-7"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-white/80 drop-shadow-sm">
                  <span className="inline-flex items-center gap-1 uppercase tracking-wider text-[10px] font-semibold text-white/90">
                    {current.kind === "tv" ? <Tv size={11} /> : <Film size={11} />}
                    {current.kind === "tv" ? "Series" : "Movie"}
                  </span>
                  {current.year && (
                    <>
                      <span aria-hidden="true" className="h-3 w-px bg-white/30" />
                      <span className="tabular-nums">{current.year}</span>
                    </>
                  )}
                  {formatRuntime(current.runtimeMinutes) && (
                    <>
                      <span aria-hidden="true" className="h-3 w-px bg-white/30" />
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock size={11} />
                        {formatRuntime(current.runtimeMinutes)}
                      </span>
                    </>
                  )}
                  {current.genres && current.genres.length > 0 && (
                    <>
                      <span aria-hidden="true" className="h-3 w-px bg-white/30" />
                      <span className="truncate max-w-[200px]">
                        {current.genres.slice(0, 2).join(" · ")}
                      </span>
                    </>
                  )}
                  {!current.completed && current.percent && current.percent > 0 ? (
                    <span className="inline-flex items-center rounded-md bg-primary/25 px-1.5 py-0.5 text-[10px] font-semibold text-white border border-primary/30 tabular-nums">
                      {Math.round(current.percent)}%
                    </span>
                  ) : null}
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold tracking-tight text-white leading-[1.18] pb-1 -mb-1 drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)] line-clamp-2">
                  {current.title}
                </h1>

                {current.overview?.trim() && (
                  <p className="text-xs sm:text-sm text-white/82 leading-relaxed line-clamp-2 max-w-lg drop-shadow-sm">
                    {current.overview}
                  </p>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(current);
                    }}
                    className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs sm:text-sm font-semibold text-primary-foreground shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition-all hover:bg-primary/90 active:translate-y-px active:shadow-[0_1px_3px_rgba(0,0,0,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
                  >
                    <Play size={14} className="fill-current" />
                    <span>{current.kind === "tv" ? "Episodes" : "Watch"}</span>
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>

            {count > 1 && (
              <div
                className="pointer-events-auto flex items-center gap-1.5 shrink-0 pb-1"
                role="tablist"
                aria-label="Featured slides"
              >
                {items.map((slide, idx) => {
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={slide.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show ${slide.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSlideState((prev) => {
                          const cur = prev.index % count;
                          if (idx === cur) return prev;
                          return { index: idx, direction: idx > cur ? 1 : -1 };
                        });
                      }}
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85",
                        isActive
                          ? "w-6 bg-white"
                          : "w-1.5 bg-white/40 hover:bg-white/70"
                      )}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </MotionConfig>
  );
});
