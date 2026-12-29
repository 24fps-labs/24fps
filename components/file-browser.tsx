"use client";

import { memo, useDeferredValue, useEffect, useState, useCallback, useRef, type RefObject } from "react";
import { MoviesGrid } from "@/components/movies-grid";
import { TvShowsGrid } from "@/components/tv-shows-grid";
import { ContinueWatchingRow } from "@/components/continue-watching-row";
import {
  HeroBanner,
  moviesToBannerItems,
  pickRandomBannerItems,
  tvShowsToBannerItems,
  type BannerItem,
} from "@/components/hero-banner";
import { toast } from "sonner";
import { getCachedData, setCachedData } from "@/lib/library-cache";
import { extractBannerThemeColors } from "@/lib/banner-color";
import { clearPersistedUserData, useFileStore } from "@/lib/store";
import { applyThemeColors, getStoredCustomThemeColors } from "@/lib/themes";
import { safeParseJson } from "@/lib/utils";
import type { MovieGroup, TvShowItem } from "@/lib/types";

const SEARCH_DEBOUNCE_MS = 700;
const VISIBILITY_RELOAD_MIN_INTERVAL_MS = 10_000;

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

interface ActiveLibraryGridProps {
  activeTab: "movies" | "tv";
  movies: MovieGroup[];
  tvShows: TvShowItem[];
  isMoviesLoading: boolean;
  isTvLoading: boolean;
  moviesFailed: boolean;
  tvFailed: boolean;
  playerProtocol: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  selectedMovieId: number | null;
  selectedShowId: number | null;
  onSelectMovie: (mediaId: number | null) => void;
  onSelectShow: (mediaId: number | null) => void;
  onFilteredChange: (isFiltered: boolean) => void;
}

const ActiveLibraryGrid = memo(function ActiveLibraryGrid({
  activeTab,
  movies,
  tvShows,
  isMoviesLoading,
  isTvLoading,
  moviesFailed,
  tvFailed,
  playerProtocol,
  scrollRef,
  selectedMovieId,
  selectedShowId,
  onSelectMovie,
  onSelectShow,
  onFilteredChange,
}: ActiveLibraryGridProps) {
  const searchQuery = useFileStore((s) => s.searchQuery);
  const debouncedSearchQuery = useDebouncedSearch(searchQuery, SEARCH_DEBOUNCE_MS);
  const appliedSearchQuery = searchQuery.trim() === "" ? "" : debouncedSearchQuery;
  const deferredSearchQuery = useDeferredValue(appliedSearchQuery);
  const isSearching = searchQuery.trim() !== "";
  const isFiltered = deferredSearchQuery !== "";

  useEffect(() => {
    if (isSearching) scrollRef.current?.scrollTo({ top: 0 });
  }, [isSearching, activeTab, deferredSearchQuery, scrollRef]);

  useEffect(() => {
    onFilteredChange(isFiltered);
  }, [isFiltered, onFilteredChange]);

  if (activeTab === "movies") {
    return (
      <MoviesGrid
        movies={movies}
        isLoading={isMoviesLoading}
        loadFailed={moviesFailed}
        searchQuery={deferredSearchQuery}
        playerProtocol={playerProtocol}
        scrollRef={scrollRef}
        selectedMovieId={selectedMovieId}
        onSelectMovie={onSelectMovie}
      />
    );
  }

  return (
    <TvShowsGrid
      shows={tvShows}
      isLoading={isTvLoading}
      loadFailed={tvFailed}
      searchQuery={deferredSearchQuery}
      playerProtocol={playerProtocol}
      scrollRef={scrollRef}
      selectedShowId={selectedShowId}
      onSelectShow={onSelectShow}
    />
  );
});

export function FileBrowser({
  userId,
  playerProtocol,
  initialTab,
  initialShowId = null,
  initialQuery = "",
}: FileBrowserProps) {
  const activeTab = useFileStore((s) => s.activeTab);
  const selectedShowId = useFileStore((s) => s.selectedShowId);
  const hasSearchQuery = useFileStore((s) => s.searchQuery.trim().length > 0);
  const dynamicBannerColors = useFileStore((s) => s.dynamicBannerColors);
  const setActiveTab = useFileStore((s) => s.setActiveTab);
  const hydrateActiveTab = useFileStore((s) => s.hydrateActiveTab);
  const setSelectedShowId = useFileStore((s) => s.setSelectedShowId);
  const setIsNavScrolled = useFileStore((s) => s.setIsNavScrolled);
  const hydrateDynamicBannerColors = useFileStore((s) => s.hydrateDynamicBannerColors);
  const setSearchQuery = useFileStore((s) => s.setSearchQuery);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentStartRef = useRef<HTMLDivElement>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const lastLoadAtRef = useRef(0);
  const navThresholdRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollingClassTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTopRef = useRef(0);

  const [isInitialized, setIsInitialized] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedTabs, setLoadedTabs] = useState<{ movies: boolean; tv: boolean }>({
    movies: false,
    tv: false,
  });
  const [failedTabs, setFailedTabs] = useState<{ movies: boolean; tv: boolean }>({
    movies: false,
    tv: false,
  });
  const loadedTabsRef = useRef(loadedTabs);
  useEffect(() => {
    loadedTabsRef.current = loadedTabs;
  }, [loadedTabs]);

  useEffect(() => {
    let cancelled = false;
    hydrateDynamicBannerColors();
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
    hydrateDynamicBannerColors,
    hydrateActiveTab,
    setActiveTab,
    setSelectedShowId,
    setSearchQuery,
  ]);

  const handleSelectShow = useCallback(
    (mediaId: number | null) => {
      setSelectedShowId(mediaId);
    },
    [setSelectedShowId]
  );

  const [isFiltered, setIsFiltered] = useState(false);
  const showBanner = !hasSearchQuery;
  const showLibrary = showBanner && !isFiltered;
  const showBannerRef = useRef(showBanner);
  useEffect(() => {
    showBannerRef.current = showBanner;
  }, [showBanner]);

  const measureNavThreshold = useCallback(() => {
    const contentEl = contentStartRef.current;
    if (!contentEl || !showBannerRef.current) {
      navThresholdRef.current = 0;
      return;
    }
    navThresholdRef.current = Math.max(0, contentEl.offsetTop * 0.5);
  }, []);

  const syncNavScrolled = useCallback(
    (top: number, force = false) => {
      if (!showBannerRef.current || navThresholdRef.current === 0) {
        if (!showBannerRef.current) {
          setIsNavScrolled(true);
          return;
        }
        measureNavThreshold();
      }
      const threshold = navThresholdRef.current;
      if (force) {
        setIsNavScrolled(top >= threshold);
        return;
      }
      const prev = useFileStore.getState().isNavScrolled;
      if (!prev && top >= threshold) setIsNavScrolled(true);
      else if (prev && top < Math.max(0, threshold - 24)) setIsNavScrolled(false);
    },
    [setIsNavScrolled, measureNavThreshold]
  );

  useEffect(() => {
    measureNavThreshold();
    if (!isLoading && showLibrary && scrollRef.current) {
      const savedScroll = sessionStorage.getItem(`webdoma_scroll_${activeTab}`);
      if (savedScroll) {
        requestAnimationFrame(() => {
          if (scrollRef.current) {
            const top = parseInt(savedScroll, 10);
            scrollRef.current.scrollTop = top;
            measureNavThreshold();
            syncNavScrolled(top, true);
          }
        });
      } else {
        syncNavScrolled(scrollRef.current.scrollTop, true);
      }
    } else if (scrollRef.current) {
      syncNavScrolled(scrollRef.current.scrollTop, true);
    }
  }, [isLoading, activeTab, showBanner, showLibrary, measureNavThreshold, syncNavScrolled]);

  useEffect(() => {
    const handleResize = () => {
      measureNavThreshold();
      if (scrollRef.current) syncNavScrolled(scrollRef.current.scrollTop, true);
    };
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, [measureNavThreshold, syncNavScrolled]);

  useEffect(() => {
    const tab = activeTab;
    const node = scrollRef.current;
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (scrollSaveTimerRef.current !== null) {
        clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
        if (node && node.scrollHeight > node.clientHeight) {
          sessionStorage.setItem(
            `webdoma_scroll_${tab}`,
            lastScrollTopRef.current.toString()
          );
        }
      }
      if (scrollingClassTimerRef.current !== null) {
        clearTimeout(scrollingClassTimerRef.current);
        scrollingClassTimerRef.current = null;
      }
      document.documentElement.classList.remove("is-scrolling");
    };
  }, [activeTab]);

  useEffect(() => {
    return () => {
      setIsNavScrolled(false);
    };
  }, [setIsNavScrolled]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const top = el.scrollTop;
    lastScrollTopRef.current = top;

    if (!document.documentElement.classList.contains("is-scrolling")) {
      document.documentElement.classList.add("is-scrolling");
    }
    if (scrollingClassTimerRef.current !== null) {
      clearTimeout(scrollingClassTimerRef.current);
    }
    scrollingClassTimerRef.current = setTimeout(() => {
      scrollingClassTimerRef.current = null;
      document.documentElement.classList.remove("is-scrolling");
    }, 150);

    if (scrollRafRef.current === null) {
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        syncNavScrolled(lastScrollTopRef.current);
      });
    }

    if (!isLoading && showLibrary) {
      if (scrollSaveTimerRef.current !== null) {
        clearTimeout(scrollSaveTimerRef.current);
      }
      const tab = activeTab;
      scrollSaveTimerRef.current = setTimeout(() => {
        scrollSaveTimerRef.current = null;
        const node = scrollRef.current;
        if (node && node.scrollHeight > node.clientHeight) {
          sessionStorage.setItem(`webdoma_scroll_${tab}`, top.toString());
        }
      }, 250);
    }
  }, [activeTab, isLoading, showLibrary, syncNavScrolled]);

  const [movies, setMovies] = useState<MovieGroup[]>([]);
  const [tvShows, setTvShows] = useState<TvShowItem[]>([]);
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [bannerByTab, setBannerByTab] = useState<{
    movies: BannerItem[];
    tv: BannerItem[];
  }>({ movies: [], tv: [] });
  const [activeBannerItem, setActiveBannerItem] = useState<BannerItem | null>(null);

  const handleActiveBannerChange = useCallback((item: BannerItem | null) => {
    setActiveBannerItem((prev) => (prev?.key === item?.key ? prev : item));
  }, []);

  const handleSelectMovie = useCallback((mediaId: number | null) => {
    setSelectedMovieId(mediaId);
  }, []);

  const handleSelectBannerItem = useCallback(
    (item: BannerItem) => {
      if (item.kind === "movie") {
        setSelectedMovieId(item.mediaId);
      } else {
        setSelectedShowId(item.mediaId);
      }
    },
    [setSelectedShowId]
  );

  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const markTabLoaded = useCallback((tab: "movies" | "tv") => {
    loadedTabsRef.current = { ...loadedTabsRef.current, [tab]: true };
    setLoadedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, []);

  const applyTabItems = useCallback(
    (tab: "movies" | "tv", items: MovieGroup[] | TvShowItem[]) => {
      if (activeTabRef.current !== tab) return;
      if (tab === "movies") {
        const movieItems = items as MovieGroup[];
        setMovies(movieItems);
        setBannerByTab((prev) => {
          const idMap = new Map(
            moviesToBannerItems(movieItems).map((b) => [b.mediaId, b])
          );
          const allStillPresent =
            prev.movies.length > 0 &&
            prev.movies.every((b) => idMap.has(b.mediaId));
          if (allStillPresent) {
            return {
              ...prev,
              movies: prev.movies.map((b) => idMap.get(b.mediaId)!),
            };
          }
          return {
            ...prev,
            movies: pickRandomBannerItems(Array.from(idMap.values()), 5),
          };
        });
      } else {
        const showItems = items as TvShowItem[];
        setTvShows(showItems);
        setBannerByTab((prev) => {
          const idMap = new Map(
            tvShowsToBannerItems(showItems).map((b) => [b.mediaId, b])
          );
          const allStillPresent =
            prev.tv.length > 0 && prev.tv.every((b) => idMap.has(b.mediaId));
          if (allStillPresent) {
            return {
              ...prev,
              tv: prev.tv.map((b) => idMap.get(b.mediaId)!),
            };
          }
          return {
            ...prev,
            tv: pickRandomBannerItems(Array.from(idMap.values()), 5),
          };
        });
      }
      markTabLoaded(tab);
    },
    [markTabLoaded]
  );

  const loadLibrary = useCallback(
    async (forceRefresh = false) => {
      const currentTab = activeTab;
      const cacheKey = `${userId}:v2:${currentTab}`;
      const seq = ++loadSeqRef.current;
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      lastLoadAtRef.current = Date.now();

      const cached = await getCachedData<MovieGroup[] | TvShowItem[]>(cacheKey);
      if (seq !== loadSeqRef.current || controller.signal.aborted) return;

      if (cached.data !== null && !forceRefresh) {
        applyTabItems(currentTab, cached.data);
        setIsLoading(false);
      } else if (!loadedTabsRef.current[currentTab]) {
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
          signal: controller.signal,
          ...(forceRefresh ? { cache: "no-store" as const } : {}),
        });

        if (seq !== loadSeqRef.current || controller.signal.aborted) return;

        if (res.status === 401 || res.status === 403) {
          await clearPersistedUserData();
          window.location.href = "/login";
          return;
        }

        if (!res.ok && res.status !== 304) {
          throw new Error(`Library request failed (${res.status})`);
        }

        setFailedTabs((prev) => (prev[currentTab] ? { ...prev, [currentTab]: false } : prev));

        if (res.status === 304) {
          markTabLoaded(currentTab);
          setIsLoading(false);
          return;
        }

        const { data: json } = await safeParseJson(res);
        if (seq !== loadSeqRef.current || controller.signal.aborted) return;
        if (json) {
          const items = currentTab === "tv" ? json.shows || [] : json.items || [];
          const newEtag = res.headers.get("etag");

          applyTabItems(currentTab, items);
          await setCachedData(cacheKey, newEtag, items);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (seq !== loadSeqRef.current) return;
        console.error("Library load error:", e);
        setFailedTabs((prev) => ({ ...prev, [currentTab]: true }));
        toast.error("Failed to load library content");
      } finally {
        if (seq === loadSeqRef.current) {
          markTabLoaded(currentTab);
          setIsLoading(false);
        }
      }
    },
    [userId, activeTab, applyTabItems, markTabLoaded]
  );

  useEffect(() => {
    if (!isInitialized) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadLibrary();
    });
    return () => {
      cancelled = true;
      loadAbortRef.current?.abort();
    };
  }, [isInitialized, loadLibrary]);

  useEffect(() => {
    if (!isInitialized) return;
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastLoadAtRef.current >= VISIBILITY_RELOAD_MIN_INTERVAL_MS
      ) {
        void loadLibrary();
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

      if (e.defaultPrevented || document.querySelector("[role='dialog']")) {
        return;
      }

      if (e.key === "Escape") {
        setSearchQuery("");
        activeEl?.blur();
        return;
      }

      if (insideInteractive) {
        return;
      }

      if (selectedShowId != null || selectedMovieId != null) {
        if (e.key === "Tab" || (e.ctrlKey && (e.key === "1" || e.key === "2"))) {
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        setActiveTab(activeTabRef.current === "movies" ? "tv" : "movies");
        setSelectedShowId(null);
        setSelectedMovieId(null);
        return;
      }

      if (e.ctrlKey && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        if (e.key === "1") setActiveTab("movies");
        if (e.key === "2") setActiveTab("tv");
        setSelectedShowId(null);
        setSelectedMovieId(null);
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
            const first =
              cards.find((card) => card.getBoundingClientRect().top >= 0) ?? cards[0];
            first.focus();
            first.scrollIntoView({ behavior: "smooth", block: "center" });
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

      if (e.key === " " && activeEl?.closest("button, a")) return;

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const searchInput = document.getElementById("global-search-input") as HTMLInputElement;
        searchInput?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedShowId, selectedMovieId, setActiveTab, setSelectedShowId, setSearchQuery]);

  useEffect(() => {
    if (!dynamicBannerColors || !showBanner || !activeBannerItem) {
      document.documentElement.classList.remove("dynamic-banner-theme");
      applyThemeColors(getStoredCustomThemeColors());
      return;
    }

    const sourceUrl = activeBannerItem.backdropUrl || activeBannerItem.posterUrl;
    if (!sourceUrl) {
      document.documentElement.classList.remove("dynamic-banner-theme");
      applyThemeColors(getStoredCustomThemeColors());
      return;
    }

    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;
    document.documentElement.classList.add("dynamic-banner-theme");

    const run = () => {
      extractBannerThemeColors(sourceUrl).then((palette) => {
        if (cancelled) return;
        if (palette) {
          applyThemeColors(palette);
        } else {
          applyThemeColors(getStoredCustomThemeColors());
        }
      });
    };

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(run, { timeout: 600 });
    } else {
      timerId = window.setTimeout(run, 120);
    }

    return () => {
      cancelled = true;
      if (idleId !== null) window.cancelIdleCallback(idleId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [dynamicBannerColors, showBanner, activeBannerItem]);

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove("dynamic-banner-theme");
      applyThemeColors(getStoredCustomThemeColors());
    };
  }, []);

  const isMoviesLoading =
    !isInitialized || !loadedTabs.movies || (isLoading && movies.length === 0);
  const isTvLoading =
    !isInitialized || !loadedTabs.tv || (isLoading && tvShows.length === 0);
  const activeBannerLoading =
    activeTab === "movies" ? isMoviesLoading : isTvLoading;
  const activeBannerItems = bannerByTab[activeTab];

  return (
    <div
      className="flex-1 overflow-y-auto scroll-pt-20 pb-6"
      ref={scrollRef}
      onScroll={handleScroll}
    >
      {showBanner && (
        <HeroBanner
          key={activeTab}
          items={activeBannerItems}
          isLoading={activeBannerLoading}
          paused={selectedMovieId != null || selectedShowId != null}
          preloadColors={dynamicBannerColors}
          onActiveItemChange={handleActiveBannerChange}
          onSelect={handleSelectBannerItem}
        />
      )}

      <div
        ref={contentStartRef}
        className={showBanner ? "px-4 md:px-6 pt-5" : "px-4 md:px-6 pt-[84px]"}
      >
        <div className="mb-4 empty:hidden">
          <ContinueWatchingRow playerProtocol={playerProtocol} />
        </div>

        <ActiveLibraryGrid
          activeTab={activeTab}
          movies={movies}
          tvShows={tvShows}
          isMoviesLoading={isMoviesLoading}
          isTvLoading={isTvLoading}
          moviesFailed={failedTabs.movies}
          tvFailed={failedTabs.tv}
          playerProtocol={playerProtocol}
          scrollRef={scrollRef}
          selectedMovieId={selectedMovieId}
          selectedShowId={selectedShowId}
          onSelectMovie={handleSelectMovie}
          onSelectShow={handleSelectShow}
          onFilteredChange={setIsFiltered}
        />
      </div>
    </div>
  );
}
