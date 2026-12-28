"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Play, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { launchPlayback } from "@/lib/client-play";
import type { ContinueWatchingItem } from "@/lib/types";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

interface ContinueWatchingRowProps {
  playerProtocol: string;
}

const FOCUS_RELOAD_MIN_INTERVAL_MS = 10_000;

export const ContinueWatchingRow = memo(function ContinueWatchingRow({
  playerProtocol,
}: ContinueWatchingRowProps) {
  const [items, setItems] = useState<ContinueWatchingItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busyActions, setBusyActions] = useState<
    Record<number, "play" | "complete" | "hide">
  >({});
  const lastLoadAtRef = useRef(0);
  const busyFileIdsRef = useRef<Set<number>>(new Set());

  const startBusy = (fileId: number, action: "play" | "complete" | "hide") => {
    busyFileIdsRef.current.add(fileId);
    setBusyActions((prev) => ({ ...prev, [fileId]: action }));
  };

  const stopBusy = (fileId: number) => {
    busyFileIdsRef.current.delete(fileId);
    setBusyActions((prev) => {
      if (!(fileId in prev)) return prev;
      const next = { ...prev };
      delete next[fileId];
      return next;
    });
  };

  const load = useCallback(async () => {
    lastLoadAtRef.current = Date.now();
    try {
      const res = await fetch("/api/library/continue-watching");
      const { ok, data } = await safeParseJson<{ items?: ContinueWatchingItem[] }>(res);
      if (!ok || !data) {
        setLoaded(true);
        return;
      }
      setItems(data.items || []);
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      void load();
    });

    let timeoutId: NodeJS.Timeout | undefined;
    const onFocus = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (Date.now() - lastLoadAtRef.current < FOCUS_RELOAD_MIN_INTERVAL_MS) return;
        load();
      }, 500);
    };

    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const handlePlay = async (item: ContinueWatchingItem) => {
    if (busyFileIdsRef.current.has(item.file_id)) return;
    startBusy(item.file_id, "play");
    try {
      await launchPlayback({ fileId: item.file_id, playerProtocol });
    } finally {
      stopBusy(item.file_id);
    }
  };

  const handleMarkCompleted = async (item: ContinueWatchingItem) => {
    if (busyFileIdsRef.current.has(item.file_id)) return;
    startBusy(item.file_id, "complete");
    try {
      const res = await fetch("/api/library/continue-watching/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_id: item.file_id }),
      });
      const { ok, error } = await safeParseJson(res, "Failed to mark as watched");
      if (ok) {
        toast.success("Marked as watched");
        window.dispatchEvent(new CustomEvent("torrent-files-updated"));
        void load();
      } else {
        toast.error("Failed to mark as watched", { description: cleanErrorMessage(error) });
      }
    } catch {
      toast.error("Network error while marking as watched");
    } finally {
      stopBusy(item.file_id);
    }
  };

  const handleHide = async (item: ContinueWatchingItem) => {
    if (busyFileIdsRef.current.has(item.file_id)) return;
    startBusy(item.file_id, "hide");
    try {
      const res = await fetch("/api/library/continue-watching/hide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_id: item.file_id }),
      });
      const { ok, error } = await safeParseJson(res, "Failed to remove");
      if (ok) {
        toast.success("Removed from continue watching");
        void load();
      } else {
        toast.error("Failed to remove", { description: cleanErrorMessage(error) });
      }
    } catch {
      toast.error("Network error while removing item");
    } finally {
      stopBusy(item.file_id);
    }
  };

  if (!loaded || items.length === 0) return null;

  const pad2 = (n: number) => String(n).padStart(2, "0");

  const subtitle = (item: ContinueWatchingItem) => {
    const sxxeyy =
      item.season_number != null && item.episode_number != null
        ? `S${pad2(item.season_number)}E${pad2(item.episode_number)}`
        : "";
    if (item.media_type === "movie") return item.year;
    if (item.media_type === "tv") {
      if (item.up_next) return `Up next · ${item.episode_title || sxxeyy}`;
      if (item.episode_title) return item.episode_title;
      return sxxeyy || item.show_title || "";
    }
    return "";
  };

  return (
    <section aria-label="Continue Watching">
      <div className="inline-flex items-center bg-muted p-1 rounded-xl shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)] select-none">
        <span className="flex items-center gap-2 text-foreground px-3 py-1.5 rounded-lg text-sm font-semibold">
          <Play size={15} />
          <span>Continue Watching</span>
        </span>
      </div>
      <div id="continue-watching-content" className="pt-4">
        <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin">
                {items.map((item) => {
                    const busyAction = busyActions[item.file_id] ?? null;
                    const isBusy = busyAction !== null;
                    return (
                    <div
                      key={item.file_id}
                      role="button"
                      tabIndex={0}
                      aria-busy={isBusy}
                      onClick={() => void handlePlay(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          if (e.target !== e.currentTarget) {
                            e.stopPropagation();
                            return;
                          }
                          e.preventDefault();
                          void handlePlay(item);
                        }
                      }}
                      className="contain-card shrink-0 snap-start w-52 sm:w-64 aspect-video rounded-xl border-0 bg-card overflow-hidden group relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.backdrop_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.backdrop_url}
                          alt={item.title}
                          className="h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
                          <Play size={32} className="opacity-40" />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        aria-busy={busyAction === "complete"}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMarkCompleted(item);
                        }}
                        title="Mark as watched"
                        aria-label={`Mark ${item.title} as watched`}
                        className={`absolute top-2 right-2 z-10 h-7 w-7 rounded-full bg-black/70 border border-white/10 text-white flex items-center justify-center transition-opacity hover:bg-primary/80 cursor-pointer disabled:cursor-wait ${
                          busyAction === "complete"
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                        }`}
                      >
                        {busyAction === "complete" ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Check size={14} />
                        )}
                      </button>

                      {item.media_type === "tv" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-busy={busyAction === "hide"}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleHide(item);
                          }}
                          title="Remove from continue watching"
                          aria-label={`Remove ${item.title} from continue watching`}
                          className={`absolute bottom-2 right-2 z-10 h-6 w-6 rounded-full bg-black/70 border border-white/10 text-white flex items-center justify-center transition-opacity hover:bg-red-500/80 cursor-pointer disabled:cursor-wait ${
                            busyAction === "hide"
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                          }`}
                        >
                          {busyAction === "hide" ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <X size={12} />
                          )}
                        </button>
                      )}

                      <div
                        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/75 to-transparent pl-3 pt-10 pb-3 ${
                          item.media_type === "tv" ? "pr-9" : "pr-3"
                        }`}
                      >
                        <div className="flex items-baseline gap-1.5 overflow-hidden">
                          <h3 className="text-sm font-display font-bold text-white truncate">
                            {item.title}
                          </h3>
                          {item.media_type === "tv" &&
                            item.season_number != null &&
                            item.episode_number != null && (
                              <span className="shrink-0 text-[11px] font-medium text-white/50 tracking-wide">
                                S{pad2(item.season_number)}E{pad2(item.episode_number)}
                              </span>
                            )}
                        </div>
                        <p className="text-[11px] text-zinc-300 line-clamp-1">
                          {subtitle(item)}
                        </p>
                      </div>

                      {busyAction === "play" ? (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60">
                          <div className="h-12 w-12 rounded-full bg-white/20 flex items-center justify-center">
                            <Loader2 size={20} className="animate-spin text-white" />
                          </div>
                        </div>
                      ) : (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity">
                          <div className="h-12 w-12 rounded-full bg-black/50 [@media(hover:hover)]:bg-white/20 [@media(hover:hover)]:backdrop-blur-md flex items-center justify-center">
                            <Play size={20} className="fill-current text-white" />
                          </div>
                        </div>
                      )}

                      {!item.up_next && item.percent > 0 && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.75 bg-black/50">
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${item.percent}%` }}
                          />
                        </div>
                      )}
                    </div>
                    );
                })}
        </div>
      </div>
    </section>
  );
});
