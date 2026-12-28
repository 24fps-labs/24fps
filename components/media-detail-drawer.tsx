"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Copy,
  Download,
  Film,
  Flag,
  HardDrive,
  Layers,
  Loader2,
  Play,
  Tv,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { PluckableBottomSheet } from "@/components/pluckable-bottom-sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import {
  isTypingTarget,
  moveFocusSpatially,
  type ArrowDirection,
} from "@/lib/spatial-nav";
import { cn, tmdbBackdropSrcSet, tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";

export type MediaActionType = "stream" | "copy" | "download" | "syncplay" | "report";

export interface MediaDrawerVersion {
  file_id: number;
  resolution: string | null;
  release_tags: string | null;
  sizeFormatted: string;
  percent: number;
  completed: boolean;
}

export function formatVersionMeta(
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

export interface MediaDrawerItem {
  kind: "movie" | "episode";
  mediaId: number;
  tmdbId: number;
  title: string;
  subtitle?: string | null;
  year?: string | null;
  episodeCode?: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string | null;
  percent: number;
  completed: boolean;
  versions: MediaDrawerVersion[];
}

interface MediaDetailDrawerProps {
  item: MediaDrawerItem | null;
  playerProtocol: string;
  busyAction?: MediaActionType | null;
  onClose: () => void;
  onExecuteAction: (action: MediaActionType, version: MediaDrawerVersion) => void;
}

const ACTION_META: Record<
  MediaActionType,
  { title: string; iconClass: string; Icon: typeof Play }
> = {
  stream: {
    title: "Stream version",
    iconClass: "text-white",
    Icon: Play,
  },
  syncplay: {
    title: "Syncplay version",
    iconClass: "text-amber-300",
    Icon: Users,
  },
  copy: {
    title: "Copy link",
    iconClass: "text-white",
    Icon: Copy,
  },
  download: {
    title: "Download version",
    iconClass: "text-emerald-300",
    Icon: Download,
  },
  report: {
    title: "Report version",
    iconClass: "text-amber-300",
    Icon: Flag,
  },
};

const clientBackdropCache = new Map<string, string | null>();
const emptySubscribe = () => () => {};

export function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function normalizeBackdropUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return `https://image.tmdb.org/t/p/w1280${trimmed}`;
  }
  return trimmed;
}

export function useResolvedBackdrop(
  tmdbId: number | null,
  tmdbType: "movie" | "tv",
  rawBackdropUrl: string | null | undefined
): string | null {
  const cacheKey = tmdbId && tmdbId > 0 ? `${tmdbType}:${tmdbId}` : null;
  const propBackdrop = normalizeBackdropUrl(rawBackdropUrl);

  const [fetched, setFetched] = useState<{ key: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!cacheKey || propBackdrop || !tmdbId) return;
    if (clientBackdropCache.has(cacheKey)) return;

    const controller = new AbortController();
    fetch(`/api/tmdb/backdrop?tmdbId=${tmdbId}&type=${tmdbType}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { backdrop_url?: string | null } | null) => {
        if (controller.signal.aborted) return;
        const url = normalizeBackdropUrl(data?.backdrop_url);
        clientBackdropCache.set(cacheKey, url);
        setFetched({ key: cacheKey, url });
      })
      .catch(() => {});

    return () => controller.abort();
  }, [cacheKey, propBackdrop, tmdbId, tmdbType]);

  if (propBackdrop) return propBackdrop;
  if (!cacheKey) return null;
  if (clientBackdropCache.has(cacheKey)) {
    return clientBackdropCache.get(cacheKey) ?? null;
  }
  return fetched?.key === cacheKey ? fetched.url : null;
}

const TOOLTIP_CLASS =
  "pointer-events-none z-[70] border-0 bg-[var(--menu-surface)] px-2.5 py-1 text-xs font-medium text-foreground backdrop-blur-md sm:backdrop-blur-xl [box-shadow:var(--menu-shadow)]";

const BUSY_LABELS: Record<MediaActionType, string> = {
  stream: "Launching...",
  syncplay: "Launching Syncplay...",
  copy: "Copying link...",
  download: "Preparing download...",
  report: "Report Issue",
};

interface ActionIconRowProps {
  playerProtocol: string;
  disabled?: boolean;
  busyAction?: MediaActionType | null;
  onAction: (action: MediaActionType) => void;
  className?: string;
  compactDock?: boolean;
}

export function ActionIconRow({
  playerProtocol,
  disabled = false,
  busyAction = null,
  onAction,
  className,
  compactDock = false,
}: ActionIconRowProps) {
  const canSyncplay = LOCAL_DAEMON_PLAYERS.includes(playerProtocol);
  const isRowDisabled = disabled || Boolean(busyAction);
  const [hoveredAction, setHoveredAction] = useState<MediaActionType | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoverTooltip = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredAction(null);
  };

  const scheduleHoverTooltip = (action: MediaActionType, pointerType: string) => {
    if (pointerType === "touch") return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null;
      setHoveredAction(action);
    }, 150);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const secondary3d =
    "border-0 bg-zinc-900/90 shadow-[0_2px_6px_rgba(0,0,0,0.4)] hover:shadow-[0_2px_6px_rgba(0,0,0,0.4)] active:translate-y-px active:shadow-[0_1px_2px_rgba(0,0,0,0.35)] focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-0 transition-all";

  const buttons: Array<{
    action: MediaActionType;
    label: string;
    Icon: typeof Play;
    variant: "default" | "outline";
    className: string;
    iconClassName?: string;
  }> = [
    {
      action: "stream",
      label: "Stream",
      Icon: Play,
      variant: "default",
      className:
        "border-0 bg-primary text-primary-foreground hover:bg-primary/90 shadow-[0_2px_6px_rgba(0,0,0,0.38)] hover:shadow-[0_2px_6px_rgba(0,0,0,0.38)] active:translate-y-px active:shadow-[0_1px_2px_rgba(0,0,0,0.32)] focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-0 transition-all",
      iconClassName: "fill-current",
    },
    ...(canSyncplay
      ? [
          {
            action: "syncplay" as const,
            label: "Syncplay",
            Icon: Users,
            variant: "outline" as const,
            className: cn(
              "text-amber-300 hover:bg-zinc-800 hover:text-amber-200",
              secondary3d
            ),
          },
        ]
      : []),
    {
      action: "copy",
      label: "Copy Link",
      Icon: Copy,
      variant: "outline",
      className: cn(
        "text-white hover:bg-zinc-800 hover:text-white",
        secondary3d
      ),
    },
    {
      action: "download",
      label: "Download",
      Icon: Download,
      variant: "outline",
      className: cn(
        "text-emerald-300 hover:bg-zinc-800 hover:text-emerald-200",
        secondary3d
      ),
    },
    {
      action: "report",
      label: "Report Issue",
      Icon: Flag,
      variant: "outline",
      className: cn(
        "text-white/80 hover:bg-zinc-800 hover:text-white",
        secondary3d
      ),
    },
  ];

  return (
    <TooltipProvider delayDuration={150}>
      <div
        className={cn(
          compactDock
            ? "flex w-full items-center gap-1.5 min-[360px]:w-auto min-[360px]:flex-wrap min-[420px]:gap-2"
            : "flex flex-wrap items-center gap-1.5 min-[420px]:gap-2",
          className
        )}
      >
        {buttons.map(({ action, label, Icon, variant, className: btnClass, iconClassName }) => {
          const isBusy = busyAction === action;
          const displayLabel = isBusy ? BUSY_LABELS[action] : label;
          const isTooltipOpen = hoveredAction === action;

          return (
            <Tooltip key={action} open={isTooltipOpen}>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant={variant}
                  disabled={isRowDisabled}
                  aria-busy={isBusy}
                  aria-label={displayLabel}
                  data-action={action}
                  onPointerEnter={(e) => scheduleHoverTooltip(action, e.pointerType)}
                  onPointerLeave={clearHoverTooltip}
                  onPointerDown={clearHoverTooltip}
                  onBlur={clearHoverTooltip}
                  onClick={() => {
                    clearHoverTooltip();
                    onAction(action);
                  }}
                  className={cn(
                    compactDock
                      ? "h-9 flex-1 min-w-0 min-[360px]:flex-none min-[360px]:w-9 min-[360px]:shrink-0 min-[420px]:h-10 min-[420px]:w-10 rounded-lg min-[420px]:rounded-xl [&_svg]:size-[15px] min-[420px]:[&_svg]:size-[17px] cursor-pointer disabled:opacity-45"
                      : "h-9 w-9 min-[420px]:h-10 min-[420px]:w-10 rounded-lg min-[420px]:rounded-xl [&_svg]:size-[15px] min-[420px]:[&_svg]:size-[17px] cursor-pointer shrink-0 disabled:opacity-45",
                    isBusy && "disabled:opacity-90",
                    btnClass
                  )}
                >
                  {isBusy ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Icon size={17} className={iconClassName} />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8} className={TOOLTIP_CLASS}>
                {displayLabel}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}

interface VersionShadeProps {
  action: MediaActionType | null;
  versions: MediaDrawerVersion[];
  onClose: () => void;
  onSelect: (version: MediaDrawerVersion) => void;
}

const SHADE_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 36,
  mass: 0.85,
};

export function VersionShade({
  action,
  versions,
  onClose,
  onSelect,
}: VersionShadeProps) {
  const shadeRef = useRef<HTMLDivElement>(null);
  const meta = action ? ACTION_META[action] : null;
  const MetaIcon = meta?.Icon ?? Play;

  useEffect(() => {
    if (!action) return;

    const focusTimer = requestAnimationFrame(() => {
      shadeRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        if (isTypingTarget(e.target) || !shadeRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        moveFocusSpatially(shadeRef.current, e.key as ArrowDirection);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [action]);

  return (
    <AnimatePresence>
      {action && meta && (
        <motion.div
          key="version-shade-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="absolute inset-0 z-20 bg-black/55 sm:bg-black/38 sm:backdrop-blur-[2px]"
        />
      )}
      {action && meta && (
        <motion.div
          key="version-shade-wrapper"
          initial={{ y: "-100%", opacity: 0.92 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-100%", opacity: 0.92 }}
          transition={SHADE_SPRING}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex max-h-[76%] justify-center px-4"
        >
          <div
            ref={shadeRef}
            tabIndex={-1}
            className="pointer-events-auto flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-b-2xl border-x border-b border-white/10 bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)] focus:outline-none"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 pt-3.5 sm:pt-6 pb-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <MetaIcon
                  size={13}
                  className={cn(
                    "shrink-0",
                    meta.iconClass,
                    action === "stream" && "fill-current"
                  )}
                />
                <span className="truncate text-xs font-semibold tracking-tight text-foreground">
                  {meta.title}
                </span>
                <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {versions.length}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close version picker"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/8 text-muted-foreground transition-colors hover:bg-white/16 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
              {versions.map((v) => {
                const resolution = v.resolution?.trim() || null;
                const releaseTags = v.release_tags?.trim() || null;

                return (
                  <button
                    key={v.file_id}
                    data-version-option="true"
                    type="button"
                    onClick={() => onSelect(v)}
                    className="flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {resolution && (
                        <span className="shrink-0 rounded-md border border-white/12 bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                          {resolution}
                        </span>
                      )}
                      {releaseTags && (
                        <span className="break-words text-xs font-medium leading-snug text-muted-foreground">
                          {releaseTags}
                        </span>
                      )}
                      {!resolution && !releaseTags && (
                        <span className="text-xs font-medium text-muted-foreground">
                          Standard
                        </span>
                      )}
                      {!v.completed && v.percent > 0 && (
                        <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-foreground">
                          {Math.round(v.percent)}%
                        </span>
                      )}
                    </div>

                    <span className="shrink-0 whitespace-nowrap pt-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground">
                      {v.sizeFormatted}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MediaDetailDrawer({
  item,
  playerProtocol,
  busyAction = null,
  onClose,
  onExecuteAction,
}: MediaDetailDrawerProps) {
  const isClient = useIsClient();
  const panelRef = useRef<HTMLElement>(null);

  const itemKey = item
    ? `${item.kind}:${item.mediaId}:${item.episodeCode ?? ""}`
    : null;
  const tmdbType = item?.kind === "episode" ? "tv" : "movie";

  const [shadeState, setShadeState] = useState<{
    itemKey: string;
    action: MediaActionType;
  } | null>(null);
  const pendingAction =
    itemKey && shadeState?.itemKey === itemKey ? shadeState.action : null;

  const effectiveBackdrop = useResolvedBackdrop(
    item?.tmdbId ?? null,
    tmdbType,
    item?.backdropUrl
  );

  const isOpen = Boolean(item);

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

  useEffect(() => {
    if (!item) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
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
        if (pendingAction || isTypingTarget(e.target) || !panelRef.current) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        moveFocusSpatially(panelRef.current, e.key as ArrowDirection);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [item, pendingAction, onClose]);

  if (!isClient) return null;

  const singleResolution =
    item?.versions.length === 1 ? item.versions[0]?.resolution?.trim() || null : null;

  const handleActionExecution = (
    action: MediaActionType,
    version: MediaDrawerVersion
  ) => {
    if (action === "report") {
      onClose();
    }
    onExecuteAction(action, version);
  };

  const handleAction = (action: MediaActionType) => {
    if (!itemKey || !item || item.versions.length === 0) return;
    if (item.versions.length === 1) {
      handleActionExecution(action, item.versions[0]);
      return;
    }
    setShadeState({ itemKey, action });
  };

  const handleSelectVersion = (version: MediaDrawerVersion) => {
    if (!pendingAction) return;
    const action = pendingAction;
    setShadeState(null);
    handleActionExecution(action, version);
  };

  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {item && (
          <div
            key="media-detail-portal"
            className="fixed inset-0 z-50 flex items-end justify-center pt-10 sm:pt-16"
            role="dialog"
            aria-modal="true"
            aria-label={item.title}
          >
            <PluckableBottomSheet
              panelRef={panelRef}
              scrimKey="media-detail-scrim"
              panelKey={`media-detail-panel-${itemKey}`}
              maxWidthClassName="max-w-3xl"
              maxHeightClassName="max-h-[90vh] sm:max-h-[85vh]"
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
                ) : item.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tmdbSizedUrl(item.posterUrl, "w500")}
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
                className="absolute top-4 right-4 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/65 sm:bg-black/50 text-white/90 sm:backdrop-blur-md border border-white/10 transition-colors hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
              >
                <X size={18} />
              </button>

              <div className="relative z-10 flex flex-1 flex-col overflow-y-auto px-5 sm:px-8 pt-6 sm:pt-8 pb-7 sm:pb-8 gap-5 sm:gap-6">
                <div className="flex flex-col min-[420px]:flex-row gap-4 sm:gap-6 items-start min-[420px]:items-end">
                  <div className="w-28 sm:w-36 aspect-2/3 shrink-0 overflow-hidden rounded-xl bg-card/80 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                    {item.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={tmdbSizedUrl(item.posterUrl, "w500")}
                        srcSet={tmdbPosterSrcSet(item.posterUrl)}
                        sizes="(max-width: 419px) 112px, 144px"
                        alt={item.title}
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                        {item.kind === "episode" ? (
                          <Tv size={36} className="opacity-40" />
                        ) : (
                          <Film size={36} className="opacity-40" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 min-w-0 flex-col gap-2.5 pb-0.5">
                    {(item.episodeCode || item.subtitle) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-white/80">
                        {item.episodeCode && (
                          <span className="rounded-md bg-primary/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-white border border-primary/25">
                            {item.episodeCode}
                          </span>
                        )}
                        {item.subtitle && (
                          <span className="truncate drop-shadow-sm">{item.subtitle}</span>
                        )}
                      </div>
                    )}

                    <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white leading-tight drop-shadow-md break-words pr-8">
                      {item.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
                      {item.year && <span className="tabular-nums">{item.year}</span>}
                      {singleResolution && (
                        <>
                          {item.year && (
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
                      {(item.year || singleResolution) && (
                        <span
                          aria-hidden="true"
                          className="h-3 w-px bg-white/25 shrink-0"
                        />
                      )}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        {item.versions.length === 1 && item.versions[0]?.sizeFormatted ? (
                          <HardDrive size={12} className="opacity-80" />
                        ) : (
                          <Layers size={12} className="opacity-80" />
                        )}
                        {item.versions.length === 1
                          ? item.versions[0]?.sizeFormatted || "1 version"
                          : `${item.versions.length} versions`}
                      </span>

                      {!item.completed && item.percent > 0 && (
                        <span className="inline-flex items-center rounded-md bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-white border border-primary/25 tabular-nums">
                          {Math.round(item.percent)}%
                        </span>
                      )}
                    </div>

                    {!item.completed && item.percent > 0 && (
                      <div className="h-1 w-full max-w-48 overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, item.percent))}%` }}
                        />
                      </div>
                    )}

                    <ActionIconRow
                      playerProtocol={playerProtocol}
                      busyAction={busyAction}
                      onAction={handleAction}
                      className="pt-1"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/65 drop-shadow-sm">
                    Overview
                  </h3>
                  <p className="text-sm leading-relaxed text-white/90 drop-shadow-sm whitespace-pre-line">
                    {item.overview?.trim() || "No description available."}
                  </p>
                </div>
              </div>

              <VersionShade
                action={pendingAction}
                versions={item.versions}
                onClose={() => setShadeState(null)}
                onSelect={handleSelectVersion}
              />
            </PluckableBottomSheet>
          </div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body
  );
}
