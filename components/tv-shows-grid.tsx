"use client";

import { memo, useMemo } from "react";
import { Tv, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TvShowSheet } from "@/components/tv-show-sheet";
import { useFileStore } from "@/lib/store";
import type { TvShowItem } from "@/lib/types";

interface TvShowsGridProps {
  shows: TvShowItem[];
  isLoading: boolean;
  searchQuery: string;
  playerProtocol: string;
  selectedShowId: number | null;
  onSelectShow: (mediaId: number | null) => void;
}

export const TvShowsGrid = memo(function TvShowsGrid({
  shows,
  isLoading,
  searchQuery,
  playerProtocol,
  selectedShowId,
  onSelectShow,
}: TvShowsGridProps) {
  const { viewMode } = useFileStore();

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shows;
    return shows.filter((s) => s.show_title.toLowerCase().includes(q));
  }, [shows, searchQuery]);

  const selectedShow = useMemo(
    () =>
      selectedShowId != null
        ? (shows.find((s) => s.media_id === selectedShowId) ?? null)
        : null,
    [shows, selectedShowId]
  );

  if (isLoading) {
    return (
      <div
        className={
          viewMode === "list"
            ? "mx-auto flex w-full max-w-6xl flex-col gap-2.5"
            : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5"
        }
      >
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton
            key={i}
            className={viewMode === "list" ? "h-20 w-full rounded-xl" : "aspect-2/3 rounded-xl"}
          />
        ))}
      </div>
    );
  }

  if (filtered.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Tv size={48} className="text-muted-foreground/30 mb-2" />
        <p className="text-lg font-medium">No TV shows found</p>
        <p className="text-sm">Try adjusting your search or check back later.</p>
      </div>
    );
  }

  return (
    <>
      <div
        className={
          viewMode === "list"
            ? "mx-auto flex w-full max-w-6xl flex-col gap-2.5"
            : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5"
        }
      >
        {filtered.map((show) =>
          viewMode === "list" ? (
            <div
              key={show.media_id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectShow(show.media_id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectShow(show.media_id);
                }
              }}
              className="navigable-card group relative flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl border border-border/50 bg-card hover:border-primary/40 hover:bg-accent/40 focus:border-primary focus:ring-2 focus:ring-primary focus:outline-none transition-all overflow-hidden cursor-pointer"
            >
              <div className="w-11 sm:w-12 aspect-2/3 shrink-0 rounded-lg bg-muted overflow-hidden relative border border-border/50">
                {show.poster_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={show.poster_url}
                    alt={show.show_title}
                    className="object-cover w-full h-full transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                    <Tv size={18} className="opacity-40" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 flex items-center gap-2">
                <h3 className="max-w-full text-sm font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                  {show.show_title}
                </h3>
                {show.start_year && (
                  <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                    {show.start_year}
                  </span>
                )}
              </div>

              <ChevronRight
                size={16}
                className="shrink-0 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all"
              />
            </div>
          ) : (
            <Card
              key={show.media_id}
              role="button"
              tabIndex={0}
              onClick={() => onSelectShow(show.media_id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectShow(show.media_id);
                }
              }}
              className="navigable-card group relative overflow-hidden rounded-xl border-0 bg-card transition-all duration-300 hover:shadow-2xl hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
            >
              <div className="relative aspect-2/3 w-full overflow-hidden bg-muted/40">
                {show.poster_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={show.poster_url}
                    alt={show.show_title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
                    <Tv size={48} className="opacity-40" />
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/75 to-transparent pt-20 pb-3 px-3.5 pointer-events-none">
                  <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide group-hover:text-primary transition-colors">
                    {show.show_title}
                  </h3>
                  {show.start_year && (
                    <p className="mt-0.5 text-[11px] font-medium text-white/70 tabular-nums">
                      {show.start_year}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          )
        )}
      </div>

      <TvShowSheet
        show={selectedShow}
        playerProtocol={playerProtocol}
        onClose={() => onSelectShow(null)}
      />
    </>
  );
});
