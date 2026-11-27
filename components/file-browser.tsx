"use client";

import { useDeferredValue, useEffect, useState, useCallback, useRef } from "react";
import { Film, Tv, Search, LayoutGrid, List, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoviesGrid } from "@/components/movies-grid";
import { TvShowsGrid } from "@/components/tv-shows-grid";
import { TvShowDetail } from "@/components/tv-show-detail";
import { ContinueWatchingRow } from "@/components/continue-watching-row";
import { toast } from "sonner";
import { getCachedData, setCachedData, clearLibraryCache } from "@/lib/library-cache";
import { useFileStore } from "@/lib/store";
import { safeParseJson } from "@/lib/utils";
import type { MovieGroup, TvShowItem } from "@/lib/types";

const SEARCH_DEBOUNCE_MS = 700;

function useDebouncedSearch(query: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(query);

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebounced(query), query === "" ? 0 : delayMs);
    return () => clearTimeout(timeoutId);
  }, [query, delayMs]);

  return query === "" ? "" : debounced;
}

interface FileBrowserProps {
  userId: number;
  playerProtocol: string;
  initialTab?: "movies" | "tv";
  initialShowId?: number | null;
  initialQuery?: string;
}

export function FileBrowser({
  userId,
  playerProtocol,
  initialTab,
  initialShowId = null,
  initialQuery = "",
}: FileBrowserProps) {
  const { viewMode, setViewMode, hydrateViewMode } = useFileStore();
  const [activeTab, setActiveTab] = useState<"movies" | "tv">(() => {
    if (initialTab) return initialTab;
    if (typeof window !== "undefined") {
      const saved = sessionStorage.getItem("webdoma_activeTab");
      return saved === "tv" ? "tv" : "movies";
    }
    return "movies";
  });
  const [selectedShowId, setSelectedShowId] = useState<number | null>(initialShowId);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const debouncedSearchQuery = useDebouncedSearch(searchQuery, SEARCH_DEBOUNCE_MS);
  const appliedSearchQuery = searchQuery.trim() === "" ? "" : debouncedSearchQuery;
  const deferredSearchQuery = useDeferredValue(appliedSearchQuery);

  useEffect(() => {
    hydrateViewMode();
  }, [hydrateViewMode]);

  const handleSelectShow = useCallback((mediaId: number) => {
    setSelectedShowId(mediaId);
  }, []);

  useEffect(() => {
    sessionStorage.setItem("webdoma_activeTab", activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (!isLoading && selectedShowId == null && scrollRef.current) {
      const savedScroll = sessionStorage.getItem(`webdoma_scroll_${activeTab}`);
      if (savedScroll) {
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = parseInt(savedScroll, 10);
          }
        });
      }
    }
  }, [isLoading, activeTab, selectedShowId]);

  const handleScroll = useCallback(() => {
    if (scrollRef.current && selectedShowId == null && !isLoading) {
      if (scrollRef.current.scrollHeight > scrollRef.current.clientHeight) {
        sessionStorage.setItem(
          `webdoma_scroll_${activeTab}`,
          scrollRef.current.scrollTop.toString()
        );
      }
    }
  }, [activeTab, selectedShowId, isLoading]);

  const [movies, setMovies] = useState<MovieGroup[]>([]);
  const [tvShows, setTvShows] = useState<TvShowItem[]>([]);

  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const applyTabItems = useCallback(
    (tab: "movies" | "tv", items: MovieGroup[] | TvShowItem[]) => {
      if (activeTabRef.current !== tab) return;
      if (tab === "movies") setMovies(items as MovieGroup[]);
      else setTvShows(items as TvShowItem[]);
    },
    []
  );

  const loadLibrary = useCallback(
    async (forceRefresh = false) => {
      const currentTab = activeTab;
      const cacheKey = `${userId}:v2:${currentTab}`;

      const cached = await getCachedData<MovieGroup[] | TvShowItem[]>(cacheKey);
      if (cached.data !== null && !forceRefresh) {
        applyTabItems(currentTab, cached.data);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }

      try {
        const endpoint = `/api/library/${currentTab}`;
        const headers: Record<string, string> = {};
        if (cached.etag && !forceRefresh) {
          headers["If-None-Match"] = cached.etag;
        }

        const res = await fetch(endpoint, {
          headers,
          ...(forceRefresh ? { cache: "no-store" as const } : {}),
        });

        if (res.status === 401 || res.status === 403) {
          await clearLibraryCache();
          window.location.href = "/login";
          return;
        }

        if (res.status === 304) {
          setIsLoading(false);
          return;
        }

        if (res.ok) {
          const { data: json } = await safeParseJson(res);
          if (json) {
            const items = currentTab === "tv" ? json.shows || [] : json.items || [];
            const newEtag = res.headers.get("etag");

            applyTabItems(currentTab, items);
            await setCachedData(cacheKey, newEtag, items);
          }
        }
      } catch (e) {
        console.error("Library load error:", e);
        toast.error("Failed to load library content");
      } finally {
        setIsLoading(false);
      }
    },
    [userId, activeTab, applyTabItems]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadLibrary();
    });
    return () => {
      cancelled = true;
    };
  }, [loadLibrary]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadLibrary();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [loadLibrary]);

  useEffect(() => {
    const handleFilesUpdated = () => {
      loadLibrary(true);
    };
    window.addEventListener("torrent-files-updated", handleFilesUpdated);
    return () => window.removeEventListener("torrent-files-updated", handleFilesUpdated);
  }, [loadLibrary]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName.toLowerCase();
      const insideInteractive =
        activeTag === "input" ||
        activeTag === "textarea" ||
        activeTag === "select" ||
        Boolean(activeEl?.isContentEditable) ||
        Boolean(activeEl?.closest("header, [role='dialog'], [role='menu']"));

      if (e.key === "Escape") {
        setSearchQuery("");
        activeEl?.blur();
        return;
      }

      if (insideInteractive) {
        return;
      }

      if (selectedShowId != null) {
        if (e.key === "Tab" || (e.ctrlKey && (e.key === "1" || e.key === "2"))) {
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        setActiveTab((prev) => (prev === "movies" ? "tv" : "movies"));
        setSelectedShowId(null);
        return;
      }

      if (e.ctrlKey && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        if (e.key === "1") setActiveTab("movies");
        if (e.key === "2") setActiveTab("tv");
        setSelectedShowId(null);
        return;
      }

      if (e.key === "Home") {
        e.preventDefault();
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        if (scrollRef.current) {
          scrollRef.current.scrollTo({
            top: scrollRef.current.scrollHeight,
            behavior: "smooth",
          });
        }
        return;
      }

      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        const cards = Array.from(document.querySelectorAll(".navigable-card")) as HTMLElement[];
        if (cards.length > 0) {
          e.preventDefault();
          const active = document.activeElement as HTMLElement;
          const activeIndex = cards.indexOf(active);

          if (activeIndex === -1) {
            cards[0].focus();
            cards[0].scrollIntoView({ behavior: "smooth", block: "center" });
            return;
          }

          let nextIndex = activeIndex;
          if (e.key === "ArrowLeft") {
            nextIndex = activeIndex > 0 ? activeIndex - 1 : activeIndex;
          } else if (e.key === "ArrowRight") {
            nextIndex = activeIndex < cards.length - 1 ? activeIndex + 1 : activeIndex;
          } else {
            const firstTop = cards[0].offsetTop;
            let cols = 0;
            for (let i = 0; i < cards.length; i++) {
              if (cards[i].offsetTop === firstTop) cols++;
              else break;
            }
            if (e.key === "ArrowUp") {
              nextIndex = activeIndex - cols >= 0 ? activeIndex - cols : activeIndex;
            } else {
              nextIndex = activeIndex + cols < cards.length ? activeIndex + cols : activeIndex;
            }
          }

          if (nextIndex !== activeIndex) {
            cards[nextIndex].focus();
            cards[nextIndex].scrollIntoView({ behavior: "smooth", block: "center" });
          }
          return;
        }
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const searchInput = document.getElementById("global-search-input") as HTMLInputElement;
        searchInput?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedShowId]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {selectedShowId == null && (
        <div className="shrink-0 px-4 md:px-6 pt-3 md:pt-4 bg-background/40 backdrop-blur-md z-10 relative">
          <ContinueWatchingRow playerProtocol={playerProtocol} />
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-4 md:px-6 py-3 bg-background/40 backdrop-blur-md shrink-0 z-10 relative">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-1.5 bg-muted p-1 rounded-xl shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)] min-w-0 shrink">
            <Button
              variant={activeTab === "movies" ? "default" : "ghost"}
              size="sm"
              onClick={() => {
                setActiveTab("movies");
                setSelectedShowId(null);
              }}
              className="gap-1.5 sm:gap-2 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer px-2.5 sm:px-3 min-w-0 shrink-0"
            >
              <Film size={14} className="shrink-0" />
              <span className="truncate">Movies</span>
            </Button>

            <Button
              variant={activeTab === "tv" ? "default" : "ghost"}
              size="sm"
              onClick={() => {
                setActiveTab("tv");
                setSelectedShowId(null);
              }}
              className="gap-1.5 sm:gap-2 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer px-2.5 sm:px-3 min-w-0 shrink-0"
            >
              <Tv size={14} className="shrink-0" />
              <span className="truncate">TV Shows</span>
            </Button>
          </div>

          <div className="sm:hidden flex items-center bg-muted rounded-xl p-1 shrink-0">
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7 rounded-lg cursor-pointer"
              onClick={() => setViewMode("grid")}
              title="Grid View"
              aria-label="Grid View"
            >
              <LayoutGrid size={14} />
            </Button>
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7 rounded-lg cursor-pointer"
              onClick={() => setViewMode("list")}
              title="List View"
              aria-label="List View"
            >
              <List size={14} />
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {selectedShowId == null && (
            <div className="relative flex-1 sm:w-64">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="global-search-input"
                placeholder={`Search ${activeTab === "movies" ? "movies" : "TV shows"}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-8 h-9 bg-muted border-0 focus-visible:ring-1 focus-visible:ring-primary/50 text-xs rounded-xl shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          <div className="hidden sm:flex items-center bg-muted rounded-xl p-1 shrink-0">
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7 rounded-lg cursor-pointer"
              onClick={() => setViewMode("grid")}
              title="Grid View"
              aria-label="Grid View"
            >
              <LayoutGrid size={14} />
            </Button>
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="icon"
              className="h-7 w-7 rounded-lg cursor-pointer"
              onClick={() => setViewMode("list")}
              title="List View"
              aria-label="List View"
            >
              <List size={14} />
            </Button>
          </div>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto px-4 md:px-6 pb-6 pt-2"
        ref={scrollRef}
        onScroll={handleScroll}
      >
        {selectedShowId != null && activeTab === "tv" ? (
          <TvShowDetail
            showId={selectedShowId}
            playerProtocol={playerProtocol}
            onBack={() => setSelectedShowId(null)}
          />
        ) : activeTab === "movies" ? (
          <MoviesGrid
            movies={movies}
            isLoading={isLoading}
            searchQuery={deferredSearchQuery}
            playerProtocol={playerProtocol}
          />
        ) : (
          <TvShowsGrid
            shows={tvShows}
            isLoading={isLoading}
            searchQuery={deferredSearchQuery}
            onSelectShow={handleSelectShow}
          />
        )}
      </div>
    </div>
  );
}
