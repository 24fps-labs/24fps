"use client";

import { Film, Check, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { memo, useCallback, useMemo, useState } from "react";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { launchPlayback } from "@/lib/client-play";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import {
  MediaDetailDrawer,
  type MediaActionType,
  type MediaDrawerItem,
  type MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import { useFileStore } from "@/lib/store";
import type { MovieGroup } from "@/lib/types";

function getUniqueResolutions(versions: { resolution: string | null }[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of versions) {
    const res = v.resolution?.trim();
    if (res && !seen.has(res)) {
      seen.add(res);
      out.push(res);
    }
  }
  return out;
}

interface MoviesGridProps {
  movies: MovieGroup[];
  isLoading: boolean;
  searchQuery: string;
  playerProtocol: string;
}

export const MoviesGrid = memo(function MoviesGrid({
  movies,
  isLoading,
  searchQuery,
  playerProtocol,
}: MoviesGridProps) {
  const { viewMode } = useFileStore();
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    mediaId: number;
    fileId: number;
    label: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return movies;
    return movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.versions.some(
          (v) =>
            v.label.toLowerCase().includes(q) ||
            v.filename.toLowerCase().includes(q)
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

  const handleCopyLink = useCallback(async (version: MediaDrawerVersion) => {
    const { url: cdnUrl, error } = await requestQueuedCdnLink(version.file_id);
    if (!cdnUrl) {
      toast.error("Failed to copy link", {
        description: error || "Unable to generate CDN link",
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(cdnUrl);
      toast.success("Link copied to clipboard");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Clipboard write failed";
      toast.error("Failed to copy link", { description: cleanErrorMessage(msg) });
    }
  }, []);

  const handleStream = useCallback(
    async (version: MediaDrawerVersion) => {
      await launchPlayback({
        fileId: version.file_id,
        playerProtocol,
      });
    },
    [playerProtocol]
  );

  const handleSyncplay = useCallback(
    async (version: MediaDrawerVersion) => {
      if (!LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) return;
      const { url: cdnUrl, error } = await requestQueuedCdnLink(version.file_id);
      if (!cdnUrl) {
        toast.error("Syncplay launch failed", {
          description: error || "Unable to generate CDN link",
        });
        return;
      }

      try {
        const daemonRes = await fetch("http://localhost:9070/syncplay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ player: playerProtocol, url: cdnUrl }),
        });

        const { ok, data: resData, error: daemonErr } = await safeParseJson(
          daemonRes,
          "Daemon returned error"
        );

        if (ok && resData) {
          toast.success(`Syncplay launched via ${playerProtocol.toUpperCase()}`, {
            description: `Joined room: ${resData.room || "unknown"}`,
          });
          return;
        }
        throw new Error(daemonErr || "Daemon returned error");
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "";
        const isConn = !msg || /fetch|network|refused/i.test(msg);
        toast.error("Syncplay launch failed", {
          description: isConn
            ? "Ensure Relay Aemond is running and syncplay.conf is configured."
            : cleanErrorMessage(msg),
        });
      }
    },
    [playerProtocol]
  );

  const handleDownload = useCallback(async (version: MediaDrawerVersion) => {
    const { url: cdnUrl, error } = await requestQueuedCdnLink(version.file_id);
    if (!cdnUrl) {
      toast.error("Download failed", {
        description: error || "Unable to generate CDN link",
      });
      return;
    }
    window.open(cdnUrl, "_blank");
    toast.success("Download started");
  }, []);

  const handleDrawerAction = useCallback(
    (action: MediaActionType, version: MediaDrawerVersion) => {
      switch (action) {
        case "stream":
          void handleStream(version);
          break;
        case "copy":
          void handleCopyLink(version);
          break;
        case "download":
          void handleDownload(version);
          break;
        case "syncplay":
          void handleSyncplay(version);
          break;
        case "report":
          if (selectedMovie) {
            setReportTarget({
              mediaId: selectedMovie.media_id,
              fileId: version.file_id,
              label: `${selectedMovie.title} — ${version.filename}`,
            });
          }
          break;
      }
    },
    [handleStream, handleCopyLink, handleDownload, handleSyncplay, selectedMovie]
  );

  const handleCloseDrawer = useCallback(() => {
    setSelectedMovieId(null);
  }, []);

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
        <Film size={48} className="text-muted-foreground/30 mb-2" />
        <p className="text-lg font-medium">No movies found</p>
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
        {viewMode === "list"
          ? filtered.map((movieGroup) => {
              const resolutions = getUniqueResolutions(movieGroup.versions);
              const sizeLabel =
                movieGroup.versions.length > 1
                  ? `${movieGroup.versions.length} Versions`
                  : movieGroup.versions[0]?.sizeFormatted;

              return (
                <div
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
                  className="navigable-card group relative flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl border border-border/50 bg-card hover:border-primary/40 hover:bg-accent/40 focus:border-primary focus:ring-2 focus:ring-primary focus:outline-none transition-all overflow-hidden cursor-pointer"
                >
                  <div className="w-11 sm:w-12 aspect-2/3 shrink-0 rounded-lg bg-muted overflow-hidden relative border border-border/50">
                    {movieGroup.poster_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={movieGroup.poster_url}
                        alt={movieGroup.title}
                        className="object-cover w-full h-full transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <Film size={18} className="opacity-40" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="max-w-full text-sm font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                        {movieGroup.title}
                      </h3>
                      {movieGroup.year && (
                        <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                          {movieGroup.year}
                        </span>
                      )}
                      {movieGroup.completed ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400 shrink-0">
                          <Check size={10} />
                          Watched
                        </span>
                      ) : movieGroup.percent > 0 ? (
                        <span className="inline-flex items-center rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0 tabular-nums">
                          {Math.round(movieGroup.percent)}%
                        </span>
                      ) : null}
                    </div>

                    {(resolutions.length > 0 || sizeLabel) && (
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                        {resolutions.slice(0, 2).map((res) => (
                          <span
                            key={res}
                            className="shrink-0 whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground/85 border border-border/50"
                          >
                            {res}
                          </span>
                        ))}
                        {resolutions.length > 0 && sizeLabel && (
                          <span
                            aria-hidden="true"
                            className="h-3 w-px shrink-0 bg-border/80"
                          />
                        )}
                        {sizeLabel && (
                          <span className="shrink-0 whitespace-nowrap tabular-nums">
                            {sizeLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <ChevronRight
                    size={16}
                    className="shrink-0 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all"
                  />

                  <WatchedProgressBar
                    percent={movieGroup.percent ?? null}
                    completed={movieGroup.completed}
                  />
                </div>
              );
            })
          : filtered.map((movieGroup) => (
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
                className="navigable-card group relative overflow-hidden rounded-xl border-0 bg-card transition-all duration-300 hover:shadow-2xl hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer"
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
                    <h3 className="text-base sm:text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide group-hover:text-primary transition-colors">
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
