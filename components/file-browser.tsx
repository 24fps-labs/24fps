"use client";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import dynamic from "next/dynamic";
import { Film, Tv } from "lucide-react";
import { toast } from "sonner";
import { ContinueWatchingRow } from "@/components/continue-watching-row";
import { HeroBanner, type BannerItem } from "@/components/hero-banner";
import { HomeShelf } from "@/components/home-shelf";
import { MoviesGrid } from "@/components/movies-grid";
import { LibraryGridSkeleton } from "@/components/skeletons";
import { TvShowsGrid } from "@/components/tv-shows-grid";
import { VirtualGrid } from "@/components/virtual-grid";

const TvShowSheet = dynamic(
  () => import("@/components/tv-show-sheet").then((mod) => mod.TvShowSheet),
  { ssr: false }
);
import { Card } from "@/components/ui/card";
import { WatchedProgressBar } from "@/components/watched-progress-bar";
import { extractBannerThemeColors } from "@/lib/banner-color";
import { getCachedData, setCachedData } from "@/lib/library-cache";
import { clearPersistedUserData, useFileStore, type LibraryTab } from "@/lib/store";
import { applyThemeColors, getStoredCustomThemeColors } from "@/lib/themes";
import { cn, safeParseJson, tmdbPosterSrcSet, tmdbSizedUrl } from "@/lib/utils";
import type { FeaturedBannerItem, MovieGroup, TvShowItem } from "@/lib/types";

const SEARCH_DEBOUNCE_MS = 700;
const VISIBILITY_RELOAD_MIN_INTERVAL_MS = 10_000;
const HOME_SHELF_LIMIT = 14;

function useDebouncedSearch(query: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(query);

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebounced(query), query === "" ? 0 : delayMs);
    return () => clearTimeout(timeoutId);
  }, [query, delayMs]);

  return query === "" ? "" : debounced;
}

function useLibrarySearch(
  activeTab: LibraryTab,
  scrollRef: RefObject<HTMLDivElement | null>,
  onFilteredChange: (isFiltered: boolean) => void
): string {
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

  return deferredSearchQuery;
}

function featuredItemsToBannerItems(
  items: FeaturedBannerItem[],
  movieMap: Map<number, MovieGroup>
): BannerItem[] {
  return items.map((item) => {
    const movie = item.media_type === "movie" ? movieMap.get(item.media_id) : undefined;
    return {
      key: `${item.media_type}:${item.media_id}`,
      kind: item.media_type,
      mediaId: item.media_id,
      tmdbId: item.tmdb_id,
      title: item.title,
      year: item.year,
      posterUrl: item.poster_url,
      backdropUrl: item.backdrop_url,
      overview: item.overview,
      genres: item.genres,
      runtimeMinutes: item.runtime_minutes,
      percent: movie?.percent,
      completed: movie?.completed,
    };
  });
}

interface HomePosterItem {
  key: string;
  kind: "movie" | "tv";
  mediaId: number;
  title: string;
  year: string | null;
  posterUrl: string | null;
  runtimeMinutes: number | null;
  createdAt: string;
  percent?: number;
  completed?: boolean;
}

const HomeShelfCard = memo(function HomeShelfCard({
  item,
  showKindBadge = false,
  fluid = false,
  onSelect,
}: {
  item: HomePosterItem;
  showKindBadge?: boolean;
  fluid?: boolean;
  onSelect: (item: HomePosterItem) => void;
}) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={cn(
        "navigable-card contain-card group relative rounded-xl border-0 bg-transparent transition-shadow duration-300 [@media(hover:hover)]:hover:shadow-2xl [@media(hover:hover)]:hover:shadow-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus:outline-none cursor-pointer",
        fluid ? "w-full" : "shrink-0 snap-start w-[144px] sm:w-[168px]"
      )}
    >
      <div
        className={
          item.posterUrl
            ? "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-black isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
            : "relative aspect-2/3 w-full overflow-hidden rounded-xl bg-muted/40 isolate [clip-path:inset(0_round_calc(var(--radius)+4px))]"
        }
      >
        {item.posterUrl ? (
          <div className="poster-fade-mask h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={tmdbSizedUrl(item.posterUrl, "w500")}
              srcSet={tmdbPosterSrcSet(item.posterUrl)}
              sizes="(max-width: 639px) 144px, 168px"
              alt={item.title}
              className="h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105"
              loading="lazy"
              decoding="async"
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-muted/50 to-muted/20 text-muted-foreground">
            {item.kind === "tv" ? (
              <Tv size={36} className="opacity-40" />
            ) : (
              <Film size={36} className="opacity-40" />
            )}
          </div>
        )}

        {showKindBadge && (
          <span
            title={item.kind === "tv" ? "Series" : "Movie"}
            aria-label={item.kind === "tv" ? "Series" : "Movie"}
            className="pointer-events-none absolute top-2 left-2 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-black/50 text-white/90 backdrop-blur-sm shadow-sm"
          >
            {item.kind === "tv" ? <Tv size={12} /> : <Film size={12} />}
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 pb-2.5 px-3 pointer-events-none">
          <h3 className="text-sm font-display font-bold text-white leading-snug line-clamp-2 drop-shadow-lg">
            {item.title}
          </h3>
        </div>

        {item.kind === "movie" && (
          <WatchedProgressBar
            percent={item.percent ?? null}
            completed={item.completed}
          />
        )}
      </div>
    </Card>
  );
});

interface HomeLibraryProps {
  userId: number;
  movies: MovieGroup[];
  tvShows: TvShowItem[];
  isLoading: boolean;
  loadFailed: boolean;
  playerProtocol: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  onSelectMovie: (mediaId: number | null) => void;
  onSelectShow: (mediaId: number | null) => void;
  onOpenTab: (tab: LibraryTab) => void;
  onFilteredChange: (isFiltered: boolean) => void;
}

const HomeLibrary = memo(function HomeLibrary({
  userId,
  movies,
  tvShows,
  isLoading,
  loadFailed,
  playerProtocol,
  scrollRef,
  onSelectMovie,
  onSelectShow,
  onOpenTab,
  onFilteredChange,
}: HomeLibraryProps) {
  const deferredSearchQuery = useLibrarySearch("home", scrollRef, onFilteredChange);
  const normalizedSearch = deferredSearchQuery.trim().toLowerCase();

  const movieCards = useMemo<HomePosterItem[]>(
    () =>
      movies.map((m) => ({
        key: `movie:${m.media_id}`,
        kind: "movie",
        mediaId: m.media_id,
        title: m.title,
        year: m.year,
        posterUrl: m.poster_url,
        runtimeMinutes: m.runtime_minutes,
        createdAt: m.created_at,
        percent: m.percent,
        completed: m.completed,
      })),
    [movies]
  );

  const showCards = useMemo<HomePosterItem[]>(
    () =>
      tvShows.map((s) => ({
        key: `tv:${s.media_id}`,
        kind: "tv",
        mediaId: s.media_id,
        title: s.show_title,
        year: s.start_year,
        posterUrl: s.poster_url,
        runtimeMinutes: s.runtime_minutes,
        createdAt: s.created_at,
      })),
    [tvShows]
  );

  const recentlyAdded = useMemo(() => {
    return [...movieCards, ...showCards]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, HOME_SHELF_LIMIT);
  }, [movieCards, showCards]);

  const moviePreview = useMemo(
    () => movieCards.slice(0, HOME_SHELF_LIMIT),
    [movieCards]
  );

  const showPreview = useMemo(
    () => showCards.slice(0, HOME_SHELF_LIMIT),
    [showCards]
  );

  const matches = useMemo(() => {
    if (!normalizedSearch) return [];
    return [...movieCards, ...showCards].filter((item) =>
      item.title.toLowerCase().includes(normalizedSearch)
    );
  }, [movieCards, showCards, normalizedSearch]);

  const handleSelect = useCallback(
    (item: HomePosterItem) => {
      if (item.kind === "movie") onSelectMovie(item.mediaId);
      else onSelectShow(item.mediaId);
    },
    [onSelectMovie, onSelectShow]
  );

  const renderMatch = useCallback(
    (item: HomePosterItem) => (
      <HomeShelfCard key={item.key} item={item} showKindBadge fluid onSelect={handleSelect} />
    ),
    [handleSelect]
  );

  if (normalizedSearch && !isLoading) {
    if (matches.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <Film size={48} className="text-muted-foreground/30 mb-2" />
          <p className="text-lg font-medium">No matches found</p>
          <p className="text-sm">Try adjusting your search.</p>
        </div>
      );
    }
    return (
      <VirtualGrid items={matches} scrollRef={scrollRef}>
        {renderMatch}
      </VirtualGrid>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="empty:hidden">
          <ContinueWatchingRow userId={userId} playerProtocol={playerProtocol} />
        </div>
        <LibraryGridSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="empty:hidden">
        <ContinueWatchingRow userId={userId} playerProtocol={playerProtocol} />
      </div>

      {recentlyAdded.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <Film size={48} className="text-muted-foreground/30 mb-2" />
          <p className="text-lg font-medium">
            {loadFailed ? <>Couldn&apos;t load your library</> : "Your library is empty"}
          </p>
          <p className="text-sm">
            {loadFailed ? "Refresh the page to try again." : "Check back later."}
          </p>
        </div>
      )}

      {recentlyAdded.length > 0 && (
        <HomeShelf
          title="Recently Added"
        >
          {recentlyAdded.map((item) => (
            <HomeShelfCard key={item.key} item={item} showKindBadge onSelect={handleSelect} />
          ))}
        </HomeShelf>
      )}

      {moviePreview.length > 0 && (
        <HomeShelf
          title="Movies"
          actionLabel="See all"
          onAction={() => onOpenTab("movies")}
          seeAllLabel="See all movies"
          onSeeAll={() => onOpenTab("movies")}
        >
          {moviePreview.map((item) => (
            <HomeShelfCard key={item.key} item={item} onSelect={handleSelect} />
          ))}
        </HomeShelf>
      )}

      {showPreview.length > 0 && (
        <HomeShelf
          title="Series"
          actionLabel="See all"
          onAction={() => onOpenTab("tv")}
          seeAllLabel="See all series"
          onSeeAll={() => onOpenTab("tv")}
        >
          {showPreview.map((item) => (
            <HomeShelfCard key={item.key} item={item} onSelect={handleSelect} />
          ))}
        </HomeShelf>
      )}
    </div>
  );
});

interface FileBrowserProps {
  userId: number;
  playerProtocol: string;
  initialTab?: LibraryTab;
  initialShowId?: number | null;
  initialQuery?: string;
}

interface ActiveLibraryGridProps {
  activeTab: "movies" | "tv";
  movies: MovieGroup[];
  tvShows: TvShowItem[];
  isMoviesLoading: boolean;
  isTvLoading: boolean;
  movieGenre: string | null;
  tvGenre: string | null;
  onSelectMovieGenre: (genre: string | null) => void;
  onSelectTvGenre: (genre: string | null) => void;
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
  movieGenre,
  tvGenre,
  onSelectMovieGenre,
  onSelectTvGenre,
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
  const deferredSearchQuery = useLibrarySearch(activeTab, scrollRef, onFilteredChange);

  if (activeTab === "movies") {
    return (
      <MoviesGrid
        movies={movies}
        isLoading={isMoviesLoading}
        loadFailed={moviesFailed}
        searchQuery={deferredSearchQuery}
        selectedGenre={movieGenre}
        onSelectGenre={onSelectMovieGenre}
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
      selectedGenre={tvGenre}
      onSelectGenre={onSelectTvGenre}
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
  const [isBannersLoading, setIsBannersLoading] = useState(true);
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

  const [movies, setMovies] = useState<MovieGroup[]>([]);
  const [tvShows, setTvShows] = useState<TvShowItem[]>([]);
  const [featuredBanners, setFeaturedBanners] = useState<FeaturedBannerItem[]>([]);
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [showSheetLoaded, setShowSheetLoaded] = useState(false);
  if (selectedShowId != null && activeTab === "home" && !showSheetLoaded) {
    setShowSheetLoaded(true);
  }
  const [movieGenre, setMovieGenre] = useState<string | null>(null);
  const [tvGenre, setTvGenre] = useState<string | null>(null);
  const [activeBannerItem, setActiveBannerItem] = useState<BannerItem | null>(null);

  const handleSelectMovieGenre = useCallback((genre: string | null) => {
    setMovieGenre(genre);
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

  const handleSelectTvGenre = useCallback((genre: string | null) => {
    setTvGenre(genre);
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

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

  const hasBannerToShow =
    activeTab === "home" &&
    !hasSearchQuery &&
    (isBannersLoading || featuredBanners.length > 0);
  const handleCloseShow = useCallback(() => {
    setSelectedShowId(null);
  }, [setSelectedShowId]);

  const [isFiltered, setIsFiltered] = useState(false);
  const showLibrary = !hasSearchQuery && !isFiltered;
  const isMoviesLoading =
    !isInitialized || !loadedTabs.movies || (isLoading && movies.length === 0);
  const isTvLoading =
    !isInitialized || !loadedTabs.tv || (isLoading && tvShows.length === 0);
  const isHomeLoading = isMoviesLoading || isTvLoading;
  const isContentLoading =
    activeTab === "home"
      ? isHomeLoading
      : activeTab === "movies"
        ? isMoviesLoading
        : isTvLoading;
  const showBannerRef = useRef(hasBannerToShow);
  useEffect(() => {
    showBannerRef.current = hasBannerToShow;
  }, [hasBannerToShow]);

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
    if (!isContentLoading && showLibrary && scrollRef.current) {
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
        scrollRef.current.scrollTop = 0;
        syncNavScrolled(0, true);
      }
    } else if (scrollRef.current) {
      syncNavScrolled(scrollRef.current.scrollTop, true);
    }
  }, [isContentLoading, activeTab, showLibrary, measureNavThreshold, syncNavScrolled]);

  useEffect(() => {
    measureNavThreshold();
    if (scrollRef.current) syncNavScrolled(scrollRef.current.scrollTop, true);
  }, [hasBannerToShow, measureNavThreshold, syncNavScrolled]);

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

    if (!isContentLoading && showLibrary) {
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
  }, [activeTab, isContentLoading, showLibrary, syncNavScrolled]);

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

  const fetchTabSlice = useCallback(
    async (
      tab: "movies" | "tv",
      forceRefresh: boolean,
      signal: AbortSignal,
      seq: number
    ) => {
      const cacheKey = `${userId}:v3:${tab}`;
      const cached = await getCachedData<MovieGroup[] | TvShowItem[]>(cacheKey);
      if (seq !== loadSeqRef.current || signal.aborted) return;

      if (cached.data !== null && !forceRefresh) {
        if (tab === "movies") setMovies(cached.data as MovieGroup[]);
        else setTvShows(cached.data as TvShowItem[]);
        markTabLoaded(tab);
      }

      const headers: Record<string, string> = {};
      if (cached.etag && !forceRefresh) {
        headers["If-None-Match"] = cached.etag;
      }

      const res = await fetch(`/api/library/${tab}`, {
        headers,
        signal,
        ...(forceRefresh ? { cache: "no-store" as const } : {}),
      });
      if (seq !== loadSeqRef.current || signal.aborted) return;

      if (res.status === 401 || res.status === 403) {
        await clearPersistedUserData();
        window.location.href = "/login";
        return;
      }

      if (!res.ok && res.status !== 304) {
        throw new Error(`Library request failed (${res.status})`);
      }

      setFailedTabs((prev) => (prev[tab] ? { ...prev, [tab]: false } : prev));

      if (res.status === 304) {
        markTabLoaded(tab);
        return;
      }

      const { data: json } = await safeParseJson(res);
      if (seq !== loadSeqRef.current || signal.aborted) return;
      if (json) {
        const items = tab === "tv" ? json.shows || [] : json.items || [];
        const newEtag = res.headers.get("etag");
        if (tab === "movies") setMovies(items as MovieGroup[]);
        else setTvShows(items as TvShowItem[]);
        await setCachedData(cacheKey, newEtag, items);
      }
      markTabLoaded(tab);
    },
    [userId, markTabLoaded]
  );

  const fetchBanners = useCallback(
    async (forceRefresh: boolean, signal: AbortSignal, seq: number) => {
      const cacheKey = `${userId}:v1:banners`;
      const cached = await getCachedData<FeaturedBannerItem[]>(cacheKey);
      if (seq !== loadSeqRef.current || signal.aborted) return;

      if (cached.data !== null && !forceRefresh) {
        setFeaturedBanners(cached.data);
        setIsBannersLoading(false);
      }

      const headers: Record<string, string> = {};
      if (cached.etag && !forceRefresh) {
        headers["If-None-Match"] = cached.etag;
      }

      const res = await fetch("/api/banners", {
        headers,
        signal,
        ...(forceRefresh ? { cache: "no-store" as const } : {}),
      });
      if (seq !== loadSeqRef.current || signal.aborted) return;

      if (res.status === 401 || res.status === 403) {
        await clearPersistedUserData();
        window.location.href = "/login";
        return;
      }

      if (res.status === 304) return;

      if (res.ok) {
        const { data: json } = await safeParseJson<{ banners?: FeaturedBannerItem[] }>(
          res
        );
        if (seq !== loadSeqRef.current || signal.aborted) return;
        if (json && Array.isArray(json.banners)) {
          setFeaturedBanners(json.banners);
          await setCachedData(cacheKey, res.headers.get("etag"), json.banners);
        }
      }
    },
    [userId]
  );

  const loadLibrary = useCallback(
    async (forceRefresh = false) => {
      const currentTab = activeTab;
      const seq = ++loadSeqRef.current;
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      lastLoadAtRef.current = Date.now();

      if (
        forceRefresh ||
        (currentTab === "home"
          ? !loadedTabsRef.current.movies || !loadedTabsRef.current.tv
          : !loadedTabsRef.current[currentTab])
      ) {
        setIsLoading(true);
      }

      const loadTab = async (tab: "movies" | "tv") => {
        try {
          await fetchTabSlice(tab, forceRefresh, controller.signal, seq);
        } catch (e) {
          if (seq === loadSeqRef.current && !controller.signal.aborted) {
            setFailedTabs((prev) => ({ ...prev, [tab]: true }));
            markTabLoaded(tab);
          }
          throw e;
        }
      };

      const loadBanners = async () => {
        try {
          await fetchBanners(forceRefresh, controller.signal, seq);
        } finally {
          if (seq === loadSeqRef.current && !controller.signal.aborted) {
            setIsBannersLoading(false);
          }
        }
      };

      try {
        if (currentTab === "home") {
          await Promise.all([
            loadTab("movies"),
            loadTab("tv"),
            loadBanners(),
          ]);
        } else {
          await loadTab(currentTab);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (seq !== loadSeqRef.current) return;
        console.error("Library load error:", e);
        toast.error("Failed to load library content");
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [activeTab, fetchTabSlice, fetchBanners, markTabLoaded]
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
      void loadLibrary(true);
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
        if (
          e.key === "Tab" ||
          (e.ctrlKey && (e.key === "1" || e.key === "2" || e.key === "3"))
        ) {
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        const order: LibraryTab[] = ["home", "movies", "tv"];
        const idx = order.indexOf(activeTabRef.current);
        const next = order[(idx + 1) % order.length];
        setActiveTab(next);
        setSelectedShowId(null);
        setSelectedMovieId(null);
        return;
      }

      if (e.ctrlKey && (e.key === "1" || e.key === "2" || e.key === "3")) {
        e.preventDefault();
        if (e.key === "1") setActiveTab("home");
        if (e.key === "2") setActiveTab("movies");
        if (e.key === "3") setActiveTab("tv");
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
    if (!dynamicBannerColors || !hasBannerToShow || !activeBannerItem) {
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
  }, [dynamicBannerColors, hasBannerToShow, activeBannerItem]);

  useEffect(() => {
    return () => {
      document.documentElement.classList.remove("dynamic-banner-theme");
      applyThemeColors(getStoredCustomThemeColors());
    };
  }, []);

  const movieMap = useMemo(
    () => new Map(movies.map((m) => [m.media_id, m])),
    [movies]
  );

  const heroBannerItems = useMemo(
    () => featuredItemsToBannerItems(featuredBanners, movieMap),
    [featuredBanners, movieMap]
  );

  const selectedShow = useMemo(
    () =>
      selectedShowId != null
        ? (tvShows.find((s) => s.media_id === selectedShowId) ?? null)
        : null,
    [tvShows, selectedShowId]
  );

  return (
    <div
      className="flex-1 overflow-y-auto scroll-pt-20 pb-8"
      ref={scrollRef}
      data-library-scroll
      onScroll={handleScroll}
    >
      {activeTab === "home" && !hasSearchQuery && (
        <HeroBanner
          items={heroBannerItems}
          isLoading={!isInitialized || isBannersLoading}
          paused={selectedMovieId != null || selectedShowId != null}
          preloadColors={dynamicBannerColors}
          onActiveItemChange={handleActiveBannerChange}
          onSelect={handleSelectBannerItem}
        />
      )}

      <div
        ref={contentStartRef}
        className={
          hasBannerToShow
            ? "px-4 md:px-6 pt-5"
            : activeTab === "movies" || activeTab === "tv"
              ? "px-4 md:px-6 pt-[72px] sm:pt-[64px]"
              : "px-4 md:px-6 pt-[84px]"
        }
      >
        {activeTab === "home" ? (
          <HomeLibrary
            userId={userId}
            movies={movies}
            tvShows={tvShows}
            isLoading={isHomeLoading}
            loadFailed={failedTabs.movies || failedTabs.tv}
            playerProtocol={playerProtocol}
            scrollRef={scrollRef}
            onSelectMovie={handleSelectMovie}
            onSelectShow={handleSelectShow}
            onOpenTab={setActiveTab}
            onFilteredChange={setIsFiltered}
          />
        ) : (
          <ActiveLibraryGrid
            activeTab={activeTab}
            movies={movies}
            tvShows={tvShows}
            isMoviesLoading={isMoviesLoading}
            isTvLoading={isTvLoading}
            moviesFailed={failedTabs.movies}
            tvFailed={failedTabs.tv}
            movieGenre={movieGenre}
            tvGenre={tvGenre}
            onSelectMovieGenre={handleSelectMovieGenre}
            onSelectTvGenre={handleSelectTvGenre}
            playerProtocol={playerProtocol}
            scrollRef={scrollRef}
            selectedMovieId={selectedMovieId}
            selectedShowId={selectedShowId}
            onSelectMovie={handleSelectMovie}
            onSelectShow={handleSelectShow}
            onFilteredChange={setIsFiltered}
          />
        )}
      </div>

      {activeTab === "home" && (
        <>
          <MoviesGrid
            movies={movies}
            isLoading={false}
            searchQuery=""
            playerProtocol={playerProtocol}
            selectedMovieId={selectedMovieId}
            onSelectMovie={handleSelectMovie}
            hideGrid
          />
          {showSheetLoaded && (
            <TvShowSheet
              show={selectedShow}
              playerProtocol={playerProtocol}
              onClose={handleCloseShow}
            />
          )}
        </>
      )}
    </div>
  );
}
