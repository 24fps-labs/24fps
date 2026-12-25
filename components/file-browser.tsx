"use client";

import { useDeferredValue, useEffect, useState, useCallback, useRef } from "react";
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
  const {
    activeTab,
    selectedShowId,
    searchQuery,
    setActiveTab,
    hydrateActiveTab,
    setSelectedShowId,
    setIsNavScrolled,
    hydrateViewMode,
    setSearchQuery,
  } = useFileStore();
  const scrollRef = useRef<HTMLDivElement>(null);

  const [isInitialized, setIsInitialized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const debouncedSearchQuery = useDebouncedSearch(searchQuery, SEARCH_DEBOUNCE_MS);
  const appliedSearchQuery = searchQuery.trim() === "" ? "" : debouncedSearchQuery;
  const deferredSearchQuery = useDeferredValue(appliedSearchQuery);

  useEffect(() => {
    let cancelled = false;
    hydrateViewMode();
    if (initialTab) {
      setActiveTab(initialTab);
    } else {
      hydrateActiveTab();
    }
    setSelectedShowId(initialShowId);
    setSearchQuery(initialQuery);
    Promise.resolve().then(() => {
      if (!cancelled) setIsInitialized(true);
    });
    return () => {
      cancelled = true;
    };
  }, [
    initialTab,
    initialShowId,
    initialQuery,
    hydrateViewMode,
    hydrateActiveTab,
    setActiveTab,
    setSelectedShowId,
    setSearchQuery,
  ]);

  const handleSelectShow = useCallback(
    (mediaId: number) => {
      setSelectedShowId(mediaId);
    },
    [setSelectedShowId]
  );

  useEffect(() => {
    if (!isLoading && selectedShowId == null && scrollRef.current) {
      const savedScroll = sessionStorage.getItem(`webdoma_scroll_${activeTab}`);
      if (savedScroll) {
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            const top = parseInt(savedScroll, 10);
            scrollRef.current.scrollTop = top;
            setIsNavScrolled(top > 32);
          }
        });
      } else {
        setIsNavScrolled(scrollRef.current.scrollTop > 32);
      }
    }
  }, [isLoading, activeTab, selectedShowId, setIsNavScrolled]);

  useEffect(() => {
    return () => {
      setIsNavScrolled(false);
    };
  }, [setIsNavScrolled]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const top = el.scrollTop;
    const prev = useFileStore.getState().isNavScrolled;
    if (!prev && top > 32) setIsNavScrolled(true);
    else if (prev && top < 12) setIsNavScrolled(false);

    if (selectedShowId == null && !isLoading) {
      if (el.scrollHeight > el.clientHeight) {
        sessionStorage.setItem(`webdoma_scroll_${activeTab}`, top.toString());
      }
    }
  }, [activeTab, selectedShowId, isLoading, setIsNavScrolled]);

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
    if (!isInitialized) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadLibrary();
    });
    return () => {
      cancelled = true;
    };
  }, [isInitialized, loadLibrary]);

  useEffect(() => {
    if (!isInitialized) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadLibrary();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [isInitialized, loadLibrary]);

  useEffect(() => {
    if (!isInitialized) return;
    const handleFilesUpdated = () => {
      loadLibrary(true);
    };
    window.addEventListener("torrent-files-updated", handleFilesUpdated);
    return () => window.removeEventListener("torrent-files-updated", handleFilesUpdated);
  }, [isInitialized, loadLibrary]);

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
        setActiveTab(activeTabRef.current === "movies" ? "tv" : "movies");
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
  }, [selectedShowId, setActiveTab, setSelectedShowId, setSearchQuery]);

  return (
    <div
      className="flex-1 overflow-y-auto scroll-pt-20 px-4 md:px-6 pb-6 pt-[84px]"
      ref={scrollRef}
      onScroll={handleScroll}
    >
      {selectedShowId == null && (
        <div className="mb-4 empty:hidden">
          <ContinueWatchingRow playerProtocol={playerProtocol} />
        </div>
      )}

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
  );
}
