"use client";

import { memo, useMemo } from "react";
import { Tv } from "lucide-react";
import { Card } from "@/components/ui/card";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { TvShowSheet } from "@/components/tv-show-sheet";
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
    return <LibraryGridSkeleton />;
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
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
        {filtered.map((show) => (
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
              className="navigable-card group relative overflow-hidden rounded-xl border-0 bg-card transition-shadow duration-300 hover:shadow-2xl hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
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
                  <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide transition-colors">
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
        ))}
      </div>

      <TvShowSheet
        show={selectedShow}
        playerProtocol={playerProtocol}
        onClose={() => onSelectShow(null)}
      />
    </>
  );
});
