"use client";

import { memo, useCallback, useMemo, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import { Tv } from "lucide-react";
import { GenreFilter, collectGenreOptions } from "@/components/genre-filter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { VirtualGrid } from "@/components/virtual-grid";
import { tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
import type { TvShowItem } from "@/lib/types";

const TvShowSheet = dynamic(
  () => import("@/components/tv-show-sheet").then((mod) => mod.TvShowSheet),
  { ssr: false }
);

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
      className="navigable-card contain-card group relative rounded-xl border-0 bg-transparent transition-shadow duration-300 [@media(hover:hover)]:hover:shadow-2xl [@media(hover:hover)]:hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
    >
      <div
        className={
          show.poster_url
            ? "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-black isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
            : "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-muted/40 isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
        }
      >
        {show.poster_url ? (
          <div className="poster-fade-mask h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={tmdbSizedUrl(show.poster_url, "w500")}
              srcSet={tmdbPosterSrcSet(show.poster_url)}
              sizes={POSTER_SIZES}
              alt={show.show_title}
              className="h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
              loading="lazy"
              decoding="async"
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
            <Tv size={48} className="opacity-40" />
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 pb-3 px-3.5 pointer-events-none">
          <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide transition-colors">
            {show.show_title}
          </h3>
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
  selectedGenre?: string | null;
  onSelectGenre?: (genre: string | null) => void;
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
  selectedGenre = null,
  onSelectGenre,
  playerProtocol,
  scrollRef,
  selectedShowId,
  onSelectShow,
}: TvShowsGridProps) {
  const genreOptions = useMemo(() => collectGenreOptions(shows), [shows]);
  const activeGenre =
    selectedGenre && genreOptions.some((g) => g.name === selectedGenre)
      ? selectedGenre
      : null;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shows.filter((s) => {
      if (activeGenre && !s.genres?.some((g) => g.trim() === activeGenre)) {
        return false;
      }
      if (!q) return true;
      return s.show_title.toLowerCase().includes(q);
    });
  }, [shows, searchQuery, activeGenre]);

  const selectedShow = useMemo(
    () =>
      selectedShowId != null
        ? (shows.find((s) => s.media_id === selectedShowId) ?? null)
        : null,
    [shows, selectedShowId]
  );

  const [showSheetLoaded, setShowSheetLoaded] = useState(false);
  if (selectedShow && !showSheetLoaded) {
    setShowSheetLoaded(true);
  }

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

  const showFilterBar = shows.length > 0 && Boolean(onSelectGenre);

  return (
    <>
      {showFilterBar && onSelectGenre && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {activeGenre
              ? `${filtered.length} ${activeGenre} series`
              : `${filtered.length} series`}
          </span>
          <GenreFilter
            genres={genreOptions}
            totalCount={shows.length}
            selectedGenre={activeGenre}
            onChange={onSelectGenre}
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-1">
          <Tv size={48} className="text-muted-foreground/30 mb-1" />
          <p className="text-lg font-medium">
            {activeGenre ? `No ${activeGenre} series found` : "No TV shows found"}
          </p>
          <p className="text-sm">
            {activeGenre
              ? "Try choosing a different genre or adjusting your search."
              : "Try adjusting your search or check back later."}
          </p>
          {activeGenre && onSelectGenre && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onSelectGenre(null)}
              className="mt-3 h-8 rounded-xl text-xs cursor-pointer"
            >
              Clear genre filter
            </Button>
          )}
        </div>
      ) : (
        <VirtualGrid items={filtered} scrollRef={scrollRef}>
          {renderShowCard}
        </VirtualGrid>
      )}

      {showSheetLoaded && (
        <TvShowSheet
          show={selectedShow}
          playerProtocol={playerProtocol}
          onClose={handleCloseSheet}
        />
      )}
    </>
  );
});
