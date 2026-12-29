"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Tv, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { PluckableBottomSheet } from "@/components/pluckable-bottom-sheet";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import {
  ActionIconRow,
  VersionShade,
  formatVersionMeta,
  useIsClient,
  useResolvedBackdrop,
  type MediaActionType,
  type MediaDrawerVersion,
} from "@/components/media-detail-drawer";
import {
  copyMediaLink,
  downloadMediaFile,
  launchPlayback,
  launchSyncplay,
} from "@/lib/client-play";
import {
  isTypingTarget,
  moveFocusSpatially,
  type ArrowDirection,
} from "@/lib/spatial-nav";
import { cn, safeParseJson, tmdbBackdropSrcSet, tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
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
  const season = `S${String(ep.season_number).padStart(2, "0")}`;
  if (ep.episode_number == null) return season;
  return `${season}E${String(ep.episode_number).padStart(2, "0")}`;
}

function formatFrameNumber(
  ep: Pick<TvEpisodeGroup, "episode_number" | "episode_end_number">
): string | null {
  if (ep.episode_number == null) return null;
  const start = String(ep.episode_number).padStart(2, "0");
  if (ep.episode_end_number && ep.episode_end_number > ep.episode_number) {
    return `${start}–${String(ep.episode_end_number).padStart(2, "0")}`;
  }
  return start;
}

function episodeKey(ep: TvEpisodeGroup): string {
  if (ep.episode_number == null) return `file:${ep.versions[0].file_id}`;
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

function pickInitialSeason(seasons: TvSeasonGroup[]): TvSeasonGroup {
  const lastWatched = seasons.findLastIndex((s) =>
    s.episodes.some((ep) => ep.completed || ep.percent > 0)
  );
  if (lastWatched === -1) return seasons[0];
  const finished = seasons[lastWatched].episodes.every(
    (ep) => ep.completed || ep.episode_number == null
  );
  if (!finished) return seasons[lastWatched];
  return seasons[lastWatched + 1] ?? seasons[0];
}

interface EpisodeCardProps {
  ep: TvEpisodeGroup;
  epKey: string;
  isSelected: boolean;
  onSelect: (epKey: string) => void;
}

const EpisodeCard = memo(function EpisodeCard({
  ep,
  epKey,
  isSelected,
  onSelect,
}: EpisodeCardProps) {
  const frameNumber = formatFrameNumber(ep);
  const inProgress = !ep.completed && ep.percent > 0;
  const sizeLabel =
    ep.versions.length === 1
      ? ep.versions[0]?.sizeFormatted || "1 version"
      : ep.versions.length > 1
        ? `${ep.versions.length} versions`
        : null;

  return (
    <button
      data-ep-key={epKey}
      type="button"
      onClick={() => onSelect(epKey)}
      onFocus={() => {
        if (!isSelected) onSelect(epKey);
      }}
      className="contain-card group w-44 sm:w-52 shrink-0 snap-start flex flex-col gap-1.5 text-left cursor-pointer focus:outline-none"
    >
      <motion.div
        animate={{ y: isSelected ? -2 : 0 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 380, damping: 28 }}
        className={cn(
          "relative aspect-video w-full rounded-xl transition-[filter,opacity,box-shadow] duration-300",
          isSelected
            ? "opacity-100 grayscale-0 ring-1 ring-white/30 shadow-[0_14px_28px_-10px_rgba(0,0,0,0.85)] group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black/80"
            : "opacity-70 grayscale-[22%] ring-1 ring-white/10 [@media(hover:hover)]:group-hover:opacity-95 [@media(hover:hover)]:group-hover:grayscale-0 [@media(hover:hover)]:group-hover:ring-white/25 group-focus-visible:opacity-100 group-focus-visible:grayscale-0 group-focus-visible:ring-2 group-focus-visible:ring-white/90 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-black/80"
        )}
      >
        <div className="relative h-full w-full overflow-hidden rounded-xl bg-black isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]">
          {ep.still_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ep.still_url}
              alt={ep.episode_title}
              className="h-full w-full object-cover transition-transform duration-300 [@media(hover:hover)]:group-hover:scale-105"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-muted/40 text-white/30">
              <Tv size={24} />
            </div>
          )}

          <WatchedProgressBar
            percent={ep.percent ?? null}
            completed={ep.completed}
          />
        </div>
      </motion.div>

      <div className="flex w-full items-center justify-between gap-2 px-0.5">
        <span
          className={cn(
            "min-w-0 line-clamp-1 text-xs transition-colors duration-200",
            isSelected
              ? "font-semibold text-white"
              : "font-medium text-white/55 [@media(hover:hover)]:group-hover:text-white/90"
          )}
        >
          {frameNumber && (
            <span
              className={cn(
                "mr-1.5 tabular-nums transition-colors duration-200",
                isSelected
                  ? "text-white/75"
                  : "text-white/40 [@media(hover:hover)]:group-hover:text-white/65"
              )}
            >
              {frameNumber}
            </span>
          )}
          {ep.episode_title}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {sizeLabel && (
            <span
              className={cn(
                "whitespace-nowrap text-[11px] tabular-nums transition-colors duration-200",
                isSelected
                  ? "text-white/75"
                  : "text-white/40 [@media(hover:hover)]:group-hover:text-white/65"
              )}
            >
              {sizeLabel}
            </span>
          )}
          {ep.completed ? (
            <Check
              size={11}
              aria-label="Watched"
              className={cn(
                "shrink-0 transition-colors",
                isSelected ? "text-primary" : "text-white/45"
              )}
            />
          ) : inProgress ? (
            <span
              aria-label="In progress"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
            />
          ) : null}
        </span>
      </div>
    </button>
  );
});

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

  const [shadeState, setShadeState] = useState<{
    showId: number;
    epKey: string;
    action: MediaActionType;
  } | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    mediaId: number;
    fileId: number | null;
    label: string;
  } | null>(null);
  const [busyState, setBusyState] = useState<{
    showId: number;
    epKey: string;
    action: MediaActionType;
  } | null>(null);
  const busyEpKeysRef = useRef<Set<string>>(new Set());
  const actionSeqRef = useRef(0);

  const showId = show?.media_id ?? null;

  useEffect(() => {
    if (!showId) return;
    let cancelled = false;
    const controller = new AbortController();

    fetch(`/api/library/tv/${showId}`, { signal: controller.signal })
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
          let initialSeason = pickInitialSeason(seasons).seasonNumber;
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
        if (cancelled || (e instanceof DOMException && e.name === "AbortError")) return;
        setDetailState({
          showId,
          data: null,
          error: e instanceof Error ? e.message : "Failed to load show detail",
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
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
    shadeState?.showId === showId &&
    shadeState.epKey === selectedEpKey
      ? shadeState.action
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
      setShadeState(null);
      setSelectionState({
        showId,
        seasonNumber,
        epKey: nextEp ? episodeKey(nextEp) : null,
      });
    },
    [showId, seasons]
  );

  const handleSelectEpisode = useCallback(
    (epKey: string) => {
      if (!showId || !activeSeason) return;
      setShadeState(null);
      setSelectionState((prev) =>
        prev?.showId === showId &&
        prev.seasonNumber === activeSeason.seasonNumber &&
        prev.epKey === epKey
          ? prev
          : {
              showId,
              seasonNumber: activeSeason.seasonNumber,
              epKey,
            }
      );
    },
    [showId, activeSeason]
  );

  useEffect(() => {
    if (!show) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("[role='menu']")) return;
        e.preventDefault();
        e.stopPropagation();
        if (pendingAction) {
          setShadeState(null);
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

        const nextEl = moveFocusSpatially(panelRef.current, e.key as ArrowDirection, {
          skipInvisible: true,
        });
        const nextEpKey =
          nextEl?.dataset.epKey ??
          nextEl?.closest<HTMLElement>("[data-ep-key]")?.dataset.epKey;
        if (nextEpKey && showId && activeSeason) {
          handleSelectEpisode(nextEpKey);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [
    show,
    showId,
    seasons,
    activeSeason,
    pendingAction,
    onClose,
    handleSelectSeason,
    handleSelectEpisode,
  ]);

  const executeEpisodeAction = useCallback(
    async (action: MediaActionType, version: MediaDrawerVersion) => {
      if (!show || !selectedEpisode || !selectedEpKey) return;

      if (action === "report") {
        const epCode = formatEpCode(selectedEpisode);
        const meta = formatVersionMeta(version);
        onClose();
        setReportTarget({
          mediaId: show.media_id,
          fileId: version.file_id,
          label: `${show.show_title} · ${epCode}${meta ? ` · ${meta}` : ""}`,
        });
        return;
      }

      const busyKey = `${show.media_id}:${selectedEpKey}`;
      if (busyEpKeysRef.current.has(busyKey)) return;

      busyEpKeysRef.current.add(busyKey);
      const seq = ++actionSeqRef.current;
      setBusyState({ showId: show.media_id, epKey: selectedEpKey, action });

      try {
        switch (action) {
          case "stream":
            await launchPlayback({ fileId: version.file_id, playerProtocol });
            break;
          case "copy":
            await copyMediaLink(version.file_id, "Stream link copied");
            break;
          case "download":
            await downloadMediaFile(version.file_id);
            break;
          case "syncplay":
            await launchSyncplay(version.file_id, playerProtocol);
            break;
        }
      } finally {
        busyEpKeysRef.current.delete(busyKey);
        if (actionSeqRef.current === seq) {
          setBusyState(null);
        }
      }
    },
    [show, selectedEpisode, selectedEpKey, playerProtocol, onClose]
  );

  const handleAction = useCallback(
    (action: MediaActionType) => {
      if (!showId || !selectedEpKey || !selectedEpisode) return;
      if (selectedEpisode.versions.length === 0) return;
      if (selectedEpisode.versions.length === 1) {
        void executeEpisodeAction(action, selectedEpisode.versions[0]);
        return;
      }
      setShadeState({ showId, epKey: selectedEpKey, action });
    },
    [showId, selectedEpKey, selectedEpisode, executeEpisodeAction]
  );

  const handleSelectVersion = useCallback(
    (version: MediaDrawerVersion) => {
      if (!pendingAction) return;
      const action = pendingAction;
      setShadeState(null);
      void executeEpisodeAction(action, version);
    },
    [pendingAction, executeEpisodeAction]
  );

  if (!isClient) return null;

  const posterUrl = currentDetail?.data?.show.posterUrl || show?.poster_url || null;
  const overview =
    currentDetail?.data?.show.overview?.trim() ||
    show?.overview?.trim() ||
    "No description available.";
  const singleResolution =
    selectedEpisode?.versions.length === 1
      ? selectedEpisode.versions[0]?.resolution?.trim() || null
      : null;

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
                <PluckableBottomSheet
                  panelRef={panelRef}
                  scrimKey="tv-show-sheet-scrim"
                  panelKey={`tv-show-sheet-panel-${show.media_id}`}
                  maxWidthClassName="max-w-4xl"
                  maxHeightClassName="max-h-[92vh] sm:max-h-[88vh]"
                  onScrimClick={() => {
                    if (pendingAction) setShadeState(null);
                    else onClose();
                  }}
                  onPluckClose={onClose}
                >
                  <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                    {effectiveBackdrop ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={tmdbSizedUrl(effectiveBackdrop, "w1280")}
                        srcSet={tmdbBackdropSrcSet(effectiveBackdrop)}
                        sizes="100vw"
                        alt=""
                        decoding="async"
                        className="h-full w-full object-cover object-center"
                      />
                    ) : posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={tmdbSizedUrl(posterUrl, "w500")}
                        alt=""
                        decoding="async"
                        className="h-full w-full object-cover scale-125 blur-xl sm:blur-2xl"
                      />
                    ) : null}

                    <div className="absolute inset-0 bg-black/72" />
                  </div>

                  <div aria-hidden="true" className="hidden sm:block h-3.5 shrink-0" />

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close details"
                    className="absolute top-3.5 right-3.5 min-[420px]:top-4 min-[420px]:right-4 z-20 inline-flex h-8 w-8 min-[420px]:h-9 min-[420px]:w-9 items-center justify-center rounded-full bg-black/65 sm:bg-black/50 text-white/90 sm:backdrop-blur-md border border-white/10 transition-colors hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
                  >
                    <X size={17} />
                  </button>

                  <div className="relative z-10 flex flex-1 flex-col overflow-y-auto px-4 min-[420px]:px-5 sm:px-8 pt-5 min-[420px]:pt-6 sm:pt-7 pb-6 min-[420px]:pb-7 gap-2.5 min-[420px]:gap-3">
                    <div className="mb-1.5 min-[420px]:mb-2 grid grid-cols-[auto_minmax(0,1fr)] min-[360px]:grid-rows-[1fr_auto] gap-x-3 min-[360px]:gap-x-3.5 min-[420px]:gap-x-4 sm:gap-x-6 gap-y-3 min-[360px]:gap-y-2 min-[420px]:gap-y-2.5 items-end">
                      <div className="col-start-1 row-start-1 min-[360px]:row-span-2 w-20 min-[360px]:w-[88px] min-[420px]:w-28 sm:w-36 aspect-2/3 shrink-0 overflow-hidden rounded-xl bg-card/80 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                        {posterUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={tmdbSizedUrl(posterUrl, "w500")}
                            srcSet={tmdbPosterSrcSet(posterUrl)}
                            sizes="(max-width: 419px) 88px, 144px"
                            alt={show.show_title}
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <Tv size={36} className="opacity-40" />
                          </div>
                        )}
                      </div>

                      <div className="col-start-2 row-start-1 flex min-w-0 flex-col gap-1.5 min-[420px]:gap-2.5 self-end pb-0.5">
                        <h2 className="text-lg min-[360px]:text-xl min-[420px]:text-2xl sm:text-3xl font-display font-bold tracking-tight text-white leading-tight drop-shadow-md break-words pr-7 min-[420px]:pr-8">
                          {show.show_title}
                        </h2>

                        <div className="flex min-h-5 flex-wrap items-center gap-1.5 min-[420px]:gap-2 text-[11px] min-[420px]:text-xs text-white/75">
                          {show.start_year && (
                            <span className="tabular-nums">{show.start_year}</span>
                          )}

                          {isLoading ? (
                            <Skeleton className="h-4 w-14 rounded-md bg-white/15" />
                          ) : (
                            selectedEpisode && (
                              <>
                                {singleResolution && (
                                  <>
                                    {show.start_year && (
                                      <span
                                        aria-hidden="true"
                                        className="h-3 w-px bg-white/25 shrink-0"
                                      />
                                    )}
                                    <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white/95 border border-white/15">
                                      {singleResolution}
                                    </span>
                                  </>
                                )}
                                {!selectedEpisode.completed && selectedEpisode.percent > 0 && (
                                  <span className="inline-flex items-center rounded-md bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-white border border-primary/25 tabular-nums">
                                    {Math.round(selectedEpisode.percent)}%
                                  </span>
                                )}
                              </>
                            )
                          )}
                        </div>
                      </div>

                      <ActionIconRow
                        compactDock
                        playerProtocol={playerProtocol}
                        disabled={!selectedEpisode || selectedEpisode.versions.length === 0}
                        busyAction={
                          showId &&
                          selectedEpKey &&
                          busyState?.showId === showId &&
                          busyState.epKey === selectedEpKey
                            ? busyState.action
                            : null
                        }
                        onAction={handleAction}
                        className="col-span-2 row-start-2 min-[360px]:col-span-1 min-[360px]:col-start-2 min-[360px]:row-start-2 self-end min-[420px]:pt-0.5"
                      />
                    </div>

                    <div className="max-h-[3.75rem] min-[420px]:max-h-[4.5rem] shrink-0 overflow-y-auto">
                      {isLoading && !show?.overview?.trim() ? (
                        <div className="space-y-2 pt-0.5" aria-hidden="true">
                          <Skeleton className="h-3.5 w-full rounded-md bg-white/15" />
                          <Skeleton className="h-3.5 w-11/12 rounded-md bg-white/15" />
                          <Skeleton className="h-3.5 w-3/5 rounded-md bg-white/10" />
                        </div>
                      ) : (
                        <p className="text-xs min-[420px]:text-sm leading-relaxed text-white/88 drop-shadow-sm">
                          {overview}
                        </p>
                      )}
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/65 drop-shadow-sm">
                          Episodes
                        </h3>

                        {isLoading ? (
                          <Skeleton className="h-[30px] w-24 rounded-xl bg-white/12" />
                        ) : seasons.length > 0 && activeSeason ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                data-season-trigger="true"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/60 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                              >
                                Season {activeSeason.seasonNumber}
                                <ChevronDown size={14} className="text-white/75" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              sideOffset={6}
                              className="z-[70] min-w-36 rounded-xl border-0 bg-[var(--menu-surface)] p-1 backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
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
                                      <Check size={13} className="text-foreground" />
                                    )}
                                  </DropdownMenuItem>
                                );
                              })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>

                      {isLoading ? (
                        <div className="-mx-2 flex gap-5 overflow-x-auto px-2 pt-2 pb-3">
                          {Array.from({ length: 4 }).map((_, i) => (
                            <div
                              key={i}
                              className="w-44 sm:w-52 shrink-0 flex flex-col gap-1.5"
                            >
                              <div className="relative aspect-video w-full overflow-hidden rounded-xl ring-1 ring-white/10">
                                <Skeleton className="h-full w-full rounded-none bg-white/12" />
                              </div>
                              <div className="flex items-center justify-between gap-2 px-0.5">
                                <Skeleton className="h-3.5 w-2/3 rounded-md bg-white/12" />
                                <Skeleton className="h-3 w-10 shrink-0 rounded-md bg-white/10" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : currentDetail?.error ? (
                        <p className="text-xs text-red-300">{currentDetail.error}</p>
                      ) : activeSeason && activeSeason.episodes.length > 0 ? (
                        <div
                          ref={episodeStripRef}
                          className="-mx-2 flex gap-5 overflow-x-auto px-2 pt-2 pb-3 scroll-pl-2 scroll-pr-2 snap-x snap-mandatory"
                        >
                          {activeSeason.episodes.map((ep) => {
                            const key = episodeKey(ep);
                            return (
                              <EpisodeCard
                                key={key}
                                ep={ep}
                                epKey={key}
                                isSelected={key === selectedEpKey}
                                onSelect={handleSelectEpisode}
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-white/60">No episodes available.</p>
                      )}
                    </div>
                  </div>

                  <VersionShade
                    action={pendingAction}
                    versions={selectedEpisode?.versions ?? []}
                    onClose={() => setShadeState(null)}
                    onSelect={handleSelectVersion}
                  />
                </PluckableBottomSheet>
              </div>
            )}
          </AnimatePresence>
        </MotionConfig>,
        document.body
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
}
