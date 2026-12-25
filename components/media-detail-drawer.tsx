"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Copy,
  Download,
  FileVideo,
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
import { cn } from "@/lib/utils";

export type MediaActionType = "stream" | "copy" | "download" | "syncplay" | "report";

export interface MediaDrawerVersion {
  file_id: number;
  filename: string;
  label: string;
  resolution: string | null;
  release_tags: string | null;
  size: number;
  sizeFormatted: string;
  mime_type: string | null;
  percent: number;
  completed: boolean;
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

export const ACTION_META: Record<
  MediaActionType,
  { title: string; iconClass: string; hoverClass: string; Icon: typeof Play }
> = {
  stream: {
    title: "Select version to stream",
    iconClass: "text-white",
    hoverClass: "hover:border-white/30 hover:bg-white/10 focus-visible:border-white/60",
    Icon: Play,
  },
  syncplay: {
    title: "Select version for Syncplay",
    iconClass: "text-amber-300",
    hoverClass: "hover:border-amber-400/50 hover:bg-amber-500/10 focus-visible:border-amber-400",
    Icon: Users,
  },
  copy: {
    title: "Select version to copy link",
    iconClass: "text-white",
    hoverClass: "hover:border-white/30 hover:bg-white/10 focus-visible:border-white/60",
    Icon: Copy,
  },
  download: {
    title: "Select version to download",
    iconClass: "text-emerald-300",
    hoverClass:
      "hover:border-emerald-400/50 hover:bg-emerald-500/10 focus-visible:border-emerald-400",
    Icon: Download,
  },
  report: {
    title: "Select version to report",
    iconClass: "text-amber-300",
    hoverClass: "hover:border-amber-400/50 hover:bg-amber-500/10 focus-visible:border-amber-400",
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

export function getUniqueResolutions(versions: { resolution: string | null }[]): string[] {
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

function getFileContainer(version: MediaDrawerVersion): string | null {
  const fromName = version.filename.match(/\.([a-zA-Z0-9]{2,5})$/)?.[1];
  if (fromName) return fromName.toUpperCase();
  const mime = version.mime_type?.split("/")?.[1]?.trim();
  if (!mime) return null;
  if (mime === "x-matroska") return "MKV";
  if (mime === "x-msvideo") return "AVI";
  if (mime === "quicktime") return "MOV";
  return mime.toUpperCase().slice(0, 6);
}

function getCustomLabel(version: MediaDrawerVersion): string | null {
  const label = version.label?.trim();
  if (!label || label === version.filename.trim()) return null;
  const autoLabel = [version.resolution?.trim(), version.release_tags?.trim()]
    .filter(Boolean)
    .join(" • ");
  if (autoLabel && label === autoLabel) return null;
  return label;
}

const TOOLTIP_CLASS =
  "z-[70] border-0 bg-[var(--menu-surface)] px-2.5 py-1 text-xs font-medium text-foreground backdrop-blur-xl [box-shadow:var(--menu-shadow)]";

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
}

export function ActionIconRow({
  playerProtocol,
  disabled = false,
  busyAction = null,
  onAction,
  className,
}: ActionIconRowProps) {
  const canSyncplay = LOCAL_DAEMON_PLAYERS.includes(playerProtocol);
  const isRowDisabled = disabled || Boolean(busyAction);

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
      <div className={cn("flex flex-wrap items-center gap-2", className)}>
        {buttons.map(({ action, label, Icon, variant, className: btnClass, iconClassName }) => {
          const isBusy = busyAction === action;
          const displayLabel = isBusy ? BUSY_LABELS[action] : label;
          return (
            <Tooltip key={action}>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant={variant}
                  disabled={isRowDisabled}
                  aria-busy={isBusy}
                  aria-label={displayLabel}
                  data-action={action}
                  onClick={() => onAction(action)}
                  className={cn(
                    "h-10 w-10 rounded-xl cursor-pointer shrink-0 disabled:opacity-45",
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

interface VersionPickerModalProps {
  action: MediaActionType | null;
  title: string;
  subtitle?: string | null;
  versions: MediaDrawerVersion[];
  onClose: () => void;
  onCloseCard: () => void;
  onSelect: (version: MediaDrawerVersion) => void;
}

export function VersionPickerModal({
  action,
  title,
  subtitle,
  versions,
  onClose,
  onCloseCard,
  onSelect,
}: VersionPickerModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const activeMeta = action ? ACTION_META[action] : null;
  const ActiveIcon = activeMeta?.Icon ?? Play;

  useEffect(() => {
    if (!action) return;
    lastFocusedRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = requestAnimationFrame(() => {
      const firstOption = modalRef.current?.querySelector<HTMLButtonElement>(
        "[data-version-option]"
      );
      firstOption?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        if (isTypingTarget(e.target) || !modalRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        moveFocusSpatially(modalRef.current, e.key as ArrowDirection);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", handleKeyDown, true);
      const prev = lastFocusedRef.current;
      lastFocusedRef.current = null;
      if (prev && prev.isConnected) {
        requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    };
  }, [action]);

  return (
    <AnimatePresence>
      {action && activeMeta && (
        <motion.div
          key="version-picker-overlay"
          ref={modalRef}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 z-20 flex flex-col bg-black/72 backdrop-blur-2xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-5 sm:px-8 pt-6 pb-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back to details"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
              >
                <ArrowLeft size={16} />
              </button>

              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <ActiveIcon
                    size={14}
                    className={cn(
                      "shrink-0",
                      activeMeta.iconClass,
                      action === "stream" && "fill-current"
                    )}
                  />
                  <h3 className="truncate text-sm sm:text-base font-semibold tracking-tight text-white">
                    {activeMeta.title}
                  </h3>
                </div>
                <p className="truncate text-xs text-white/65">
                  {subtitle ? `${subtitle} · ` : ""}
                  {title} · {versions.length}{" "}
                  {versions.length === 1 ? "file" : "versions"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCloseCard}
              aria-label="Close details"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-5 sm:px-8 py-4">
            {versions.map((v) => {
              const customLabel = getCustomLabel(v);
              const container = getFileContainer(v);
              const releaseTags = v.release_tags?.trim() || null;

              return (
                <button
                  key={v.file_id}
                  data-version-option="true"
                  type="button"
                  onClick={() => onSelect(v)}
                  className={cn(
                    "group flex w-full flex-col gap-1.5 rounded-xl border border-white/12 bg-black/45 p-3 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85",
                    activeMeta.hoverClass
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {v.resolution && (
                        <span className="shrink-0 rounded-md bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-white border border-white/15">
                          {v.resolution}
                        </span>
                      )}
                      {container && (
                        <span className="shrink-0 rounded-md bg-white/8 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white/85 border border-white/12">
                          {container}
                        </span>
                      )}
                      {!v.completed && v.percent > 0 && (
                        <span className="shrink-0 rounded-md bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                          {Math.round(v.percent)}%
                        </span>
                      )}
                    </div>

                    <span className="shrink-0 whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-white">
                      {v.sizeFormatted}
                    </span>
                  </div>

                  {customLabel && (
                    <span className="text-sm font-semibold leading-snug text-white">
                      {customLabel}
                    </span>
                  )}

                  {releaseTags && (
                    <span className="inline-block w-fit max-w-full rounded-md bg-white/8 px-2 py-0.5 text-[11px] font-medium leading-relaxed text-white/75 border border-white/10 break-words">
                      {releaseTags}
                    </span>
                  )}

                  <div className="flex items-start gap-2 rounded-lg bg-black/45 px-2.5 py-1.5 border border-white/10">
                    <FileVideo
                      size={13}
                      className="mt-0.5 shrink-0 text-white/60"
                    />
                    <span className="min-w-0 flex-1 font-mono text-[11px] leading-relaxed text-white/85 break-all">
                      {v.filename}
                    </span>
                  </div>
                </button>
              );
            })}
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

  const [actionState, setActionState] = useState<{
    itemKey: string;
    action: MediaActionType;
  } | null>(null);

  const pendingAction =
    itemKey && actionState?.itemKey === itemKey ? actionState.action : null;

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
        if (pendingAction || isTypingTarget(e.target) || !panelRef.current) return;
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

  const resolutions = useMemo(
    () => (item ? getUniqueResolutions(item.versions) : []),
    [item]
  );

  if (!isClient) return null;

  const openActionPicker = (action: MediaActionType) => {
    if (!itemKey || !item || item.versions.length === 0) return;
    if (item.versions.length === 1) {
      if (action === "report") {
        onClose();
      }
      onExecuteAction(action, item.versions[0]);
      return;
    }
    setActionState({ itemKey, action });
  };

  const handleSelectVersion = (version: MediaDrawerVersion) => {
    if (!pendingAction) return;
    const action = pendingAction;
    setActionState(null);
    if (action === "report") {
      onClose();
    }
    onExecuteAction(action, version);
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
                if (pendingAction) setActionState(null);
                else onClose();
              }}
              onPluckClose={onClose}
            >
              <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                {effectiveBackdrop ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={effectiveBackdrop}
                    alt=""
                    className="h-full w-full object-cover object-center"
                  />
                ) : item.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.posterUrl}
                    alt=""
                    className="h-full w-full object-cover scale-125 blur-2xl"
                  />
                ) : null}

                <div className="absolute inset-0 bg-black/70" />
              </div>

              <div aria-hidden="true" className="h-3.5 shrink-0" />

              <button
                type="button"
                onClick={onClose}
                aria-label="Close details"
                className="absolute top-4 right-4 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/90 backdrop-blur-md border border-white/10 transition-colors hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/85 cursor-pointer"
              >
                <X size={18} />
              </button>

              <div className="relative z-10 flex flex-1 flex-col overflow-y-auto px-5 sm:px-8 pt-6 sm:pt-8 pb-7 sm:pb-8 gap-5 sm:gap-6">
                <div className="flex flex-col min-[420px]:flex-row gap-4 sm:gap-6 items-start min-[420px]:items-end">
                  <div className="w-28 sm:w-36 aspect-2/3 shrink-0 overflow-hidden rounded-xl bg-card/80 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/15">
                    {item.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.posterUrl}
                        alt={item.title}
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
                          <span className="rounded-md bg-primary/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-white border border-primary/25 backdrop-blur-sm">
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
                      {resolutions.length > 0 && (
                        <>
                          {item.year && (
                            <span
                              aria-hidden="true"
                              className="h-3 w-px bg-white/25 shrink-0"
                            />
                          )}
                          <span className="rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold text-white/95 border border-white/15 backdrop-blur-sm">
                            {resolutions[0]}
                          </span>
                        </>
                      )}
                      {(item.year || resolutions.length > 0) && (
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
                      onAction={openActionPicker}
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

              <VersionPickerModal
                action={pendingAction}
                title={item.title}
                subtitle={item.episodeCode}
                versions={item.versions}
                onClose={() => setActionState(null)}
                onCloseCard={onClose}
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
