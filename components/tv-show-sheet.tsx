"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, HardDrive, Layers, Tv, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import {
  ActionIconRow,
  VersionPickerModal,
  getUniqueResolutions,
  useIsClient,
  useResolvedBackdrop,
  type MediaActionType,
  type MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { launchPlayback } from "@/lib/client-play";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import {
  isTypingTarget,
  moveFocusSpatially,
  type ArrowDirection,
} from "@/lib/spatial-nav";
import { cn, cleanErrorMessage, safeParseJson } from "@/lib/utils";
import type {
  TvEpisodeGroup,
  TvSeasonGroup,
  TvShowDetailResponse,
  TvShowItem,
} from "@/lib/types";

interface TvShowSheetProps {
  show: TvShowItem | null;
  playerProtocol: string;
  onClose: () => void;
}

function formatEpCode(ep: Pick<TvEpisodeGroup, "season_number" | "episode_number">): string {
  return `S${String(ep.season_number).padStart(2, "0")}E${String(
    ep.episode_number
  ).padStart(2, "0")}`;
}

function formatEpShortCode(
  ep: Pick<TvEpisodeGroup, "episode_number" | "episode_end_number">
): string {
  const start = String(ep.episode_number).padStart(2, "0");
  if (ep.episode_end_number && ep.episode_end_number > ep.episode_number) {
    return `E${start}–E${String(ep.episode_end_number).padStart(2, "0")}`;
  }
  return `E${start}`;
}

function episodeKey(ep: TvEpisodeGroup): string {
  return `${ep.season_number}:${ep.episode_number}:${ep.episode_end_number ?? ""}`;
}

function pickInitialEpisode(season: TvSeasonGroup | undefined): TvEpisodeGroup | null {
  if (!season || season.episodes.length === 0) return null;
  return (
    season.episodes.find((ep) => !ep.completed && ep.percent > 0) ??
    season.episodes.find((ep) => !ep.completed) ??
    season.episodes[0]
  );
}

export function TvShowSheet({ show, playerProtocol, onClose }: TvShowSheetProps) {
  const isClient = useIsClient();
  const panelRef = useRef<HTMLElement>(null);
  const episodeStripRef = useRef<HTMLDivElement>(null);

  const [detailState, setDetailState] = useState<{
    showId: number;
    data: TvShowDetailResponse | null;
    error: string | null;
  } | null>(null);

  const [selectionState, setSelectionState] = useState<{
    showId: number;
    seasonNumber: number | null;
    epKey: string | null;
  } | null>(null);

  const [actionState, setActionState] = useState<{
    showId: number;
    epKey: string;
    action: MediaActionType;
  } | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    mediaId: number;
    fileId: number | null;
    label: string;
  } | null>(null);

  const showId = show?.media_id ?? null;

  useEffect(() => {
    if (!showId) return;
    let cancelled = false;

    fetch(`/api/library/tv/${showId}`)
      .then((res) =>
        safeParseJson<TvShowDetailResponse>(res, "Failed to load show detail")
      )
      .then(({ ok, data, error }) => {
        if (cancelled) return;
        if (!ok || !data) {
          setDetailState({
            showId,
            data: null,
            error: error || "Failed to load show detail",
          });
          return;
        }
        setDetailState({ showId, data, error: null });

        const seasons = data.seasons || [];
        if (seasons.length > 0) {
          let initialSeason = seasons[0].seasonNumber;
          try {
            const saved = sessionStorage.getItem(`webdoma_season_${showId}`);
            const parsed = saved ? parseInt(saved, 10) : NaN;
            if (seasons.some((s) => s.seasonNumber === parsed)) {
              initialSeason = parsed;
            }
          } catch {}

          const seasonObj = seasons.find((s) => s.seasonNumber === initialSeason);
          const initialEp = pickInitialEpisode(seasonObj);
          setSelectionState({
            showId,
            seasonNumber: initialSeason,
            epKey: initialEp ? episodeKey(initialEp) : null,
          });
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setDetailState({
          showId,
          data: null,
          error: e instanceof Error ? e.message : "Failed to load show detail",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [showId]);

  const currentDetail =
    showId && detailState?.showId === showId ? detailState : null;
  const isLoading = Boolean(showId && !currentDetail);
  const seasons = useMemo(
    () => currentDetail?.data?.seasons ?? [],
    [currentDetail]
  );

  const selectedSeasonNumber =
    showId && selectionState?.showId === showId
      ? selectionState.seasonNumber
      : seasons[0]?.seasonNumber ?? null;

  const activeSeason = useMemo(
    () =>
      seasons.find((s) => s.seasonNumber === selectedSeasonNumber) ??
      seasons[0] ??
      null,
    [seasons, selectedSeasonNumber]
  );

  const selectedEpisode = useMemo(() => {
    if (!activeSeason || activeSeason.episodes.length === 0) return null;
    if (showId && selectionState?.showId === showId && selectionState.epKey) {
      const match = activeSeason.episodes.find(
        (ep) => episodeKey(ep) === selectionState.epKey
      );
      if (match) return match;
    }
    return pickInitialEpisode(activeSeason);
  }, [activeSeason, showId, selectionState]);

  const selectedEpKey = selectedEpisode ? episodeKey(selectedEpisode) : null;

  const pendingAction =
    showId &&
    selectedEpKey &&
    actionState?.showId === showId &&
    actionState.epKey === selectedEpKey
      ? actionState.action
      : null;

  const effectiveBackdrop = useResolvedBackdrop(
    show?.tmdb_id ?? null,
    "tv",
    currentDetail?.data?.show.backdropUrl || show?.backdrop_url
  );

  const isOpen = Boolean(show);

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const handleSelectSeason = useCallback(
    (seasonNumber: number) => {
      if (!showId) return;
      try {
        sessionStorage.setItem(`webdoma_season_${showId}`, String(seasonNumber));
      } catch {}
      const target = seasons.find((s) => s.seasonNumber === seasonNumber);
      const nextEp = pickInitialEpisode(target);
      setActionState(null);
      setSelectionState({
        showId,
        seasonNumber,
        epKey: nextEp ? episodeKey(nextEp) : null,
      });
    },
    [showId, seasons]
  );

  useEffect(() => {
    if (!show) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("[role='menu']")) return;
        e.preventDefault();
        e.stopPropagation();
        if (pendingAction) {
          setActionState(null);
        } else {
          onClose();
        }
        return;
      }

      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        if (
          pendingAction ||
          document.querySelector("[role='menu']") ||
          isTypingTarget(e.target) ||
          !panelRef.current
        ) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();

        const activeEl = document.activeElement as HTMLElement | null;
        if (
          (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
          activeEl?.dataset.seasonTrigger === "true" &&
          activeSeason
        ) {
          if (seasons.length > 1) {
            const idx = seasons.findIndex(
              (s) => s.seasonNumber === activeSeason.seasonNumber
            );
            const delta = e.key === "ArrowRight" ? 1 : -1;
            const nextIdx = Math.max(0, Math.min(seasons.length - 1, idx + delta));
            if (nextIdx !== idx) {
              handleSelectSeason(seasons[nextIdx].seasonNumber);
            }
          }
          return;
        }

        const nextEl = moveFocusSpatially(panelRef.current, e.key as ArrowDirection);
        const nextEpKey = nextEl?.dataset.epKey;
        if (nextEpKey && showId && activeSeason) {
          setActionState(null);
          setSelectionState({
            showId,
            seasonNumber: activeSeason.seasonNumber,
            epKey: nextEpKey,
          });
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [show, showId, seasons, activeSeason, pendingAction, onClose, handleSelectSeason]);

  const handleCopyLink = useCallback(async (v: MediaDrawerVersion) => {
    const { url: cdnUrl, error } = await requestQueuedCdnLink(v.file_id);
    if (!cdnUrl) {
      toast.error("Failed to copy link", {
        description: error || "Unable to generate CDN link",
      });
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
    const { url: cdnUrl, error } = await requestQueuedCdnLink(v.file_id);
    if (!cdnUrl) {
      toast.error("Download failed", {
        description: error || "Unable to generate CDN link",
      });
      return;
    }
    window.open(cdnUrl, "_blank");
    toast.success("Download started");
  }, []);

  const handleSyncplay = useCallback(
    async (v: MediaDrawerVersion) => {
      if (!LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) return;
      const { url: cdnUrl, error } = await requestQueuedCdnLink(v.file_id);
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

  const openActionPicker = useCallback(
    (action: MediaActionType) => {
      if (!showId || !selectedEpKey || !selectedEpisode) return;
      if (selectedEpisode.versions.length === 0) return;
      setActionState({ showId, epKey: selectedEpKey, action });
    },
    [showId, selectedEpKey, selectedEpisode]
  );

  const handleSelectVersion = useCallback(
    (version: MediaDrawerVersion) => {
      if (!pendingAction || !show || !selectedEpisode) return;
      const action = pendingAction;
      setActionState(null);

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
        case "report": {
          const epCode = formatEpCode(selectedEpisode);
          onClose();
          setReportTarget({
            mediaId: show.media_id,
            fileId: version.file_id,
            label: `${show.show_title} · ${epCode} (${version.filename})`,
          });
          break;
        }
      }
    },
    [
      pendingAction,
      show,
      selectedEpisode,
      handleStream,
      handleCopyLink,
      handleDownload,
      handleSyncplay,
      onClose,
    ]
  );

  if (!isClient) return null;

  const posterUrl = currentDetail?.data?.show.posterUrl || show?.poster_url || null;
  const overview =
    selectedEpisode?.episode_overview?.trim() ||
    currentDetail?.data?.show.overview?.trim() ||
    show?.overview?.trim() ||
    "No description available.";
  const epResolutions = selectedEpisode
    ? getUniqueResolutions(selectedEpisode.versions)
    : [];
  const epCode = selectedEpisode ? formatEpCode(selectedEpisode) : null;

  return (
    <>
      {createPortal(
        <MotionConfig reducedMotion="user">
          <AnimatePresence>
            {show && (
              <div
                key="tv-show-sheet-portal"
                className="fixed inset-0 z-50 flex items-end justify-center pt-10 sm:pt-14"
                role="dialog"
                aria-modal="true"
                aria-label={show.show_title}
              >
                <motion.div
                  key="tv-show-sheet-scrim"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: "easeOut" }}
                  onClick={() => {
                    if (pendingAction) setActionState(null);
                    else onClose();
                  }}
                  className="fixed inset-0 bg-black/55 backdrop-blur-md"
                />

                <motion.aside
                  ref={panelRef}
                  tabIndex={-1}
                  key={`tv-show-sheet-panel-${show.media_id}`}
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={{
                    type: "spring",
                    stiffness: 360,
                    damping: 36,
                    mass: 0.9,
                  }}
                  className="relative z-10 flex w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] flex-col overflow-hidden rounded-t-3xl bg-[var(--background)] shadow-[0_-24px_64px_-12px_rgba(0,0,0,0.85)] border-t sm:border-x border-white/10 focus:outline-none"
                >
                  <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                    {effectiveBackdrop ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={effectiveBackdrop}
                        alt=""
                        className="h-full w-full object-cover object-center"
                      />
                    ) : posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={posterUrl}
                        alt=""
                        className="h-full w-full object-cover scale-125 blur-2xl"
                      />
                    ) : null}

                    <div className="absolute inset-0 bg-black/70" />
                  </div>

                  <div
                    aria-hidden="true"
                    className="pointer-events-none relative z-20 mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/30"
                  />

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close details"
                    className="absolute top-4 right-4 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/90 backdrop-blur-md border border-white/10 transition-colors hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
                  >
                    <X size={18} />
                  </button>

                  <div className="relative z-10 flex flex-1 flex-col overflow-y-auto px-5 sm:px-8 pt-6 sm:pt-7 pb-7 gap-5">
                    <div className="flex flex-col min-[420px]:flex-row gap-4 sm:gap-6 items-start min-[420px]:items-end">
                      <div className="w-28 sm:w-36 aspect-2/3 shrink-0 overflow-hidden rounded-xl bg-card/80 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                        {posterUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={posterUrl}
                            alt={show.show_title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <Tv size={36} className="opacity-40" />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 min-w-0 flex-col gap-2.5 pb-0.5">
                        <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white leading-tight drop-shadow-md break-words pr-8">
                          {show.show_title}
                        </h2>

                        <div className="flex h-6 flex-nowrap items-center gap-1.5 text-xs font-medium text-white/85 min-w-0">
                          {selectedEpisode && epCode ? (
                            <>
                              <span className="rounded-md bg-primary/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary border border-primary/25 shrink-0">
                                {epCode}
                              </span>
                              <span className="truncate drop-shadow-sm">
                                {selectedEpisode.episode_title}
                              </span>
                            </>
                          ) : isLoading ? (
                            <Skeleton className="h-5 w-40 rounded-md bg-white/15" />
                          ) : null}
                        </div>

                        <div className="flex min-h-5 flex-wrap items-center gap-2 text-xs text-white/75">
                          {show.start_year && (
                            <span className="tabular-nums">{show.start_year}</span>
                          )}

                          {isLoading ? (
                            <Skeleton className="h-4 w-24 rounded-md bg-white/15" />
                          ) : (
                            selectedEpisode && (
                              <>
                                {epResolutions.length > 0 && (
                                  <>
                                    {show.start_year && (
                                      <span
                                        aria-hidden="true"
                                        className="h-3 w-px bg-white/25 shrink-0"
                                      />
                                    )}
                                    <span className="rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold text-white/95 border border-white/15 backdrop-blur-sm">
                                      {epResolutions[0]}
                                    </span>
                                  </>
                                )}
                                {(show.start_year || epResolutions.length > 0) && (
                                  <span
                                    aria-hidden="true"
                                    className="h-3 w-px bg-white/25 shrink-0"
                                  />
                                )}
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  {selectedEpisode.versions.length === 1 &&
                                  selectedEpisode.versions[0]?.sizeFormatted ? (
                                    <HardDrive size={12} className="opacity-80" />
                                  ) : (
                                    <Layers size={12} className="opacity-80" />
                                  )}
                                  {selectedEpisode.versions.length === 1
                                    ? selectedEpisode.versions[0]?.sizeFormatted ||
                                      "1 version"
                                    : `${selectedEpisode.versions.length} versions`}
                                </span>
                                {selectedEpisode.completed ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-400/20">
                                    <Check size={10} />
                                    Watched
                                  </span>
                                ) : selectedEpisode.percent > 0 ? (
                                  <span className="inline-flex items-center rounded-md bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary border border-primary/25 tabular-nums">
                                    {Math.round(selectedEpisode.percent)}%
                                  </span>
                                ) : null}
                              </>
                            )
                          )}
                        </div>

                        <ActionIconRow
                          playerProtocol={playerProtocol}
                          disabled={!selectedEpisode || selectedEpisode.versions.length === 0}
                          onAction={openActionPicker}
                          className="pt-1"
                        />
                      </div>
                    </div>

                    <p className="h-[4.5rem] shrink-0 overflow-y-auto text-sm leading-relaxed text-white/88 drop-shadow-sm">
                      {overview}
                    </p>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/65 drop-shadow-sm">
                          Episodes
                        </h3>

                        {seasons.length > 0 && activeSeason && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                data-season-trigger="true"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                              >
                                Season {activeSeason.seasonNumber}
                                <ChevronDown size={14} className="text-white/75" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              sideOffset={6}
                              className="z-[70] min-w-36 rounded-xl border-0 bg-[var(--menu-surface)] p-1 backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
                            >
                              {seasons.map((s) => {
                                const isActive =
                                  s.seasonNumber === activeSeason.seasonNumber;
                                return (
                                  <DropdownMenuItem
                                    key={s.seasonNumber}
                                    onClick={() => handleSelectSeason(s.seasonNumber)}
                                    className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer"
                                  >
                                    <span>Season {s.seasonNumber}</span>
                                    {isActive && (
                                      <Check size={13} className="text-primary" />
                                    )}
                                  </DropdownMenuItem>
                                );
                              })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>

                      {isLoading ? (
                        <div className="-mx-2 flex gap-3.5 overflow-x-auto px-2 pt-2 pb-3">
                          {Array.from({ length: 4 }).map((_, i) => (
                            <Skeleton
                              key={i}
                              className="h-28 w-44 sm:w-52 shrink-0 rounded-xl bg-white/10"
                            />
                          ))}
                        </div>
                      ) : currentDetail?.error ? (
                        <p className="text-xs text-red-300">{currentDetail.error}</p>
                      ) : activeSeason && activeSeason.episodes.length > 0 ? (
                        <div
                          ref={episodeStripRef}
                          className="-mx-2 flex gap-3.5 overflow-x-auto px-2 pt-2 pb-3 scroll-pl-2 snap-x snap-mandatory"
                        >
                          {activeSeason.episodes.map((ep) => {
                            const key = episodeKey(ep);
                            const isSelected = key === selectedEpKey;
                            const shortCode = formatEpShortCode(ep);

                            return (
                              <button
                                key={key}
                                data-ep-key={key}
                                type="button"
                                onClick={() => {
                                  if (!showId) return;
                                  setActionState(null);
                                  setSelectionState({
                                    showId,
                                    seasonNumber: activeSeason.seasonNumber,
                                    epKey: key,
                                  });
                                }}
                                className="group w-44 sm:w-52 shrink-0 snap-start flex flex-col gap-1.5 text-left cursor-pointer focus:outline-none"
                              >
                                <div
                                  className={cn(
                                    "relative aspect-video w-full overflow-hidden rounded-xl bg-black/50 transition-all",
                                    isSelected
                                      ? "ring-2 ring-primary shadow-[0_8px_20px_-6px_rgba(0,0,0,0.75)] group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black/80"
                                      : "ring-1 ring-white/10 opacity-80 group-hover:opacity-100 group-hover:ring-white/25 group-focus-visible:opacity-100 group-focus-visible:ring-2 group-focus-visible:ring-white/90 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black/80"
                                  )}
                                >
                                  {ep.still_url ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={ep.still_url}
                                      alt={ep.episode_title}
                                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-white/30">
                                      <Tv size={24} />
                                    </div>
                                  )}

                                  <span className="absolute top-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-sm border border-white/10">
                                    {shortCode}
                                  </span>

                                  <WatchedProgressBar
                                    percent={ep.percent ?? null}
                                    completed={ep.completed}
                                  />
                                </div>

                                <span
                                  className={cn(
                                    "line-clamp-1 text-xs font-semibold transition-colors",
                                    isSelected
                                      ? "text-primary"
                                      : "text-white/85 group-hover:text-white"
                                  )}
                                >
                                  {ep.episode_title}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-white/60">No episodes available.</p>
                      )}
                    </div>
                  </div>
                </motion.aside>

                <VersionPickerModal
                  action={pendingAction}
                  title={selectedEpisode?.episode_title ?? show.show_title}
                  subtitle={epCode}
                  versions={selectedEpisode?.versions ?? []}
                  onClose={() => setActionState(null)}
                  onSelect={handleSelectVersion}
                />
              </div>
            )}
          </AnimatePresence>
        </MotionConfig>,
        document.body
      )}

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
}
