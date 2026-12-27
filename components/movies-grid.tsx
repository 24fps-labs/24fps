"use client";

import { Film } from "lucide-react";
import { Card } from "@/components/ui/card";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  copyMediaLink,
  downloadMediaFile,
  launchPlayback,
  launchSyncplay,
} from "@/lib/client-play";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import {
  MediaDetailDrawer,
  formatVersionMeta,
  type MediaActionType,
  type MediaDrawerItem,
  type MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import type { MovieGroup } from "@/lib/types";

interface MoviesGridProps {
  movies: MovieGroup[];
  isLoading: boolean;
  searchQuery: string;
  playerProtocol: string;
  selectedMovieId?: number | null;
  onSelectMovie?: (mediaId: number | null) => void;
}

export const MoviesGrid = memo(function MoviesGrid({
  movies,
  isLoading,
  searchQuery,
  playerProtocol,
  selectedMovieId: controlledSelectedMovieId,
  onSelectMovie,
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
  const [busyState, setBusyState] = useState<{
    mediaId: number;
    action: MediaActionType;
  } | null>(null);
  const busyMediaIdsRef = useRef<Set<number>>(new Set());
  const actionSeqRef = useRef(0);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return movies;
    return movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.versions.some(
          (v) =>
            (v.resolution?.toLowerCase().includes(q) ?? false) ||
            (v.release_tags?.toLowerCase().includes(q) ?? false)
        )
    );
  }, [movies, searchQuery]);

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

  if (isLoading) {
    return <LibraryGridSkeleton />;
  }

  if (filtered.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Film size={48} className="text-muted-foreground/30 mb-2" />
        <p className="text-lg font-medium">No movies found</p>
        <p className="text-sm">Try adjusting your search or check back later.</p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
        {filtered.map((movieGroup) => (
              <Card
                key={movieGroup.media_id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedMovieId(movieGroup.media_id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedMovieId(movieGroup.media_id);
                  }
                }}
                className="navigable-card group relative overflow-hidden rounded-xl border-0 bg-card transition-shadow duration-300 hover:shadow-2xl hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
              >
                <div className="relative aspect-2/3 w-full overflow-hidden bg-muted/40">
                  {movieGroup.poster_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={movieGroup.poster_url}
                      alt={movieGroup.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
                      <Film size={48} className="opacity-40" />
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/75 to-transparent pt-20 pb-3 px-3.5 pointer-events-none">
                    <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide transition-colors">
                      {movieGroup.title}
                    </h3>
                    {movieGroup.year && (
                      <p className="mt-0.5 text-[11px] font-medium text-white/70 tabular-nums">
                        {movieGroup.year}
                      </p>
                    )}
                  </div>

                  <WatchedProgressBar
                    percent={movieGroup.percent ?? null}
                    completed={movieGroup.completed}
                  />
                </div>
              </Card>
            ))}
      </div>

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

      <ReportIssueDialog
        open={!!reportTarget}
        onOpenChange={(open) => {
          if (!open) setReportTarget(null);
        }}
        mediaId={reportTarget?.mediaId}
        fileId={reportTarget?.fileId}
        mediaLabel={reportTarget?.label}
      />
    </>
  );
});
