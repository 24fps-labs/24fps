"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Film,
  Flag,
  LayoutGrid,
  List,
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
import { clearLibraryCache } from "@/lib/library-cache";
import { useFileStore, type LibraryTab } from "@/lib/store";
import { RELAY_THEMES } from "@/lib/themes";
import { cn } from "@/lib/utils";

interface TopNavbarProps {
  username: string;
  initialTab?: LibraryTab;
}

const emptySubscribe = () => () => {};

function useIsMobile(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      const mq = window.matchMedia("(max-width: 639px)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    () =>
      typeof window !== "undefined"
        ? window.matchMedia("(max-width: 639px)").matches
        : false,
    () => false
  );
}

const NAV_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 34,
  mass: 0.7,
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
  const isMobile = useIsMobile();
  const leftAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [searchTrackWidth, setSearchTrackWidth] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const {
    activeTab,
    selectedShowId,
    isNavScrolled,
    theme,
    viewMode,
    searchQuery,
    setActiveTab,
    hydrateActiveTab,
    setSelectedShowId,
    setIsNavScrolled,
    setTheme,
    hydrateTheme,
    setViewMode,
    hydrateViewMode,
    setSearchQuery,
  } = useFileStore();

  useEffect(() => {
    hydrateTheme();
    hydrateViewMode();
    if (!initialTab) {
      hydrateActiveTab();
    }
  }, [hydrateTheme, hydrateViewMode, hydrateActiveTab, initialTab]);

  const isHome = pathname === "/";

  useEffect(() => {
    const el = leftAreaRef.current;
    if (!el) return;

    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      setSearchTrackWidth((prev) => (prev === next ? prev : next));
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobile, isNavScrolled, mobileSearchOpen]);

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
  const showCompactMobileTrigger = isMobile && !mobileSearchExpanded;
  const showClearButton = hasQuery || (isMobile && mobileSearchExpanded);
  const searchHeight = scrolled ? 32 : 36;
  const mobileExpandedWidth = searchTrackWidth > 0 ? searchTrackWidth : 240;
  const desktopTargetWidth = desktopSearchExpanded
    ? scrolled
      ? 320
      : 380
    : scrolled
      ? 190
      : 220;
  const desktopSearchWidth =
    searchTrackWidth > 0
      ? Math.min(desktopTargetWidth, Math.max(120, searchTrackWidth - 180))
      : desktopTargetWidth;
  const formWidth = isMobile
    ? mobileSearchExpanded
      ? mobileExpandedWidth
      : searchHeight
    : desktopSearchWidth;
  const formRadius = showCompactMobileTrigger ? searchHeight / 2 : 12;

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
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (isHome && value.trim() !== "" && selectedShowId != null) {
      setSelectedShowId(null);
    }
  };

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isHome) {
      const trimmed = searchQuery.trim();
      const params = new URLSearchParams({ tab: displayedTab });
      if (trimmed) params.set("q", trimmed);
      router.push(`/?${params.toString()}`);
    }
  };

  const handleOpenMobileSearch = () => {
    const el = leftAreaRef.current;
    if (el) {
      setSearchTrackWidth(Math.floor(el.getBoundingClientRect().width));
    }
    setMobileSearchOpen(true);
    setSearchFocused(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleClearOrCloseSearch = () => {
    setSearchQuery("");
    setMobileSearchOpen(false);
    setSearchFocused(false);
    inputRef.current?.blur();
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await clearLibraryCache();
      useFileStore.getState().clearCache();

      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Logged out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Logout failed");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const tabButtonClasses = (tab: LibraryTab) =>
    cn(
      "relative isolate inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0",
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

  return (
    <MotionConfig reducedMotion="user">
      <header className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3 sm:px-4">
        <motion.div
          initial={false}
          animate={{
            y: scrolled ? -4 : 0,
            maxWidth: scrolled ? 680 : 1080,
            paddingTop: scrolled ? 4 : 6,
            paddingBottom: scrolled ? 4 : 6,
            paddingLeft: scrolled ? 6 : 8,
            paddingRight: scrolled ? 6 : 8,
            gap: scrolled ? 6 : 12,
          }}
          transition={NAV_SPRING}
          className={cn(
            "pointer-events-auto flex w-full items-center justify-between rounded-2xl border-0 bg-[var(--menu-surface)] backdrop-blur-2xl transition-shadow duration-300",
            scrolled
              ? "[box-shadow:var(--nav-shadow-scrolled)]"
              : "[box-shadow:var(--nav-shadow-idle)]"
          )}
        >
          <div
            ref={leftAreaRef}
            className="relative flex flex-1 items-center justify-between gap-2 sm:gap-3 min-w-0"
          >
            <motion.nav
              initial={false}
              animate={
                isMobile && mobileSearchExpanded
                  ? { opacity: 0, x: -10, scale: 0.95, padding: scrolled ? 2 : 3 }
                  : { opacity: 1, x: 0, scale: 1, padding: scrolled ? 2 : 3 }
              }
              transition={SEARCH_SPRING}
              aria-hidden={isMobile && mobileSearchExpanded ? true : undefined}
              className={cn(
                "flex items-center gap-0.5 rounded-xl bg-muted/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)] shrink-0 whitespace-nowrap",
                isMobile && mobileSearchExpanded && "pointer-events-none"
              )}
              aria-label="Primary navigation"
            >
            {isHome ? (
              <>
                <motion.button
                  type="button"
                  initial={false}
                  animate={{
                    height: scrolled ? 28 : 30,
                    paddingLeft: scrolled ? 10 : 12,
                    paddingRight: scrolled ? 10 : 12,
                  }}
                  transition={NAV_SPRING}
                  onClick={() => handleSelectTab("movies")}
                  className={tabButtonClasses("movies")}
                  aria-pressed={displayedTab === "movies"}
                >
                  {tabInnerHighlight("movies")}
                  <Film size={scrolled ? 13 : 14} className="shrink-0" />
                  <span>Movies</span>
                </motion.button>
                <motion.button
                  type="button"
                  initial={false}
                  animate={{
                    height: scrolled ? 28 : 30,
                    paddingLeft: scrolled ? 10 : 12,
                    paddingRight: scrolled ? 10 : 12,
                  }}
                  transition={NAV_SPRING}
                  onClick={() => handleSelectTab("tv")}
                  className={tabButtonClasses("tv")}
                  aria-pressed={displayedTab === "tv"}
                >
                  {tabInnerHighlight("tv")}
                  <Tv size={scrolled ? 13 : 14} className="shrink-0" />
                  <span>Shows</span>
                </motion.button>
              </>
            ) : (
              <>
                <motion.div
                  initial={false}
                  animate={{ height: scrolled ? 28 : 30 }}
                  transition={NAV_SPRING}
                  className="flex"
                >
                  <Link
                    href="/?tab=movies"
                    onClick={() => handleSelectTab("movies")}
                    className={cn(tabButtonClasses("movies"), "h-full", scrolled ? "px-2.5" : "px-3")}
                  >
                    <Film size={scrolled ? 13 : 14} className="shrink-0" />
                    <span>Movies</span>
                  </Link>
                </motion.div>
                <motion.div
                  initial={false}
                  animate={{ height: scrolled ? 28 : 30 }}
                  transition={NAV_SPRING}
                  className="flex"
                >
                  <Link
                    href="/?tab=tv"
                    onClick={() => handleSelectTab("tv")}
                    className={cn(tabButtonClasses("tv"), "h-full", scrolled ? "px-2.5" : "px-3")}
                  >
                    <Tv size={scrolled ? 13 : 14} className="shrink-0" />
                    <span>Shows</span>
                  </Link>
                </motion.div>
              </>
            )}
          </motion.nav>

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
                "flex items-center min-w-0 shrink-0 overflow-hidden transition-colors",
                isMobile
                  ? "absolute right-0 top-1/2 -translate-y-1/2 z-10 origin-right"
                  : "relative",
                showCompactMobileTrigger
                  ? "border border-border/50 bg-muted/60 hover:bg-muted/80"
                  : "border border-transparent bg-muted/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.1)] focus-within:ring-1 focus-within:ring-primary/50",
                !mounted &&
                  !hasQuery &&
                  "max-sm:absolute max-sm:right-0 max-sm:top-1/2 max-sm:-translate-y-1/2 max-sm:w-9! max-sm:rounded-full!"
              )}
              role="search"
            >
              <motion.span
                initial={false}
                animate={{
                  left: showCompactMobileTrigger ? (scrolled ? 9 : 10) : 12,
                }}
                transition={SEARCH_SPRING}
                className={cn(
                  "pointer-events-none absolute top-1/2 -translate-y-1/2 z-10",
                  showCompactMobileTrigger ? "text-foreground" : "text-muted-foreground"
                )}
              >
                <Search size={scrolled ? 14 : showCompactMobileTrigger ? 16 : 15} />
              </motion.span>

              <motion.div
                initial={false}
                animate={{
                  opacity: showCompactMobileTrigger ? 0 : 1,
                }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className={cn(
                  "h-full w-full min-w-0",
                  !mounted && !hasQuery && "max-sm:opacity-0"
                )}
              >
                <Input
                  ref={inputRef}
                  id="global-search-input"
                  placeholder={
                    isHome
                      ? displayedTab === "movies"
                        ? "Search movies..."
                        : "Search shows..."
                      : "Search library..."
                  }
                  value={searchQuery}
                  onFocus={() => {
                    setSearchFocused(true);
                    if (isMobile) setMobileSearchOpen(true);
                  }}
                  onBlur={() => {
                    setSearchFocused(false);
                    if (isMobile && !searchQuery) {
                      setMobileSearchOpen(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      handleClearOrCloseSearch();
                    }
                  }}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  tabIndex={showCompactMobileTrigger ? -1 : 0}
                  className={cn(
                    "h-full w-full border-0 bg-transparent pl-9 pr-8 text-xs shadow-none focus-visible:ring-0 focus-visible:ring-offset-0",
                    showCompactMobileTrigger && "pointer-events-none"
                  )}
                />
              </motion.div>

              {showCompactMobileTrigger && (
                <button
                  type="button"
                  onClick={handleOpenMobileSearch}
                  aria-label="Open search"
                  className="absolute inset-0 z-20 cursor-pointer focus:outline-none focus-visible:ring-0"
                />
              )}

              <AnimatePresence initial={false}>
                {showClearButton && (
                  <motion.button
                    key="search-clear"
                    type="button"
                    initial={{ opacity: 0, scale: 0.7 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.7 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleClearOrCloseSearch}
                    aria-label={hasQuery ? "Clear search" : "Close search"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X size={14} />
                  </motion.button>
                )}
              </AnimatePresence>
            </motion.form>
          </div>

          <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <motion.button
                  type="button"
                  initial={false}
                  animate={{
                    height: scrolled ? 32 : 36,
                    paddingLeft: scrolled ? 4 : 6,
                    paddingRight: scrolled ? 8 : 10,
                  }}
                  transition={NAV_SPRING}
                  className="inline-flex items-center rounded-full border border-border/50 bg-muted/60 hover:bg-muted/80 focus:outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 cursor-pointer shrink-0 transition-colors"
                  id="user-menu-trigger"
                >
                  <motion.span
                    initial={false}
                    animate={{
                      width: scrolled ? 22 : 24,
                      height: scrolled ? 22 : 24,
                    }}
                    transition={NAV_SPRING}
                    className="flex shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold uppercase text-primary"
                  >
                    {initial}
                  </motion.span>
                  <motion.span
                    initial={false}
                    animate={{
                      width: scrolled ? 0 : "auto",
                      opacity: scrolled ? 0 : 1,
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
              className="w-56 max-w-[calc(100vw-24px)] rounded-xl border-0 bg-[var(--menu-surface)] p-1.5 backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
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

              <div className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm">
                <span className="flex items-center gap-2 text-popover-foreground">
                  <Palette size={15} />
                  <span>Theme</span>
                </span>
                <div
                  className="flex items-center gap-1.5"
                  role="radiogroup"
                  aria-label="Theme"
                >
                  {RELAY_THEMES.map((preset) => {
                    const active = mounted && theme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={preset.label}
                        aria-label={preset.label}
                        onClick={() => setTheme(preset.id)}
                        className={cn(
                          "h-5 w-5 rounded-full transition-transform hover:scale-110 cursor-pointer focus:outline-none",
                          active
                            ? "ring-2 ring-foreground/85 ring-offset-1 ring-offset-[var(--menu-surface)] scale-105"
                            : "ring-1 ring-white/20"
                        )}
                        style={{
                          background: `linear-gradient(135deg, ${preset.bg} 55%, ${preset.accent} 55%)`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <DropdownMenuItem
                id="view-toggle"
                onSelect={(e) => {
                  e.preventDefault();
                  setViewMode(viewMode === "grid" ? "list" : "grid");
                }}
                className="cursor-pointer justify-between rounded-lg px-2.5 py-2 focus:bg-foreground/8"
              >
                <span className="flex items-center gap-2">
                  {viewMode === "grid" ? <LayoutGrid size={15} /> : <List size={15} />}
                  <span>View</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {viewMode === "grid" ? "Grid" : "List"}
                </span>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="mx-1 my-1.5 bg-foreground/10" />

              <DropdownMenuItem
                asChild
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-2 focus:bg-foreground/8",
                  pathname === "/requests" && "bg-primary/10 text-primary focus:bg-primary/15 focus:text-primary"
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
                  pathname === "/issues" && "bg-primary/10 text-primary focus:bg-primary/15 focus:text-primary"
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
                  pathname === "/settings" && "bg-primary/10 text-primary focus:bg-primary/15 focus:text-primary"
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
      </header>
    </MotionConfig>
  );
}
