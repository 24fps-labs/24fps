"use client";

import { memo, useCallback, useMemo, type RefObject } from "react";
import { Tv } from "lucide-react";
import { Card } from "@/components/ui/card";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { TvShowSheet } from "@/components/tv-show-sheet";
import { VirtualGrid } from "@/components/virtual-grid";
import { tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
import type { TvShowItem } from "@/lib/types";

const POSTER_SIZES =
  "(max-width: 639px) 50vw, (max-width: 767px) 33vw, (max-width: 1023px) 25vw, 20vw";

interface TvShowCardProps {
  show: TvShowItem;
  onSelect: (mediaId: number) => void;
}

const TvShowCard = memo(function TvShowCard({ show, onSelect }: TvShowCardProps) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={() => onSelect(show.media_id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(show.media_id);
        }
      }}
      className="navigable-card contain-card group relative overflow-hidden rounded-xl border-0 bg-card transition-shadow duration-300 [@media(hover:hover)]:hover:shadow-2xl [@media(hover:hover)]:hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
    >
      <div className="relative aspect-2/3 w-full overflow-hidden bg-muted/40">
        {show.poster_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={tmdbSizedUrl(show.poster_url, "w500")}
            srcSet={tmdbPosterSrcSet(show.poster_url)}
            sizes={POSTER_SIZES}
            alt={show.show_title}
            className="h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
            loading="lazy"
            decoding="async"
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
  );
});

interface TvShowsGridProps {
  shows: TvShowItem[];
  isLoading: boolean;
  loadFailed: boolean;
  searchQuery: string;
  playerProtocol: string;
  scrollRef?: RefObject<HTMLElement | null>;
  selectedShowId: number | null;
  onSelectShow: (mediaId: number | null) => void;
}

export const TvShowsGrid = memo(function TvShowsGrid({
  shows,
  isLoading,
  loadFailed,
  searchQuery,
  playerProtocol,
  scrollRef,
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

  const renderShowCard = useCallback(
    (show: TvShowItem) => (
      <TvShowCard key={show.media_id} show={show} onSelect={onSelectShow} />
    ),
    [onSelectShow]
  );

  const handleCloseSheet = useCallback(() => {
    onSelectShow(null);
  }, [onSelectShow]);

  if (isLoading) {
    return <LibraryGridSkeleton />;
  }

  if (loadFailed && shows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Tv size={48} className="text-muted-foreground/30 mb-2" />
        <p className="text-lg font-medium">Couldn&apos;t load TV shows</p>
        <p className="text-sm">Refresh the page to try again.</p>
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
      <VirtualGrid items={filtered} scrollRef={scrollRef}>
        {renderShowCard}
      </VirtualGrid>

      <TvShowSheet
        show={selectedShow}
        playerProtocol={playerProtocol}
        onClose={handleCloseSheet}
      />
    </>
  );
});
