import { create } from "zustand";
import { clearLibraryCache } from "@/lib/library-cache";
import { clearSearchHistory } from "@/lib/search-history";
import {
  getStoredDynamicBannerColors,
  storeDynamicBannerColors,
} from "@/lib/themes";

const LEGACY_CONTINUE_WATCHING_COLLAPSED_KEY = "24fps-continue-watching-collapsed";
const PLAYER_PROTOCOL_STORAGE_KEY = "24fps-player-protocol";
const CUSTOM_TEMPLATE_STORAGE_KEY = "24fps-custom-template";
const ACTIVE_TAB_KEY = "webdoma_activeTab";

export type LibraryTab = "home" | "movies" | "tv";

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
  searchQuery: string;
  dynamicBannerColors: boolean;
  setActiveTab: (tab: LibraryTab) => void;
  hydrateActiveTab: () => void;
  setSelectedShowId: (id: number | null) => void;
  setIsNavScrolled: (scrolled: boolean) => void;
  setSearchQuery: (query: string) => void;
  setDynamicBannerColors: (enabled: boolean) => void;
  hydrateDynamicBannerColors: () => void;
  clearCache: () => void;
}

export const useFileStore = create<UiStoreState>((set, get) => ({
  activeTab: "home",
  selectedShowId: null,
  isNavScrolled: false,
  searchQuery: "",
  dynamicBannerColors: true,

  setActiveTab: (tab) => {
    writeSessionValue(ACTIVE_TAB_KEY, tab);
    set({ activeTab: tab });
  },
  hydrateActiveTab: () => {
    if (typeof window === "undefined") return;
    try {
      const saved = sessionStorage.getItem(ACTIVE_TAB_KEY);
      if (
        (saved === "home" || saved === "movies" || saved === "tv") &&
        get().activeTab !== saved
      ) {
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
  setSearchQuery: (query) => set({ searchQuery: query }),
  setDynamicBannerColors: (enabled) => {
    storeDynamicBannerColors(enabled);
    set({ dynamicBannerColors: enabled });
  },
  hydrateDynamicBannerColors: () => {
    const stored = getStoredDynamicBannerColors();
    if (get().dynamicBannerColors !== stored) {
      set({ dynamicBannerColors: stored });
    }
  },
  clearCache: () => set({ searchQuery: "", selectedShowId: null, isNavScrolled: false }),
}));

export async function clearPersistedUserData(): Promise<void> {
  await clearLibraryCache();
  clearSearchHistory();

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LEGACY_CONTINUE_WATCHING_COLLAPSED_KEY);
      localStorage.removeItem(PLAYER_PROTOCOL_STORAGE_KEY);
      localStorage.removeItem(CUSTOM_TEMPLATE_STORAGE_KEY);
    } catch {}

    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith("webdoma_")) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        sessionStorage.removeItem(key);
      }
    } catch {}
  }

  useFileStore.setState({
    activeTab: "home",
    searchQuery: "",
    selectedShowId: null,
    isNavScrolled: false,
  });
}
