"use client";

import { Film } from "lucide-react";
import { GenreFilter, collectGenreOptions } from "@/components/genre-filter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { memo, useCallback, useMemo, useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import {
  copyMediaLink,
  downloadMediaFile,
  launchPlayback,
  launchSyncplay,
} from "@/lib/client-play";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { VirtualGrid } from "@/components/virtual-grid";
import type {
  MediaActionType,
  MediaDrawerItem,
  MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import { tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
import type { MovieGroup } from "@/lib/types";

const MediaDetailDrawer = dynamic(
  () =>
    import("@/components/media-detail-drawer").then(
      (mod) => mod.MediaDetailDrawer
    ),
  { ssr: false }
);
const ReportIssueDialog = dynamic(
  () =>
    import("@/components/report-issue-dialog").then(
      (mod) => mod.ReportIssueDialog
    ),
  { ssr: false }
);

function formatVersionMeta(
  version: Pick<MediaDrawerVersion, "resolution" | "release_tags" | "sizeFormatted">
): string {
  return [
    version.resolution?.trim(),
    version.release_tags?.trim(),
    version.sizeFormatted?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
}

const POSTER_SIZES =
  "(max-width: 639px) 50vw, (max-width: 767px) 33vw, (max-width: 1023px) 25vw, 20vw";

interface MovieCardProps {
  movieGroup: MovieGroup;
  onSelect: (mediaId: number) => void;
}

const MovieCard = memo(function MovieCard({ movieGroup, onSelect }: MovieCardProps) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={() => onSelect(movieGroup.media_id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(movieGroup.media_id);
        }
      }}
      className="navigable-card contain-card group relative rounded-xl border-0 bg-transparent transition-shadow duration-300 [@media(hover:hover)]:hover:shadow-2xl [@media(hover:hover)]:hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
    >
      <div
        className={
          movieGroup.poster_url
            ? "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-black isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
            : "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-muted/40 isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
        }
      >
        {movieGroup.poster_url ? (
          <div className="poster-fade-mask h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={tmdbSizedUrl(movieGroup.poster_url, "w500")}
              srcSet={tmdbPosterSrcSet(movieGroup.poster_url)}
              sizes={POSTER_SIZES}
              alt={movieGroup.title}
              className="h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
              loading="lazy"
              decoding="async"
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
            <Film size={48} className="opacity-40" />
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 pb-3 px-3.5 pointer-events-none">
          <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide transition-colors">
            {movieGroup.title}
          </h3>
        </div>

        <WatchedProgressBar
          percent={movieGroup.percent ?? null}
          completed={movieGroup.completed}
        />
      </div>
    </Card>
  );
});

interface MoviesGridProps {
  movies: MovieGroup[];
  isLoading: boolean;
  loadFailed?: boolean;
  searchQuery: string;
  selectedGenre?: string | null;
  onSelectGenre?: (genre: string | null) => void;
  playerProtocol: string;
  scrollRef?: RefObject<HTMLElement | null>;
  selectedMovieId?: number | null;
  onSelectMovie?: (mediaId: number | null) => void;
  hideGrid?: boolean;
}

export const MoviesGrid = memo(function MoviesGrid({
  movies,
  isLoading,
  loadFailed = false,
  searchQuery,
  selectedGenre = null,
  onSelectGenre,
  playerProtocol,
  scrollRef,
  selectedMovieId: controlledSelectedMovieId,
  onSelectMovie,
  hideGrid = false,
}: MoviesGridProps) {
  const [internalSelectedMovieId, setInternalSelectedMovieId] = useState<number | null>(null);
  const selectedMovieId =
    controlledSelectedMovieId !== undefined
      ? controlledSelectedMovieId
      : internalSelectedMovieId;
  const setSelectedMovieId = useCallback(
    (mediaId: number | null) => {
      if (onSelectMovie) onSelectMovie(mediaId);
      else setInternalSelectedMovieId(mediaId);
    },
    [onSelectMovie]
  );
  const [reportTarget, setReportTarget] = useState<{
    mediaId: number;
    fileId: number;
    label: string;
  } | null>(null);
  const [drawerLoaded, setDrawerLoaded] = useState(false);
  if (selectedMovieId != null && !drawerLoaded) {
    setDrawerLoaded(true);
  }
  const [busyState, setBusyState] = useState<{
    mediaId: number;
    action: MediaActionType;
  } | null>(null);
  const busyMediaIdsRef = useRef<Set<number>>(new Set());
  const actionSeqRef = useRef(0);

  const genreOptions = useMemo(() => collectGenreOptions(movies), [movies]);
  const activeGenre =
    selectedGenre && genreOptions.some((g) => g.name === selectedGenre)
      ? selectedGenre
      : null;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return movies.filter((m) => {
      if (activeGenre && !m.genres?.some((g) => g.trim() === activeGenre)) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.versions.some(
          (v) =>
            (v.resolution?.toLowerCase().includes(q) ?? false) ||
            (v.release_tags?.toLowerCase().includes(q) ?? false)
        )
      );
    });
  }, [movies, searchQuery, activeGenre]);

  const selectedMovie = useMemo(
    () =>
      selectedMovieId != null
        ? (movies.find((m) => m.media_id === selectedMovieId) ?? null)
        : null,
    [movies, selectedMovieId]
  );

  const drawerItem: MediaDrawerItem | null = useMemo(() => {
    if (!selectedMovie) return null;
    return {
      kind: "movie",
      mediaId: selectedMovie.media_id,
      tmdbId: selectedMovie.tmdb_id,
      title: selectedMovie.title,
      year: selectedMovie.year,
      posterUrl: selectedMovie.poster_url,
      backdropUrl: selectedMovie.backdrop_url,
      overview: selectedMovie.overview,
      percent: selectedMovie.percent,
      completed: selectedMovie.completed,
      versions: selectedMovie.versions,
    };
  }, [selectedMovie]);

  const handleDrawerAction = useCallback(
    async (action: MediaActionType, version: MediaDrawerVersion) => {
      if (action === "report") {
        if (selectedMovie) {
          const meta = formatVersionMeta(version);
          setReportTarget({
            mediaId: selectedMovie.media_id,
            fileId: version.file_id,
            label: meta ? `${selectedMovie.title} — ${meta}` : selectedMovie.title,
          });
        }
        return;
      }

      if (!selectedMovie) return;
      const mediaId = selectedMovie.media_id;
      if (busyMediaIdsRef.current.has(mediaId)) return;

      busyMediaIdsRef.current.add(mediaId);
      const seq = ++actionSeqRef.current;
      setBusyState({ mediaId, action });

      try {
        switch (action) {
          case "stream":
            await launchPlayback({ fileId: version.file_id, playerProtocol });
            break;
          case "copy":
            await copyMediaLink(version.file_id);
            break;
          case "download":
            await downloadMediaFile(version.file_id);
            break;
          case "syncplay":
            await launchSyncplay(version.file_id, playerProtocol);
            break;
        }
      } finally {
        busyMediaIdsRef.current.delete(mediaId);
        if (actionSeqRef.current === seq) {
          setBusyState(null);
        }
      }
    },
    [playerProtocol, selectedMovie]
  );

  const handleCloseDrawer = useCallback(() => {
    setSelectedMovieId(null);
  }, [setSelectedMovieId]);

  const handleCardSelect = useCallback(
    (mediaId: number) => {
      setSelectedMovieId(mediaId);
    },
    [setSelectedMovieId]
  );

  const renderMovieCard = useCallback(
    (movieGroup: MovieGroup) => (
      <MovieCard
        key={movieGroup.media_id}
        movieGroup={movieGroup}
        onSelect={handleCardSelect}
      />
    ),
    [handleCardSelect]
  );

  if (isLoading && !hideGrid) {
    return <LibraryGridSkeleton />;
  }

  if (loadFailed && movies.length === 0 && !hideGrid) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Film size={48} className="text-muted-foreground/30 mb-2" />
        <p className="text-lg font-medium">Couldn&apos;t load movies</p>
        <p className="text-sm">Refresh the page to try again.</p>
      </div>
    );
  }

  const showFilterBar = !hideGrid && movies.length > 0 && Boolean(onSelectGenre);

  return (
    <>
      {showFilterBar && onSelectGenre && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {activeGenre
              ? `${filtered.length} ${activeGenre} ${filtered.length === 1 ? "movie" : "movies"}`
              : `${filtered.length} ${filtered.length === 1 ? "movie" : "movies"}`}
          </span>
          <GenreFilter
            genres={genreOptions}
            totalCount={movies.length}
            selectedGenre={activeGenre}
            onChange={onSelectGenre}
          />
        </div>
      )}

      {!hideGrid &&
        (filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-1">
            <Film size={48} className="text-muted-foreground/30 mb-1" />
            <p className="text-lg font-medium">
              {activeGenre ? `No ${activeGenre} movies found` : "No movies found"}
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
            {renderMovieCard}
          </VirtualGrid>
        ))}

      {drawerLoaded && (
        <MediaDetailDrawer
          item={drawerItem}
          playerProtocol={playerProtocol}
          busyAction={
            busyState && selectedMovie && busyState.mediaId === selectedMovie.media_id
              ? busyState.action
              : null
          }
          onClose={handleCloseDrawer}
          onExecuteAction={handleDrawerAction}
        />
      )}

      {reportTarget && (
        <ReportIssueDialog
          open
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
          mediaId={reportTarget.mediaId}
          fileId={reportTarget.fileId}
          mediaLabel={reportTarget.label}
        />
      )}
    </>
  );
});
