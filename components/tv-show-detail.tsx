"use client";

import { useEffect, useState, useCallback } from "react";
import { ArrowLeft, Play, Download, Copy, Tv, Layers, Users, MoreVertical, Flag, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { launchPlayback } from "@/lib/client-play";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useFileStore } from "@/lib/store";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import { ReleaseMetaRow } from "@/components/release-meta-row";
import type {
  TvEpisodeGroup,
  TvEpisodeVersion,
  TvSeasonGroup,
  TvShowDetailResponse,
} from "@/lib/types";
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

interface TvShowDetailProps {
  showId: number;
  playerProtocol: string;
  onBack: () => void;
}

type ActionType = "stream" | "copy" | "download" | "syncplay" | "report";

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

export function TvShowDetail({ showId, playerProtocol, onBack }: TvShowDetailProps) {
  const { viewMode } = useFileStore();
  const compactActions = useCompactActions();

  const [showInfo, setShowInfo] = useState<TvShowDetailResponse["show"] | null>(null);
  const [seasons, setSeasons] = useState<TvSeasonGroup[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionState, setActionState] = useState<{
    episode: TvEpisodeGroup;
    action: ActionType;
  } | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    mediaId: number;
    fileId: number | null;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (seasons.length > 0 && selectedSeason > 0) {
      sessionStorage.setItem(`webdoma_season_${showId}`, selectedSeason.toString());
    }
  }, [selectedSeason, seasons.length, showId]);

  const loadShowDetail = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/library/tv/${showId}`,
          forceRefresh ? { cache: "no-store" } : undefined
        );
        const { ok, data, error: err } = await safeParseJson<TvShowDetailResponse>(
          res,
          "Failed to load show detail"
        );
        if (!ok || !data) throw new Error(err || "Failed to load show detail");

        setShowInfo(data.show);
        setSeasons(data.seasons || []);
        if (data.seasons && data.seasons.length > 0) {
          const savedSeason = sessionStorage.getItem(`webdoma_season_${showId}`);
          if (
            savedSeason &&
            data.seasons.some((s) => s.seasonNumber === parseInt(savedSeason, 10))
          ) {
            setSelectedSeason(parseInt(savedSeason, 10));
          } else {
            setSelectedSeason(data.seasons[0].seasonNumber);
          }
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Failed to load show";
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [showId]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadShowDetail();
    });
    return () => {
      cancelled = true;
    };
  }, [loadShowDetail]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (
        activeTag === "input" ||
        activeTag === "textarea" ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
        return;
      }

      if (seasons.length === 0) return;

      if (e.key === "Tab") {
        e.preventDefault();
        setSelectedSeason((prev) => {
          const idx = seasons.findIndex((s) => s.seasonNumber === prev);
          const nextIdx = (idx + 1) % seasons.length;
          return seasons[nextIdx].seasonNumber;
        });
        return;
      }

      if (e.ctrlKey && e.key >= "1" && e.key <= "9") {
        const seasonIdx = parseInt(e.key, 10) - 1;
        if (seasonIdx < seasons.length) {
          e.preventDefault();
          setSelectedSeason(seasons[seasonIdx].seasonNumber);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [seasons]);

  const handleCopyLink = useCallback(async (v: TvEpisodeVersion) => {
    const { url: cdnUrl, error: err } = await requestQueuedCdnLink(v.file_id);
    if (!cdnUrl) {
      toast.error("Failed to copy link", { description: err || "Unable to generate CDN link" });
      return;
    }
    try {
      await navigator.clipboard.writeText(cdnUrl);
      toast.success("Stream link copied");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Clipboard write failed";
      toast.error("Failed to copy link", { description: cleanErrorMessage(msg) });
    }
  }, []);

  const handleStream = useCallback(
    async (v: TvEpisodeVersion) => {
      await launchPlayback({ fileId: v.file_id, playerProtocol });
    },
    [playerProtocol]
  );

  const handleDownload = useCallback(async (v: TvEpisodeVersion) => {
    const { url: cdnUrl, error: err } = await requestQueuedCdnLink(v.file_id);
    if (!cdnUrl) {
      toast.error("Download failed", { description: err || "Unable to generate CDN link" });
      return;
    }
    window.open(cdnUrl, "_blank");
    toast.success("Download started");
  }, []);

  const handleSyncplay = useCallback(
    async (v: TvEpisodeVersion) => {
      if (!LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) return;
      const { url: cdnUrl, error: err } = await requestQueuedCdnLink(v.file_id);
      if (!cdnUrl) {
        toast.error("Syncplay launch failed", {
          description: err || "Unable to generate CDN link",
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

  const executeAction = useCallback(
    (action: ActionType, ep: TvEpisodeGroup, v: TvEpisodeVersion) => {
      switch (action) {
        case "stream":
          void handleStream(v);
          break;
        case "copy":
          void handleCopyLink(v);
          break;
        case "download":
          void handleDownload(v);
          break;
        case "syncplay":
          void handleSyncplay(v);
          break;
        case "report":
          if (showInfo) {
            setReportTarget({
              mediaId: showInfo.media_id,
              fileId: v.file_id,
              label: `${showInfo.showTitle} · S${String(ep.season_number).padStart(2, "0")}E${String(ep.episode_number).padStart(2, "0")} (${v.label})`,
            });
          }
          break;
      }
    },
    [handleStream, handleCopyLink, handleDownload, handleSyncplay, showInfo]
  );

  const onEpisodeAction = useCallback(
    (ep: TvEpisodeGroup, action: ActionType) => {
      if (ep.versions.length === 1) {
        executeAction(action, ep, ep.versions[0]);
      } else {
        setActionState({ episode: ep, action });
      }
    },
    [executeAction]
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={onBack} className="gap-2">
          <ArrowLeft size={16} /> Back to TV Shows
        </Button>
        <Skeleton className="h-64 w-full rounded-2xl" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-24 rounded-lg" />
          <Skeleton className="h-10 w-24 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !showInfo) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={onBack} className="gap-2">
          <ArrowLeft size={16} /> Back to TV Shows
        </Button>
        <div className="py-12 text-center text-muted-foreground">
          <p className="text-lg font-medium">{error || "Show not found"}</p>
        </div>
      </div>
    );
  }

  const activeSeasonData = seasons.find((s) => s.seasonNumber === selectedSeason);

  return (
    <div className="space-y-6 pb-12">
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        className="gap-2 text-xs font-semibold cursor-pointer"
      >
        <ArrowLeft size={15} /> Back to TV Shows
      </Button>

      <div className="relative overflow-hidden rounded-2xl border border-border/40 bg-card/60 shadow-2xl">
        {showInfo.backdropUrl && (
          <div className="absolute inset-0 z-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={showInfo.backdropUrl}
              alt=""
              className="h-full w-full object-cover opacity-20 blur-sm scale-105"
            />
            <div className="absolute inset-0 bg-linear-to-t from-background via-background/60 to-transparent" />
          </div>
        )}

        <div className="relative z-10 p-4 sm:p-6 md:p-8 flex flex-col md:flex-row gap-4 sm:gap-6 items-start">
          {showInfo.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={showInfo.posterUrl}
              alt={showInfo.showTitle}
              className="w-28 sm:w-36 md:w-48 aspect-2/3 object-cover rounded-xl shadow-2xl shrink-0 border border-white/10"
            />
          ) : (
            <div className="w-28 sm:w-36 md:w-48 aspect-2/3 bg-muted/40 rounded-xl flex items-center justify-center shrink-0">
              <Tv size={48} className="opacity-40" />
            </div>
          )}

          <div className="flex-1 space-y-3">
            <h1 className="text-2xl md:text-4xl font-extrabold tracking-tight text-foreground">
              {showInfo.showTitle}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-muted-foreground">
              <span className="flex items-center gap-1 bg-primary/10 text-primary px-2.5 py-1 rounded-md">
                <Layers size={13} /> {seasons.length}{" "}
                {seasons.length === 1 ? "Season" : "Seasons"}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setReportTarget({
                    mediaId: showInfo.media_id,
                    fileId: null,
                    label: showInfo.showTitle,
                  })
                }
                className="h-7 gap-1.5 text-[11px] font-semibold cursor-pointer"
              >
                <Flag size={12} />
                Report Show Issue
              </Button>
            </div>

            {showInfo.overview && (
              <p className="text-xs md:text-sm text-muted-foreground leading-relaxed max-w-3xl">
                {showInfo.overview}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-border/50">
        {seasons.map((s) => (
          <Button
            key={s.seasonNumber}
            variant={selectedSeason === s.seasonNumber ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedSeason(s.seasonNumber)}
            className="rounded-lg text-xs font-semibold cursor-pointer shrink-0"
          >
            Season {s.seasonNumber} ({s.episodes.length})
          </Button>
        ))}
      </div>

      {activeSeasonData && (
        <div
          className={
            viewMode === "list"
              ? "mx-auto flex w-full max-w-6xl flex-col gap-2.5"
              : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          }
        >
          {activeSeasonData.episodes.map((ep) => {
            const epCode = `S${String(ep.season_number).padStart(2, "0")}E${String(
              ep.episode_number
            ).padStart(2, "0")}`;
            const sizeSummary =
              ep.versions.length > 1
                ? `${ep.versions.length} Versions`
                : ep.versions[0]?.sizeFormatted ?? "";
            const resolutions = getUniqueResolutions(ep.versions);
            const singleVersion = ep.versions.length === 1 ? ep.versions[0] : null;
            const releaseTags = singleVersion?.release_tags?.trim();

            return viewMode === "list" ? (
              <div
                key={`${ep.season_number}-${ep.episode_number}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onEpisodeAction(ep, "stream");
                }}
                className="navigable-card group relative flex flex-col md:flex-row md:items-center gap-3 md:gap-4 px-3.5 py-3 rounded-xl border border-border/50 bg-card hover:border-primary/40 hover:bg-accent/40 focus:border-primary focus:ring-2 focus:ring-primary focus:outline-none transition-all overflow-hidden cursor-pointer"
              >
                <div className="flex items-start md:items-center gap-3.5 flex-1 min-w-0">
                  <div className="w-24 aspect-video sm:w-28 shrink-0 rounded-lg bg-muted overflow-hidden relative border border-border/50">
                    {ep.still_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ep.still_url}
                        alt={ep.episode_title}
                        className="object-cover w-full h-full"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        <Tv size={18} className="opacity-40" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary shrink-0">
                        {epCode}
                      </span>
                      <h3 className="max-w-full text-sm font-bold tracking-tight text-foreground truncate group-hover:text-primary transition-colors">
                        {ep.episode_title}
                      </h3>
                      {ep.completed ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400 shrink-0">
                          <Check size={10} />
                          Watched
                        </span>
                      ) : ep.percent > 0 ? (
                        <span className="inline-flex items-center rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0">
                          {Math.round(ep.percent)}%
                        </span>
                      ) : null}
                    </div>

                    {ep.episode_overview && (
                      <p className="text-xs text-muted-foreground/85 line-clamp-1">
                        {ep.episode_overview}
                      </p>
                    )}

                    <ReleaseMetaRow
                      resolutions={resolutions}
                      releaseTags={releaseTags}
                      sizeLabel={sizeSummary}
                      className="mt-0.5"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pb-0.5 md:pb-0">
                  <Button
                    size="sm"
                    onClick={() => onEpisodeAction(ep, "stream")}
                    className="h-8 flex-1 md:flex-none text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm cursor-pointer"
                  >
                    <Play size={13} className="fill-current" />
                    Stream
                  </Button>
                  {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => onEpisodeAction(ep, "syncplay")}
                      className="h-8 w-8 shrink-0 text-xs text-amber-400 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                      title="Syncplay with friends"
                    >
                      <Users size={13} />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onEpisodeAction(ep, "copy")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 hover:bg-muted cursor-pointer"
                    title="Copy Stream Link"
                  >
                    <Copy size={13} />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onEpisodeAction(ep, "download")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 hover:bg-muted cursor-pointer"
                    title="Download File"
                  >
                    <Download size={13} />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => onEpisodeAction(ep, "report")}
                    className="h-8 w-8 shrink-0 text-xs border-border/60 bg-background/40 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    title="Report issue"
                  >
                    <Flag size={13} />
                  </Button>
                </div>

                <WatchedProgressBar
                  percent={ep.percent ?? null}
                  completed={ep.completed}
                />
              </div>
            ) : (
              <Card
                key={`${ep.season_number}-${ep.episode_number}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onEpisodeAction(ep, "stream");
                }}
                className="navigable-card group relative overflow-hidden rounded-xl border border-border/40 bg-card/40 hover:border-primary/40 transition-all flex flex-col justify-between focus:ring-4 focus:ring-primary focus:outline-none cursor-pointer"
              >
                <div>
                  <div className="relative aspect-video w-full overflow-hidden bg-muted/40">
                    {ep.still_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ep.still_url}
                        alt={ep.episode_title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
                        <Tv size={36} className="opacity-30" />
                      </div>
                    )}

                    <span className="absolute top-2 left-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md border border-white/10">
                      {epCode}
                    </span>

                    <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                      {sizeSummary}
                    </span>

                    <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5">
                      {compactActions && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              className="h-8 w-8 rounded-full bg-transparent hover:bg-black/50 text-white cursor-pointer transition-colors ring-0 focus:outline-none"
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
                              onClick={() => onEpisodeAction(ep, "stream")}
                              className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-violet-500/10 focus:bg-violet-500/10"
                            >
                              <Play size={14} className="text-violet-400 fill-violet-400" />
                              Stream
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => onEpisodeAction(ep, "copy")}
                              className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-primary/10 focus:bg-primary/10"
                            >
                              <Copy size={14} className="text-muted-foreground" />
                              Copy link
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => onEpisodeAction(ep, "download")}
                              className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-emerald-500/10 focus:bg-emerald-500/10"
                            >
                              <Download size={14} className="text-emerald-400" />
                              Download
                            </DropdownMenuItem>
                            {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                              <DropdownMenuItem
                                onClick={() => onEpisodeAction(ep, "syncplay")}
                                className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-amber-500/10 focus:bg-amber-500/10"
                              >
                                <Users size={14} className="text-amber-400" />
                                Syncplay
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() => onEpisodeAction(ep, "report")}
                              className="gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer text-sm font-medium hover:bg-muted focus:bg-muted"
                            >
                              <Flag size={14} className="text-muted-foreground" />
                              Report issue
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>

                    <WatchedProgressBar
                      percent={ep.percent ?? null}
                      completed={ep.completed}
                    />
                  </div>

                  <div className="p-4 space-y-1.5 flex-1">
                    <h4 className="text-sm font-bold tracking-tight text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                      {ep.episode_title}
                    </h4>
                    {ep.episode_overview && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                        {ep.episode_overview}
                      </p>
                    )}
                  </div>
                </div>

                {!compactActions && (
                  <div className="p-3 pt-0 flex items-center gap-1.5 border-t border-border/20 mt-auto shrink-0">
                    <Button
                      size="sm"
                      onClick={() => onEpisodeAction(ep, "stream")}
                      className="flex-1 h-8 text-xs font-semibold gap-1 bg-primary text-primary-foreground hover:bg-primary/90 shadow-md cursor-pointer"
                    >
                      <Play size={13} className="fill-current" />
                      Stream
                    </Button>
                    {LOCAL_DAEMON_PLAYERS.includes(playerProtocol) && (
                      <Button
                        size="icon"
                        variant="outline"
                        onClick={() => onEpisodeAction(ep, "syncplay")}
                        className="h-8 w-8 shrink-0 text-xs text-amber-400 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                        title="Syncplay with friends"
                      >
                        <Users size={13} />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => onEpisodeAction(ep, "copy")}
                      className="h-8 w-8 shrink-0 text-xs cursor-pointer"
                      title="Copy Stream Link"
                    >
                      <Copy size={13} />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => onEpisodeAction(ep, "download")}
                      className="h-8 w-8 shrink-0 text-xs cursor-pointer"
                      title="Download File"
                    >
                      <Download size={13} />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => onEpisodeAction(ep, "report")}
                      className="h-8 w-8 shrink-0 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      title="Report issue"
                    >
                      <Flag size={13} />
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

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
            {actionState?.episode.versions.map((v) => (
              <Button
                key={v.file_id}
                variant="outline"
                className="flex items-start justify-between h-auto py-3 px-4 hover:bg-muted/50 cursor-pointer text-left w-full gap-3"
                onClick={() => {
                  executeAction(actionState.action, actionState.episode, v);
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
}
