import { create } from "zustand";
import {
  DEFAULT_THEME_ID,
  applyTheme,
  getStoredTheme,
  storeTheme,
  type RelayThemeId,
} from "@/lib/themes";

const CONTINUE_WATCHING_COLLAPSED_KEY = "relay-continue-watching-collapsed";
const VIEW_MODE_KEY = "relay-view-mode";
const ACTIVE_TAB_KEY = "webdoma_activeTab";

export type LibraryTab = "movies" | "tv";

function readBooleanFlag(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function writeStorageValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function writeSessionValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(key, value);
  } catch {}
}

interface UiStoreState {
  activeTab: LibraryTab;
  selectedShowId: number | null;
  isNavScrolled: boolean;
  theme: RelayThemeId;
  viewMode: "grid" | "list";
  searchQuery: string;
  continueWatchingCollapsed: boolean;
  setActiveTab: (tab: LibraryTab) => void;
  hydrateActiveTab: () => void;
  setSelectedShowId: (id: number | null) => void;
  setIsNavScrolled: (scrolled: boolean) => void;
  setTheme: (theme: RelayThemeId) => void;
  hydrateTheme: () => void;
  setViewMode: (mode: "grid" | "list") => void;
  hydrateViewMode: () => void;
  setSearchQuery: (query: string) => void;
  setContinueWatchingCollapsed: (collapsed: boolean) => void;
  hydrateContinueWatchingCollapsed: () => void;
  clearCache: () => void;
}

export const useFileStore = create<UiStoreState>((set, get) => ({
  activeTab: "movies",
  selectedShowId: null,
  isNavScrolled: false,
  theme: DEFAULT_THEME_ID,
  viewMode: "grid",
  searchQuery: "",
  continueWatchingCollapsed: false,

  setActiveTab: (tab) => {
    writeSessionValue(ACTIVE_TAB_KEY, tab);
    set({ activeTab: tab });
  },
  hydrateActiveTab: () => {
    if (typeof window === "undefined") return;
    try {
      const saved = sessionStorage.getItem(ACTIVE_TAB_KEY);
      if ((saved === "movies" || saved === "tv") && get().activeTab !== saved) {
        set({ activeTab: saved });
      }
    } catch {}
  },
  setSelectedShowId: (id) => set({ selectedShowId: id }),
  setIsNavScrolled: (scrolled) => {
    if (get().isNavScrolled !== scrolled) {
      set({ isNavScrolled: scrolled });
    }
  },
  setTheme: (theme) => {
    storeTheme(theme);
    applyTheme(theme);
    set({ theme });
  },
  hydrateTheme: () => {
    const stored = getStoredTheme();
    applyTheme(stored);
    if (get().theme !== stored) {
      set({ theme: stored });
    }
  },
  setViewMode: (mode) => {
    writeStorageValue(VIEW_MODE_KEY, mode);
    set({ viewMode: mode });
  },
  hydrateViewMode: () => {
    if (typeof window === "undefined") return;
    try {
      const stored = localStorage.getItem(VIEW_MODE_KEY);
      if ((stored === "grid" || stored === "list") && get().viewMode !== stored) {
        set({ viewMode: stored });
      }
    } catch {}
  },
  setSearchQuery: (query) => set({ searchQuery: query }),
  setContinueWatchingCollapsed: (collapsed) => {
    writeStorageValue(CONTINUE_WATCHING_COLLAPSED_KEY, String(collapsed));
    set({ continueWatchingCollapsed: collapsed });
  },
  hydrateContinueWatchingCollapsed: () => {
    const stored = readBooleanFlag(CONTINUE_WATCHING_COLLAPSED_KEY);
    if (get().continueWatchingCollapsed !== stored) {
      set({ continueWatchingCollapsed: stored });
    }
  },
  clearCache: () => set({ searchQuery: "", selectedShowId: null, isNavScrolled: false }),
}));
