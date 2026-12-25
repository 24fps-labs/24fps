"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { ArrowLeft, Tv, Layers, Flag, Check, ChevronRight } from "lucide-react";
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
import {
  MediaDetailDrawer,
  type MediaActionType,
  type MediaDrawerItem,
  type MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import type {
  TvEpisodeGroup,
  TvSeasonGroup,
  TvShowDetailResponse,
} from "@/lib/types";

interface TvShowDetailProps {
  showId: number;
  playerProtocol: string;
  onBack: () => void;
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

function episodeKey(ep: TvEpisodeGroup): string {
  return `${ep.season_number}:${ep.episode_number}:${ep.episode_end_number ?? ""}`;
}

export function TvShowDetail({ showId, playerProtocol, onBack }: TvShowDetailProps) {
  const { viewMode } = useFileStore();

  const [showInfo, setShowInfo] = useState<TvShowDetailResponse["show"] | null>(null);
  const [seasons, setSeasons] = useState<TvSeasonGroup[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedEpisodeKey, setSelectedEpisodeKey] = useState<string | null>(null);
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
      if (document.querySelector("[role='dialog']")) return;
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

  const selectedEpisode = useMemo(() => {
    if (!selectedEpisodeKey) return null;
    for (const season of seasons) {
      const found = season.episodes.find((ep) => episodeKey(ep) === selectedEpisodeKey);
      if (found) return found;
    }
    return null;
  }, [seasons, selectedEpisodeKey]);

  const drawerItem: MediaDrawerItem | null = useMemo(() => {
    if (!selectedEpisode || !showInfo) return null;
    const epCode = `S${String(selectedEpisode.season_number).padStart(2, "0")}E${String(
      selectedEpisode.episode_number
    ).padStart(2, "0")}`;
    return {
      kind: "episode",
      mediaId: showInfo.media_id,
      tmdbId: showInfo.tmdbId,
      title: selectedEpisode.episode_title,
      subtitle: showInfo.showTitle,
      episodeCode: epCode,
      posterUrl: showInfo.posterUrl,
      backdropUrl: showInfo.backdropUrl || selectedEpisode.still_url,
      overview: selectedEpisode.episode_overview || showInfo.overview,
      percent: selectedEpisode.percent,
      completed: selectedEpisode.completed,
      versions: selectedEpisode.versions,
    };
  }, [selectedEpisode, showInfo]);

  const handleCopyLink = useCallback(async (v: MediaDrawerVersion) => {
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
    async (v: MediaDrawerVersion) => {
      await launchPlayback({ fileId: v.file_id, playerProtocol });
    },
    [playerProtocol]
  );

  const handleDownload = useCallback(async (v: MediaDrawerVersion) => {
    const { url: cdnUrl, error: err } = await requestQueuedCdnLink(v.file_id);
    if (!cdnUrl) {
      toast.error("Download failed", { description: err || "Unable to generate CDN link" });
      return;
    }
    window.open(cdnUrl, "_blank");
    toast.success("Download started");
  }, []);

  const handleSyncplay = useCallback(
    async (v: MediaDrawerVersion) => {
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

  const handleDrawerAction = useCallback(
    (action: MediaActionType, v: MediaDrawerVersion) => {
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
          if (showInfo && selectedEpisode) {
            const epCode = `S${String(selectedEpisode.season_number).padStart(2, "0")}E${String(
              selectedEpisode.episode_number
            ).padStart(2, "0")}`;
            setReportTarget({
              mediaId: showInfo.media_id,
              fileId: v.file_id,
              label: `${showInfo.showTitle} · ${epCode} (${v.filename})`,
            });
          }
          break;
      }
    },
    [handleStream, handleCopyLink, handleDownload, handleSyncplay, showInfo, selectedEpisode]
  );

  const handleCloseDrawer = useCallback(() => {
    setSelectedEpisodeKey(null);
  }, []);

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
            const epKey = episodeKey(ep);
            const epCode = `S${String(ep.season_number).padStart(2, "0")}E${String(
              ep.episode_number
            ).padStart(2, "0")}`;
            const sizeSummary =
              ep.versions.length > 1
                ? `${ep.versions.length} Versions`
                : ep.versions[0]?.sizeFormatted ?? "";
            const resolutions = getUniqueResolutions(ep.versions);

            return viewMode === "list" ? (
              <div
                key={epKey}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedEpisodeKey(epKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedEpisodeKey(epKey);
                  }
                }}
                className="navigable-card group relative flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl border border-border/50 bg-card hover:border-primary/40 hover:bg-accent/40 focus:border-primary focus:ring-2 focus:ring-primary focus:outline-none transition-all overflow-hidden cursor-pointer"
              >
                <div className="w-24 aspect-video sm:w-28 shrink-0 rounded-lg bg-muted overflow-hidden relative border border-border/50">
                  {ep.still_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ep.still_url}
                      alt={ep.episode_title}
                      className="object-cover w-full h-full transition-transform duration-300 group-hover:scale-105"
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
                      <span className="inline-flex items-center rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0 tabular-nums">
                        {Math.round(ep.percent)}%
                      </span>
                    ) : null}
                  </div>

                  {(resolutions.length > 0 || sizeSummary) && (
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                      {resolutions.slice(0, 2).map((res) => (
                        <span
                          key={res}
                          className="shrink-0 whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground/85 border border-border/50"
                        >
                          {res}
                        </span>
                      ))}
                      {resolutions.length > 0 && sizeSummary && (
                        <span
                          aria-hidden="true"
                          className="h-3 w-px shrink-0 bg-border/80"
                        />
                      )}
                      {sizeSummary && (
                        <span className="shrink-0 whitespace-nowrap tabular-nums">
                          {sizeSummary}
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
                  percent={ep.percent ?? null}
                  completed={ep.completed}
                />
              </div>
            ) : (
              <Card
                key={epKey}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedEpisodeKey(epKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedEpisodeKey(epKey);
                  }
                }}
                className="navigable-card group relative overflow-hidden rounded-xl border border-border/40 bg-card hover:border-primary/40 hover:shadow-xl hover:shadow-primary/10 transition-all flex flex-col focus:ring-4 focus:ring-primary focus:outline-none cursor-pointer"
              >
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

                  {ep.versions.length > 1 && (
                    <span className="absolute top-2 right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-black/75 px-1.5 text-[10px] font-bold text-white backdrop-blur-md border border-white/10">
                      {ep.versions.length}
                    </span>
                  )}

                  <WatchedProgressBar
                    percent={ep.percent ?? null}
                    completed={ep.completed}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                  <h4 className="min-w-0 truncate text-sm font-bold tracking-tight text-foreground group-hover:text-primary transition-colors">
                    {ep.episode_title}
                  </h4>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {ep.completed ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                        <Check size={10} />
                      </span>
                    ) : ep.percent > 0 ? (
                      <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                        {Math.round(ep.percent)}%
                      </span>
                    ) : null}
                    {sizeSummary && (
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {sizeSummary}
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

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
    </div>
  );
}
