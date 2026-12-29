"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import appIcon from "@/app/icon.png";
import {
  ChevronDown,
  Film,
  Flag,
  History,
  Loader2,
  LogOut,
  Palette,
  Search,
  Settings,
  BookmarkPlus,
  Tv,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  addSearchHistoryItem,
  clearSearchHistory,
  filterSearchHistory,
  getSearchHistory,
  removeSearchHistoryItem,
} from "@/lib/search-history";
import { clearPersistedUserData, useFileStore, type LibraryTab } from "@/lib/store";
import {
  isTypingTarget,
  moveFocusSpatially,
  type ArrowDirection,
} from "@/lib/spatial-nav";
import { cn } from "@/lib/utils";

interface TopNavbarProps {
  username: string;
  initialTab?: LibraryTab;
}

const emptySubscribe = () => () => {};

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    [query]
  );

  return useSyncExternalStore(
    subscribe,
    () =>
      typeof window !== "undefined" ? window.matchMedia(query).matches : false,
    () => false
  );
}

const NAV_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 34,
  mass: 0.7,
};

const NAV_MORPH_SPRING = {
  type: "spring" as const,
  stiffness: 165,
  damping: 26,
  mass: 1.0,
};

const NAV_UNIFY_TRANSITION = {
  ...NAV_MORPH_SPRING,
  delay: 0.14,
};

const SEARCH_SPRING = {
  type: "spring" as const,
  stiffness: 360,
  damping: 32,
  mass: 0.75,
};

export function TopNavbar({ username, initialTab }: TopNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const isMobile = useMediaQuery("(max-width: 639px)");
  const isNarrow = useMediaQuery("(max-width: 559px)");
  const headerRef = useRef<HTMLElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const suppressBlurSaveRef = useRef(false);
  const [headerWidth, setHeaderWidth] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [typedQuery, setTypedQuery] = useState("");
  const [activeHistoryIndex, setActiveHistoryIndex] = useState(-1);

  const activeTab = useFileStore((s) => s.activeTab);
  const selectedShowId = useFileStore((s) => s.selectedShowId);
  const isNavScrolled = useFileStore((s) => s.isNavScrolled);
  const searchQuery = useFileStore((s) => s.searchQuery);
  const setActiveTab = useFileStore((s) => s.setActiveTab);
  const hydrateActiveTab = useFileStore((s) => s.hydrateActiveTab);
  const setSelectedShowId = useFileStore((s) => s.setSelectedShowId);
  const setIsNavScrolled = useFileStore((s) => s.setIsNavScrolled);
  const setSearchQuery = useFileStore((s) => s.setSearchQuery);

  const isHome = pathname === "/";

  useEffect(() => {
    if (!isHome && !initialTab) {
      hydrateActiveTab();
    }
  }, [isHome, hydrateActiveTab, initialTab]);

  useEffect(() => {
    const headerEl = headerRef.current;
    if (!headerEl) return;

    const measureHeader = () => {
      const style = window.getComputedStyle(headerEl);
      const padX =
        parseFloat(style.paddingLeft || "0") + parseFloat(style.paddingRight || "0");
      const next = Math.max(0, Math.floor(headerEl.getBoundingClientRect().width - padX));
      setHeaderWidth((prev) => (prev === next ? prev : next));
    };

    measureHeader();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measureHeader);
      return () => window.removeEventListener("resize", measureHeader);
    }
    const observer = new ResizeObserver(measureHeader);
    observer.observe(headerEl);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isHome) return;

    const handleWindowScroll = () => {
      const y = window.scrollY;
      const prev = useFileStore.getState().isNavScrolled;
      if (!prev && y > 32) setIsNavScrolled(true);
      else if (prev && y < 12) setIsNavScrolled(false);
    };

    handleWindowScroll();
    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleWindowScroll);
  }, [isHome, setIsNavScrolled]);

  const scrolled = isNavScrolled;
  const displayedTab: LibraryTab = mounted ? activeTab : (initialTab ?? activeTab);
  const initial = username.trim().charAt(0).toUpperCase() || "U";
  const hasQuery = Boolean(searchQuery);
  const mobileSearchExpanded = mobileSearchOpen || searchFocused || hasQuery;
  const desktopSearchExpanded = searchFocused || hasQuery;
  const splitMode = isHome && !scrolled && !isNarrow;
  const compactHeight = scrolled && !splitMode;
  const showProfileName = !splitMode && !scrolled;
  const splitSearchExpanded = searchFocused || hasQuery || mobileSearchOpen;
  const showCompactTrigger = splitMode
    ? !splitSearchExpanded
    : isMobile && !mobileSearchExpanded;
  const hideNavForMobileSearch =
    isMobile && (splitMode ? splitSearchExpanded : mobileSearchExpanded);
  const showClearButton = hasQuery || splitSearchExpanded || (isMobile && mobileSearchExpanded);
  const searchHeight = splitMode ? 32 : compactHeight ? 32 : 36;
  const outerMaxWidth = splitMode
    ? headerWidth > 0
      ? headerWidth
      : 2400
    : scrolled || isHome
      ? headerWidth > 0
        ? Math.min(720, headerWidth)
        : 720
      : headerWidth > 0
        ? Math.min(1080, headerWidth)
        : 1080;
  const mobileExpandedWidth =
    headerWidth > 0
      ? Math.max(120, Math.min(outerMaxWidth, headerWidth) - (splitMode ? 88 : 82))
      : 220;
  const desktopTargetWidth = desktopSearchExpanded
    ? scrolled
      ? 320
      : 360
    : scrolled
      ? 190
      : 220;
  const desktopAvailable = outerMaxWidth - (showProfileName ? 388 : 308);
  const desktopSearchWidth =
    headerWidth > 0
      ? Math.min(desktopTargetWidth, Math.max(120, desktopAvailable))
      : desktopTargetWidth;
  const splitExpandedWidth =
    headerWidth > 0
      ? Math.min(260, Math.max(160, headerWidth - 332))
      : 240;
  const formWidth = splitMode
    ? splitSearchExpanded
      ? isMobile
        ? mobileExpandedWidth
        : splitExpandedWidth
      : 32
    : showCompactTrigger
      ? searchHeight
      : isMobile
        ? mobileExpandedWidth
        : desktopSearchWidth;
  const formRadius = 12;

  const filteredHistory = useMemo(
    () => filterSearchHistory(searchHistory, typedQuery),
    [searchHistory, typedQuery]
  );
  const isHistoryOpen = searchFocused && filteredHistory.length > 0;

  const commitHistoryQuery = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setSearchHistory(addSearchHistoryItem(trimmed));
  };

  const renderHighlightedHistory = (item: string) => {
    const q = typedQuery.trim();
    if (!q) {
      return <span className="truncate font-medium text-foreground">{item}</span>;
    }
    const lowerItem = item.toLowerCase();
    const matchIndex = lowerItem.indexOf(q.toLowerCase());
    if (matchIndex === -1) {
      return <span className="truncate font-medium text-foreground">{item}</span>;
    }
    const before = item.slice(0, matchIndex);
    const match = item.slice(matchIndex, matchIndex + q.length);
    const after = item.slice(matchIndex + q.length);
    return (
      <span className="truncate text-foreground">
        {before && <span className="font-semibold">{before}</span>}
        <span className="font-normal text-muted-foreground">{match}</span>
        {after && <span className="font-semibold">{after}</span>}
      </span>
    );
  };

  const handleBrandClick = () => {
    setActiveTab("home");
    setSelectedShowId(null);
    setSearchQuery("");
    setTypedQuery("");
    setActiveHistoryIndex(-1);
    if (isHome) {
      if (window.location.search) {
        const params = new URLSearchParams(window.location.search);
        if (params.has("showId") || params.has("tab")) {
          params.set("tab", "home");
          params.delete("showId");
          window.history.replaceState(null, "", `/?${params.toString()}`);
        }
      }
      if (activeTab === "home") {
        document
          .querySelector("[data-library-scroll]")
          ?.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  };

  const handleSelectTab = (tab: LibraryTab) => {
    setActiveTab(tab);
    setSelectedShowId(null);
    if (isHome) {
      if (window.location.search) {
        const params = new URLSearchParams(window.location.search);
        if (params.has("showId") || params.has("tab")) {
          params.set("tab", tab);
          params.delete("showId");
          window.history.replaceState(null, "", `/?${params.toString()}`);
        }
      }
      return;
    }
    setSearchQuery("");
    setTypedQuery("");
    setActiveHistoryIndex(-1);
  };

  const handleSearchChange = (value: string) => {
    setTypedQuery(value);
    setActiveHistoryIndex(-1);
    setSearchQuery(value);
    if (isHome && value.trim() !== "" && selectedShowId != null) {
      setSelectedShowId(null);
    }
  };

  const handleInputFocus = () => {
    suppressBlurSaveRef.current = false;
    setSearchHistory(getSearchHistory());
    setTypedQuery(searchQuery);
    setActiveHistoryIndex(-1);
    setSearchFocused(true);
    if (isMobile) setMobileSearchOpen(true);
  };

  const handleSearchAreaBlur = (e: FocusEvent<HTMLElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && searchContainerRef.current?.contains(nextTarget)) {
      return;
    }
    if (!suppressBlurSaveRef.current && searchQuery.trim().length >= 2) {
      commitHistoryQuery(searchQuery);
    }
    suppressBlurSaveRef.current = false;
    setSearchFocused(false);
    setActiveHistoryIndex(-1);
    if (isMobile && !searchQuery) {
      setMobileSearchOpen(false);
    }
  };

  const handleSelectHistoryItem = (item: string) => {
    suppressBlurSaveRef.current = true;
    setSearchQuery(item);
    setTypedQuery(item);
    setSearchHistory(addSearchHistoryItem(item));
    setActiveHistoryIndex(-1);
    setSearchFocused(false);
    setMobileSearchOpen(false);
    if (isHome) {
      if (selectedShowId != null) setSelectedShowId(null);
      inputRef.current?.blur();
      return;
    }
    inputRef.current?.blur();
    const params = new URLSearchParams({ tab: displayedTab, q: item });
    router.push(`/?${params.toString()}`);
  };

  const handleRemoveHistoryItem = (item: string) => {
    const next = removeSearchHistoryItem(item);
    setSearchHistory(next);
    const nextFiltered = filterSearchHistory(next, typedQuery);
    setActiveHistoryIndex((prev) =>
      nextFiltered.length === 0 ? -1 : Math.min(prev, nextFiltered.length - 1)
    );
  };

  const handleClearAllHistory = () => {
    clearSearchHistory();
    setSearchHistory([]);
    setActiveHistoryIndex(-1);
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!isHistoryOpen) return;
      e.preventDefault();
      const count = filteredHistory.length;
      const nextIndex =
        e.key === "ArrowDown"
          ? activeHistoryIndex < count - 1
            ? activeHistoryIndex + 1
            : -1
          : activeHistoryIndex > -1
            ? activeHistoryIndex - 1
            : count - 1;
      setActiveHistoryIndex(nextIndex);
      const nextValue = nextIndex === -1 ? typedQuery : filteredHistory[nextIndex];
      setSearchQuery(nextValue);
      if (isHome && nextValue.trim() !== "" && selectedShowId != null) {
        setSelectedShowId(null);
      }
      return;
    }

    if (e.key === "Escape") {
      if (isHistoryOpen && activeHistoryIndex !== -1) {
        e.preventDefault();
        setActiveHistoryIndex(-1);
        setSearchQuery(typedQuery);
        return;
      }
      handleClearOrCloseSearch();
    }
  };

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    suppressBlurSaveRef.current = true;
    if (trimmed) {
      setSearchHistory(addSearchHistoryItem(trimmed));
      setTypedQuery(trimmed);
    }
    setActiveHistoryIndex(-1);
    setSearchFocused(false);
    setMobileSearchOpen(false);
    inputRef.current?.blur();
    if (!isHome) {
      const params = new URLSearchParams({ tab: displayedTab });
      if (trimmed) params.set("q", trimmed);
      router.push(`/?${params.toString()}`);
    }
  };

  const handleOpenSearch = () => {
    suppressBlurSaveRef.current = false;
    setSearchHistory(getSearchHistory());
    setTypedQuery(searchQuery);
    setActiveHistoryIndex(-1);
    if (isMobile) setMobileSearchOpen(true);
    setSearchFocused(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleClearOrCloseSearch = () => {
    suppressBlurSaveRef.current = true;
    setSearchQuery("");
    setTypedQuery("");
    setActiveHistoryIndex(-1);
    setMobileSearchOpen(false);
    setSearchFocused(false);
    inputRef.current?.blur();
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        toast.error("Logout failed");
        return;
      }

      await clearPersistedUserData();
      setSearchHistory([]);
      setTypedQuery("");
      setActiveHistoryIndex(-1);

      toast.success("Logged out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Logout failed");
    } finally {
      setIsLoggingOut(false);
    }
  };

  useEffect(() => {
    const handleArrowKeyDown = (e: globalThis.KeyboardEvent) => {
      if (
        e.key !== "ArrowUp" &&
        e.key !== "ArrowDown" &&
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowRight"
      ) {
        return;
      }
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

      const active = document.activeElement;
      if (isTypingTarget(active) || isTypingTarget(e.target)) {
        return;
      }

      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]'
        )
      ) {
        return;
      }

      const direction = e.key as ArrowDirection;
      const header = headerRef.current;
      const main = document.querySelector<HTMLElement>("main");

      if (active instanceof HTMLElement && header?.contains(active)) {
        const rect = active.getBoundingClientRect();
        const activeX = rect.left + rect.width / 2;
        if (direction === "ArrowLeft" || direction === "ArrowRight") {
          const moved = moveFocusSpatially(header, direction, {
            excludeInputs: true,
            initialFocus: "viewport-first",
            skipInvisible: true,
          });
          if (moved) e.preventDefault();
          return;
        }
        if (direction === "ArrowDown" && main) {
          const moved = moveFocusSpatially(main, direction, {
            excludeInputs: true,
            initialFocus: "viewport-first",
            preferredX: activeX,
            skipInvisible: true,
          });
          if (moved) e.preventDefault();
        }
        return;
      }

      if (!main) return;
      const moved = moveFocusSpatially(main, direction, {
        excludeInputs: true,
        initialFocus: "viewport-first",
        skipInvisible: true,
      });
      if (moved) {
        e.preventDefault();
        return;
      }

      if (direction === "ArrowUp" && header) {
        const rect =
          active instanceof HTMLElement ? active.getBoundingClientRect() : null;
        const activeX = rect ? rect.left + rect.width / 2 : undefined;
        const jumped = moveFocusSpatially(header, "ArrowUp", {
          excludeInputs: true,
          initialFocus: "viewport-first",
          preferredX: activeX,
          skipInvisible: true,
        });
        if (jumped) e.preventDefault();
      }
    };

    window.addEventListener("keydown", handleArrowKeyDown);
    return () => window.removeEventListener("keydown", handleArrowKeyDown);
  }, []);

  const tabButtonClasses = (tab: LibraryTab) =>
    cn(
      "relative isolate inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isHome && displayedTab === tab
        ? "text-primary-foreground"
        : "text-muted-foreground hover:text-foreground hover:bg-background/50"
    );

  const tabInnerHighlight = (tab: LibraryTab) =>
    isHome && displayedTab === tab ? (
      <motion.span
        layoutId="navbar-active-tab"
        transition={NAV_SPRING}
        className="absolute inset-0 -z-10 rounded-lg bg-primary shadow-sm"
      />
    ) : null;

  const navMorphTransition = splitMode ? NAV_MORPH_SPRING : NAV_UNIFY_TRANSITION;
  const navSurfaceTransition = splitMode
    ? "transition-[background-color,box-shadow] duration-500 ease-out"
    : "transition-[background-color,box-shadow] duration-500 delay-150 ease-out";

  return (
    <MotionConfig reducedMotion="user">
      <header
        ref={headerRef}
        className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-4 md:px-6"
      >
        <motion.div
          initial={false}
          animate={{
            y: compactHeight ? -4 : 0,
            maxWidth: outerMaxWidth,
            paddingTop: splitMode ? 0 : compactHeight ? 4 : 6,
            paddingBottom: splitMode ? 0 : compactHeight ? 4 : 6,
            paddingLeft: splitMode ? 0 : compactHeight || isMobile ? 6 : 8,
            paddingRight: splitMode ? 0 : compactHeight || isMobile ? 6 : 8,
            gap: splitMode ? 12 : compactHeight || isMobile ? 6 : 12,
          }}
          transition={navMorphTransition}
          className={cn(
            "relative flex w-full items-center justify-between rounded-2xl border-0",
            navSurfaceTransition,
            splitMode
              ? "pointer-events-none bg-transparent shadow-none"
              : cn(
                  "pointer-events-auto bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl",
                  compactHeight
                    ? "[box-shadow:var(--nav-shadow-scrolled)]"
                    : "[box-shadow:var(--nav-shadow-idle)]"
                )
          )}
        >
          <motion.div
            initial={false}
            animate={
              hideNavForMobileSearch
                ? {
                    opacity: 0,
                    x: -10,
                    scale: 0.95,
                    left: splitMode ? 0 : 6,
                    paddingLeft: splitMode ? 5 : compactHeight || isMobile ? 2 : 4,
                    paddingRight: splitMode ? 5 : 0,
                    paddingTop: splitMode ? 5 : 0,
                    paddingBottom: splitMode ? 5 : 0,
                    gap: splitMode ? 9 : isMobile ? 4 : 10,
                  }
                : {
                    opacity: 1,
                    x: 0,
                    scale: 1,
                    left: splitMode ? 0 : 6,
                    paddingLeft: splitMode ? 5 : compactHeight || isMobile ? 2 : 4,
                    paddingRight: splitMode ? 5 : 0,
                    paddingTop: splitMode ? 5 : 0,
                    paddingBottom: splitMode ? 5 : 0,
                    gap: splitMode ? 9 : isMobile ? 4 : 10,
                  }
            }
            transition={isMobile ? SEARCH_SPRING : navMorphTransition}
            aria-hidden={hideNavForMobileSearch ? true : undefined}
            className={cn(
              "flex items-center rounded-2xl shrink-0 whitespace-nowrap",
              navSurfaceTransition,
              splitMode
                ? "pointer-events-auto bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--nav-shadow-idle)]"
                : "bg-transparent shadow-none",
              isMobile && "absolute inset-y-0 my-auto h-fit",
              hideNavForMobileSearch && "pointer-events-none"
            )}
          >
            <Link
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                if (isHome) e.preventDefault();
                handleBrandClick();
              }}
              aria-label="24fps home"
              aria-current={isHome && displayedTab === "home" ? "page" : undefined}
              tabIndex={hideNavForMobileSearch ? -1 : 0}
              className={cn(
                "relative inline-flex shrink-0 items-center justify-center rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                compactHeight ? "h-7 px-1.5" : "h-[30px] px-1.5 sm:px-2",
                isHome && displayedTab === "home"
                  ? "bg-primary/15 opacity-100 ring-1 ring-primary/40"
                  : "opacity-75 hover:bg-background/40 hover:opacity-100"
              )}
            >
              <Image
                src={appIcon}
                alt="24fps"
                width={945}
                height={834}
                priority
                draggable={false}
                className={cn(
                  "w-auto shrink-0 select-none transition-[height] duration-200",
                  compactHeight ? "h-[18px]" : "h-[19px] sm:h-[22px]"
                )}
              />
            </Link>

            <motion.nav
              initial={false}
              animate={{
                padding: splitMode ? 0 : compactHeight || isMobile ? 2 : 3,
              }}
              transition={navMorphTransition}
              className={cn(
                "flex items-center gap-0.5 shrink-0 whitespace-nowrap",
                navSurfaceTransition,
                splitMode
                  ? "bg-transparent shadow-none"
                  : "rounded-xl bg-muted/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)]"
              )}
              aria-label="Primary navigation"
            >
              {isHome ? (
                <>
                  <motion.button
                    type="button"
                    initial={false}
                    animate={{
                      height: compactHeight ? 28 : 30,
                      paddingLeft: compactHeight || isMobile ? 10 : 12,
                      paddingRight: compactHeight || isMobile ? 10 : 12,
                    }}
                    transition={NAV_SPRING}
                    onClick={() => handleSelectTab("movies")}
                    className={tabButtonClasses("movies")}
                    aria-pressed={displayedTab === "movies"}
                  >
                    {tabInnerHighlight("movies")}
                    <Film size={compactHeight ? 13 : 14} className="shrink-0" />
                    <span>Movies</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    initial={false}
                    animate={{
                      height: compactHeight ? 28 : 30,
                      paddingLeft: compactHeight || isMobile ? 10 : 12,
                      paddingRight: compactHeight || isMobile ? 10 : 12,
                    }}
                    transition={NAV_SPRING}
                    onClick={() => handleSelectTab("tv")}
                    className={tabButtonClasses("tv")}
                    aria-pressed={displayedTab === "tv"}
                  >
                    {tabInnerHighlight("tv")}
                    <Tv size={compactHeight ? 13 : 14} className="shrink-0" />
                    <span>Shows</span>
                  </motion.button>
                </>
              ) : (
                <>
                  <motion.div
                    initial={false}
                    animate={{ height: compactHeight ? 28 : 30 }}
                    transition={NAV_SPRING}
                    className="flex"
                  >
                    <Link
                      href="/?tab=movies"
                      onClick={() => handleSelectTab("movies")}
                      className={cn(tabButtonClasses("movies"), "h-full", compactHeight || isMobile ? "px-2.5" : "px-3")}
                    >
                      <Film size={compactHeight ? 13 : 14} className="shrink-0" />
                      <span>Movies</span>
                    </Link>
                  </motion.div>
                  <motion.div
                    initial={false}
                    animate={{ height: compactHeight ? 28 : 30 }}
                    transition={NAV_SPRING}
                    className="flex"
                  >
                    <Link
                      href="/?tab=tv"
                      onClick={() => handleSelectTab("tv")}
                      className={cn(tabButtonClasses("tv"), "h-full", compactHeight || isMobile ? "px-2.5" : "px-3")}
                    >
                      <Tv size={compactHeight ? 13 : 14} className="shrink-0" />
                      <span>Shows</span>
                    </Link>
                  </motion.div>
                </>
              )}
            </motion.nav>
          </motion.div>

          <motion.div
            initial={false}
            animate={{
              padding: splitMode ? 4 : 0,
              gap: splitMode || isMobile ? 6 : 8,
            }}
            transition={navMorphTransition}
            className={cn(
              "flex items-center justify-end shrink-0 rounded-2xl",
              isMobile && "ml-auto",
              navSurfaceTransition,
              splitMode
                ? "pointer-events-auto bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--nav-shadow-idle)]"
                : "bg-transparent shadow-none"
            )}
          >
            <div
              ref={searchContainerRef}
              onBlur={handleSearchAreaBlur}
              className="relative shrink-0"
            >
              <motion.form
                onSubmit={handleSearchSubmit}
                initial={false}
                animate={{
                  width: formWidth,
                  height: searchHeight,
                  borderRadius: formRadius,
                }}
                transition={SEARCH_SPRING}
                className={cn(
                  "relative flex items-center min-w-0 shrink-0 overflow-hidden transition-[background-color,border-color,box-shadow] duration-200",
                  showCompactTrigger
                    ? "border border-transparent bg-transparent hover:bg-background/50"
                    : splitMode
                      ? "border border-transparent bg-muted/70 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] focus-within:ring-1 focus-within:ring-ring/70"
                      : "border border-transparent bg-muted/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)] focus-within:ring-1 focus-within:ring-ring/70",
                  !mounted && !hasQuery && "max-sm:w-9! max-sm:rounded-xl!"
                )}
                role="search"
              >
                <motion.span
                  initial={false}
                  animate={{
                    left: splitMode
                      ? splitSearchExpanded
                        ? 10
                        : 8
                      : showCompactTrigger
                        ? compactHeight
                          ? 9
                          : 10
                        : 12,
                  }}
                  transition={SEARCH_SPRING}
                  className={cn(
                    "pointer-events-none absolute top-1/2 -translate-y-1/2 z-10",
                    splitMode
                      ? splitSearchExpanded
                        ? "text-muted-foreground"
                        : "text-foreground/90"
                      : showCompactTrigger
                        ? "text-foreground"
                        : "text-muted-foreground"
                  )}
                >
                  <Search size={compactHeight ? 14 : splitMode ? 15 : showCompactTrigger ? 16 : 15} />
                </motion.span>

                <motion.div
                  initial={false}
                  animate={{ opacity: showCompactTrigger ? 0 : 1 }}
                  transition={{ duration: showCompactTrigger ? 0.09 : 0.16, ease: "easeOut" }}
                  className={cn(
                    "h-full w-full min-w-0",
                    !mounted && !hasQuery && "max-sm:opacity-0"
                  )}
                >
                  <Input
                    ref={inputRef}
                    id="global-search-input"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={isHistoryOpen}
                    aria-controls={isHistoryOpen ? "search-history-listbox" : undefined}
                    aria-activedescendant={
                      isHistoryOpen && activeHistoryIndex >= 0
                        ? `search-history-option-${activeHistoryIndex}`
                        : undefined
                    }
                    autoComplete="off"
                    placeholder={
                      isHome
                        ? displayedTab === "home"
                          ? "Search library..."
                          : displayedTab === "movies"
                            ? "Search movies..."
                            : "Search shows..."
                        : "Search library..."
                    }
                    value={searchQuery}
                    onFocus={handleInputFocus}
                    onKeyDown={handleSearchKeyDown}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    tabIndex={showCompactTrigger ? -1 : 0}
                    className={cn(
                      "h-full w-full border-0 bg-transparent text-xs shadow-none focus-visible:ring-0 focus-visible:ring-offset-0",
                      splitMode ? "pl-8 pr-7" : "pl-9 pr-8",
                      showCompactTrigger && "pointer-events-none"
                    )}
                  />
                </motion.div>

                {showCompactTrigger && (
                  <button
                    type="button"
                    onClick={handleOpenSearch}
                    aria-label="Open search"
                    className="absolute inset-0 z-20 cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                )}

                <AnimatePresence initial={false}>
                  {showClearButton && (
                    <motion.button
                      key="search-clear"
                      type="button"
                      initial={{ opacity: 0, scale: 0.7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.06, ease: "easeOut" } }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleClearOrCloseSearch}
                      aria-label={hasQuery ? "Clear search" : "Close search"}
                      className={cn(
                        "absolute top-1/2 -translate-y-1/2 z-30 text-muted-foreground hover:text-foreground cursor-pointer",
                        splitMode ? "right-2" : "right-2.5"
                      )}
                    >
                      <X size={14} />
                    </motion.button>
                  )}
                </AnimatePresence>
              </motion.form>

              <AnimatePresence>
                {isHistoryOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.98 }}
                    transition={{ duration: 0.14, ease: "easeOut" }}
                    onMouseDown={(e) => e.preventDefault()}
                    className="pointer-events-auto absolute right-0 top-full z-50 mt-2 w-[min(calc(100vw-2rem),320px)] sm:w-full sm:min-w-[260px] rounded-xl border-0 bg-[var(--menu-surface)] p-1.5 backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
                  >
                    <div className="flex items-center justify-between px-2.5 py-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Recent searches
                      </span>
                      {typedQuery.trim() === "" && (
                        <button
                          type="button"
                          onClick={handleClearAllHistory}
                          className="text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded px-1 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <ul
                      id="search-history-listbox"
                      role="listbox"
                      aria-label="Search history"
                      className="max-h-[min(320px,50vh)] overflow-y-auto space-y-0.5"
                    >
                      {filteredHistory.map((item, idx) => {
                        const isActive = idx === activeHistoryIndex;
                        return (
                          <li
                            key={item}
                            id={`search-history-option-${idx}`}
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveHistoryIndex(idx)}
                            className={cn(
                              "group flex items-center gap-1 rounded-lg transition-colors",
                              isActive ? "bg-foreground/10" : "hover:bg-foreground/8"
                            )}
                          >
                            <button
                              type="button"
                              onFocus={() => {
                                setActiveHistoryIndex(idx);
                                setSearchQuery(item);
                                if (isHome && item.trim() !== "" && selectedShowId != null) {
                                  setSelectedShowId(null);
                                }
                              }}
                              onClick={() => handleSelectHistoryItem(item)}
                              className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-xs focus:outline-none cursor-pointer"
                            >
                              <History
                                size={14}
                                className="shrink-0 text-muted-foreground"
                              />
                              {renderHighlightedHistory(item)}
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveHistoryItem(item);
                              }}
                              aria-label={`Remove ${item} from search history`}
                              className="mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-70 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <motion.button
                  type="button"
                  initial={false}
                  animate={{
                    height: compactHeight ? 32 : 36,
                    paddingLeft: compactHeight ? 4 : 6,
                    paddingRight: compactHeight ? 8 : 10,
                  }}
                  transition={NAV_SPRING}
                  className={cn(
                    "inline-flex items-center rounded-full focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 cursor-pointer shrink-0 transition-colors",
                    splitMode
                      ? "border border-transparent bg-transparent hover:bg-background/40"
                      : "border border-border/50 bg-muted/60 hover:bg-muted/80"
                  )}
                  id="user-menu-trigger"
                >
                  <motion.span
                    initial={false}
                    animate={{
                      width: compactHeight ? 22 : 24,
                      height: compactHeight ? 22 : 24,
                    }}
                    transition={NAV_SPRING}
                    className="flex shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold uppercase text-foreground"
                  >
                    {initial}
                  </motion.span>
                  <motion.span
                    initial={false}
                    animate={{
                      width: showProfileName ? "auto" : 0,
                      opacity: showProfileName ? 1 : 0,
                    }}
                    transition={NAV_SPRING}
                    className="hidden sm:inline-flex items-center overflow-hidden whitespace-nowrap"
                  >
                    <span className="pl-2 pr-1 text-xs font-medium max-w-28 truncate">
                      {username}
                    </span>
                  </motion.span>
                  <ChevronDown
                    size={14}
                    className="ml-1 sm:ml-0.5 shrink-0 text-muted-foreground"
                  />
                </motion.button>
              </DropdownMenuTrigger>

            <DropdownMenuContent
              align="end"
              sideOffset={8}
              collisionPadding={12}
              className="w-56 max-w-[calc(100vw-24px)] rounded-xl border-0 bg-[var(--menu-surface)] p-1.5 backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
            >
              <DropdownMenuLabel className="px-2.5 py-2 font-normal">
                <div className="flex flex-col space-y-0.5">
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Signed in as
                  </span>
                  <span className="text-sm font-semibold truncate">{username}</span>
                </div>
              </DropdownMenuLabel>

              <DropdownMenuSeparator className="mx-1 my-1.5 bg-foreground/10" />

              <DropdownMenuItem
                asChild
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 focus:bg-foreground/8",
                  pathname === "/requests" && "bg-primary/10 text-foreground focus:bg-primary/15 focus:text-foreground"
                )}
              >
                <Link href="/requests">
                  <BookmarkPlus size={15} />
                  <span>Requests</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem
                asChild
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 focus:bg-foreground/8",
                  pathname === "/issues" && "bg-primary/10 text-foreground focus:bg-primary/15 focus:text-foreground"
                )}
              >
                <Link href="/issues">
                  <Flag size={15} />
                  <span>My Issues</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem
                asChild
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 focus:bg-foreground/8",
                  pathname === "/appearance" && "bg-primary/10 text-foreground focus:bg-primary/15 focus:text-foreground"
                )}
              >
                <Link href="/appearance">
                  <Palette size={15} />
                  <span>Appearance</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem
                asChild
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 focus:bg-foreground/8",
                  pathname === "/settings" && "bg-primary/10 text-foreground focus:bg-primary/15 focus:text-foreground"
                )}
              >
                <Link href="/settings">
                  <Settings size={15} />
                  <span>Settings</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="mx-1 my-1.5 bg-foreground/10" />

              <DropdownMenuItem
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="cursor-pointer rounded-lg px-2.5 py-2 text-destructive focus:text-destructive focus:bg-destructive/10"
                id="navbar-logout"
              >
                {isLoggingOut ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <LogOut size={15} />
                )}
                <span>{isLoggingOut ? "Logging out..." : "Log out"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </motion.div>
      </motion.div>
      </header>
    </MotionConfig>
  );
}
