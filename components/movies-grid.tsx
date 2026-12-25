"use client";

import { Film, Play, Download, Copy, Users, MoreVertical, Flag, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { launchPlayback } from "@/lib/client-play";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import { ReleaseMetaRow } from "@/components/release-meta-row";
import { useFileStore } from "@/lib/store";
import type { MediaFileVersion, MovieGroup } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function useCompactActions() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const check = () => setCompact(window.innerWidth < 640);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  return compact;
}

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

type ActionType = "stream" | "copy" | "download" | "syncplay" | "report";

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
  const compactActions = useCompactActions();

  const [actionState, setActionState] = useState<{
    movieGroup: MovieGroup;
    action: ActionType;
  } | null>(null);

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
        m.versions.some((v) => v.label.toLowerCase().includes(q))
    );
  }, [movies, searchQuery]);

  const handleCopyLink = useCallback(async (version: MediaFileVersion) => {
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
    async (version: MediaFileVersion) => {
      await launchPlayback({
        fileId: version.file_id,
        playerProtocol,
      });
    },
    [playerProtocol]
  );

  const handleSyncplay = useCallback(
    async (version: MediaFileVersion) => {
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

  const handleDownload = useCallback(async (version: MediaFileVersion) => {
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

  const executeAction = useCallback(
    (action: ActionType, movieGroup: MovieGroup, version: MediaFileVersion) => {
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
          setReportTarget({
            mediaId: movieGroup.media_id,
            fileId: version.file_id,
            label: `${movieGroup.title} — ${version.label}`,
          });
          break;
      }
    },
    [handleStream, handleCopyLink, handleDownload, handleSyncplay]
  );

  const onActionClick = useCallback(
    (movieGroup: MovieGroup, action: ActionType) => {
      if (movieGroup.versions.length === 1) {
        executeAction(action, movieGroup, movieGroup.versions[0]);
      } else {
        setActionState({ movieGroup, action });
      }
    },
    [executeAction]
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
            className={viewMode === "list" ? "h-24 w-full rounded-xl" : "aspect-2/3 rounded-xl"}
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
            const singleVersion =
              movieGroup.versions.length === 1 ? movieGroup.versions[0] : null;
            const releaseTags = singleVersion?.release_tags?.trim();

            return (
              <div
                key={movieGroup.media_id}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onActionClick(movieGroup, "stream");
                }}
                className="navigable-card group relative flex flex-col md:flex-row md:items-center gap-3 md:gap-4 px-3.5 py-3 rounded-xl border border-border/50 bg-card hover:border-primary/40 hover:bg-accent/40 focus:border-primary focus:ring-2 focus:ring-primary focus:outline-none transition-all overflow-hidden cursor-pointer"
              >
                <div className="flex items-start md:items-center gap-3.5 flex-1 min-w-0">
                  <div className="w-12 aspect-2/3 shrink-0 rounded-lg bg-muted overflow-hidden relative border border-border/50">
                    {movieGroup.poster_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={movieGroup.poster_url}
                        alt={movieGroup.title}
                        className="object-cover w-full h-full"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <Film size={20} className="opacity-40" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="max-w-full text-sm font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                        {movieGroup.title}
                      </h3>
                      {movieGroup.year && (
                        <span className="text-xs text-muted-foreground shrink-0">
                          {movieGroup.year}
                        </span>
                      )}
                      {movieGroup.completed ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400 shrink-0">
                          <Check size={10} />
                          Watched
                        </span>
                      ) : movieGroup.percent > 0 ? (
                        <span className="inline-flex items-center rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                          {Math.round(movieGroup.percent)}%
                        </span>
                      ) : null}
                    </div>

                    {movieGroup.overview && (
                      <p className="text-xs text-muted-foreground/85 line-clamp-1">
                        {movieGroup.overview}
                      </p>
                    )}

                    <ReleaseMetaRow
                      resolutions={resolutions}
                      releaseTags={releaseTags}
                      sizeLabel={
                        movieGroup.versions.length > 1
                          ? `${movieGroup.versions.length} Versions`
                          : movieGroup.versions[0]?.sizeFormatted
                      }
                      className="mt-0.5"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pb-0.5 md:pb-0">
                  <Button
                    size="sm"
                    onClick={() => onActionClick(movieGroup, "stream")}
                    className="h-8 flex-1 md:flex-none text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm cursor-pointer"
                  >
                    <Play size={13} className="fill-current" />
                    Stream
                  </Button>
                  {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => onActionClick(movieGroup, "syncplay")}
                      className="h-8 w-8 shrink-0 text-xs text-amber-400 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                      title="Syncplay with friends"
                    >
                      <Users size={13} />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onActionClick(movieGroup, "copy")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 hover:bg-muted cursor-pointer"
                    title="Copy Link"
                  >
                    <Copy size={13} />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onActionClick(movieGroup, "download")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 hover:bg-muted cursor-pointer"
                    title="Download File"
                  >
                    <Download size={13} />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onActionClick(movieGroup, "report")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    title="Report an issue"
                  >
                    <Flag size={13} />
                  </Button>
                </div>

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
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter") onActionClick(movieGroup, "stream");
              }}
              className="navigable-card group relative overflow-hidden rounded-xl border-0 bg-card transition-all duration-300 hover:shadow-2xl hover:shadow-primary/20 focus:ring-4 focus:ring-primary focus:outline-none cursor-pointer"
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

                <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/80 to-transparent pt-24 pb-3.5 px-3.5 transition-opacity duration-300 group-hover:opacity-0 pointer-events-none">
                  <h3 className="text-lg font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg tracking-wide">
                    {movieGroup.title}
                  </h3>
                </div>

                <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5">
                  {movieGroup.versions.length > 1 && (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-muted/80 text-[10px] font-bold text-white backdrop-blur-md">
                      {movieGroup.versions.length}
                    </div>
                  )}

                  {compactActions && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          className="h-8 w-8 rounded-full bg-transparent hover:bg-transparent text-white cursor-pointer ring-0 focus:outline-none"
                        >
                          <MoreVertical size={15} />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        sideOffset={6}
                        className="min-w-42.5 bg-popover/95 backdrop-blur-xl border-border/60 shadow-2xl rounded-xl p-1.5"
                      >
                        <DropdownMenuItem
                          onClick={() => onActionClick(movieGroup, "stream")}
                          className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-violet-500/10 focus:bg-violet-500/10"
                        >
                          <Play size={14} className="text-violet-400 fill-violet-400" />
                          Stream
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onActionClick(movieGroup, "copy")}
                          className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-primary/10 focus:bg-primary/10"
                        >
                          <Copy size={14} className="text-muted-foreground" />
                          Copy link
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onActionClick(movieGroup, "download")}
                          className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-emerald-500/10 focus:bg-emerald-500/10"
                        >
                          <Download size={14} className="text-emerald-400" />
                          Download
                        </DropdownMenuItem>
                        {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                          <DropdownMenuItem
                            onClick={() => onActionClick(movieGroup, "syncplay")}
                            className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-amber-500/10 focus:bg-amber-500/10"
                          >
                            <Users size={14} className="text-amber-400" />
                            Syncplay
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => onActionClick(movieGroup, "report")}
                          className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-muted focus:bg-muted"
                        >
                          <Flag size={14} className="text-muted-foreground" />
                          Report issue
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>

                <div className="absolute inset-0 bg-linear-to-t from-black via-black/85 to-black/60 opacity-0 transition-opacity duration-300 group-hover:opacity-100 flex flex-col justify-end p-2.5 sm:p-3 gap-2">
                  <div className="space-y-1.5 flex-1 min-h-0 flex flex-col justify-end">
                    {movieGroup.overview && (
                      <p className="text-[11px] sm:text-xs text-zinc-300 line-clamp-3 font-normal leading-relaxed">
                        {movieGroup.overview}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-zinc-400 font-medium">
                      {movieGroup.year && <span>{movieGroup.year}</span>}
                      {movieGroup.year && <span className="text-zinc-600">•</span>}
                      <span className="truncate">
                        {movieGroup.versions.length > 1
                          ? `${movieGroup.versions.length} Versions`
                          : movieGroup.versions[0]?.sizeFormatted}
                      </span>
                    </div>
                  </div>

                  <div className="w-full p-1 sm:p-1.5 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 shadow-lg flex items-center justify-between gap-1 shrink-0">
                    <Button
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActionClick(movieGroup, "stream");
                      }}
                      className="h-7.5 sm:h-8 flex-1 min-w-0 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                      title="Stream / Play"
                    >
                      <Play size={13} className="fill-current shrink-0" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActionClick(movieGroup, "copy");
                      }}
                      className="h-7.5 sm:h-8 flex-1 min-w-0 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      title="Copy Link"
                    >
                      <Copy size={13} className="shrink-0" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActionClick(movieGroup, "download");
                      }}
                      className="h-7.5 sm:h-8 flex-1 min-w-0 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 hover:text-emerald-300 flex items-center justify-center cursor-pointer transition-colors"
                      title="Download"
                    >
                      <Download size={13} className="shrink-0" />
                    </Button>
                    {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          onActionClick(movieGroup, "syncplay");
                        }}
                        className="h-7.5 sm:h-8 flex-1 min-w-0 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 hover:text-amber-300 flex items-center justify-center cursor-pointer transition-colors"
                        title="Syncplay with friends"
                      >
                        <Users size={13} className="shrink-0" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActionClick(movieGroup, "report");
                      }}
                      className="h-7.5 sm:h-8 flex-1 min-w-0 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      title="Report issue"
                    >
                      <Flag size={13} className="shrink-0" />
                    </Button>
                  </div>
                </div>

                <WatchedProgressBar
                  percent={movieGroup.percent ?? null}
                  completed={movieGroup.completed}
                />
              </div>
            </Card>
          ))}

      <Dialog
        open={!!actionState}
        onOpenChange={(open) => {
          if (!open) setActionState(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-background/95 backdrop-blur-xl border-border/60">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {actionState?.action === "report"
                ? "Select Version to Report"
                : `Select Version to ${actionState?.action}`}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2 mt-2">
            {actionState?.movieGroup.versions.map((v) => (
              <Button
                key={v.file_id}
                variant="outline"
                className="flex items-start justify-between h-auto py-3 px-4 hover:bg-muted/50 cursor-pointer text-left w-full gap-3"
                onClick={() => {
                  executeAction(actionState.action, actionState.movieGroup, v);
                  setActionState(null);
                }}
              >
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="font-medium text-sm whitespace-normal break-words leading-snug">
                    {v.label}
                  </span>
                  {v.label !== v.filename && (
                    <span className="text-[11px] text-muted-foreground truncate">
                      {v.filename}
                    </span>
                  )}
                </div>
                <span className="text-muted-foreground text-xs font-mono shrink-0 whitespace-nowrap mt-0.5">
                  {v.sizeFormatted}
                </span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <ReportIssueDialog
        open={!!reportTarget}
        onOpenChange={(open) => {
          if (!open) setReportTarget(null);
        }}
        mediaId={reportTarget?.mediaId}
        fileId={reportTarget?.fileId}
        mediaLabel={reportTarget?.label}
      />
    </div>
  );
});
