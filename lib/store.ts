import { create } from "zustand";

const CONTINUE_WATCHING_COLLAPSED_KEY = "relay-continue-watching-collapsed";
const VIEW_MODE_KEY = "relay-view-mode";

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
  } catch {
    // ignore storage errors
  }
}

interface UiStoreState {
  viewMode: "grid" | "list";
  searchQuery: string;
  continueWatchingCollapsed: boolean;
  setViewMode: (mode: "grid" | "list") => void;
  hydrateViewMode: () => void;
  setSearchQuery: (query: string) => void;
  setContinueWatchingCollapsed: (collapsed: boolean) => void;
  hydrateContinueWatchingCollapsed: () => void;
  clearCache: () => void;
}

export const useFileStore = create<UiStoreState>((set, get) => ({
  viewMode: "grid",
  searchQuery: "",
  continueWatchingCollapsed: false,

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
    } catch {
      // ignore storage errors
    }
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
  clearCache: () => set({ searchQuery: "" }),
}));
