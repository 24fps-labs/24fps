export const THEME_STORAGE_KEY = "relay-theme";

export type RelayThemeId = "obsidian" | "midnight" | "screening" | "slate";

export interface RelayThemePreset {
  id: RelayThemeId;
  label: string;
  description: string;
  bg: string;
  card: string;
  menu: string;
  accent: string;
}

export const RELAY_THEMES: RelayThemePreset[] = [
  {
    id: "obsidian",
    label: "Obsidian",
    description: "Neutral screening room",
    bg: "#101214",
    card: "#191b1e",
    menu: "#1f2226",
    accent: "#a78bfa",
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Deep navy film archive",
    bg: "#0b131e",
    card: "#131c29",
    menu: "#192431",
    accent: "#38bdf8",
  },
  {
    id: "screening",
    label: "Screening Room",
    description: "Warm espresso & gold",
    bg: "#17110c",
    card: "#211a14",
    menu: "#2b221b",
    accent: "#e5a93c",
  },
  {
    id: "slate",
    label: "Archivist Slate",
    description: "Soft blue-slate",
    bg: "#141d25",
    card: "#1d2730",
    menu: "#242f39",
    accent: "#10b981",
  },
];

export const DEFAULT_THEME_ID: RelayThemeId = "obsidian";

export function isRelayThemeId(value: string | null | undefined): value is RelayThemeId {
  return RELAY_THEMES.some((t) => t.id === value);
}

export function getThemePreset(id: RelayThemeId): RelayThemePreset {
  return RELAY_THEMES.find((t) => t.id === id) ?? RELAY_THEMES[0];
}

export function applyTheme(id: RelayThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = id;
  document.documentElement.classList.add("dark");
}

export function getStoredTheme(): RelayThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME_ID;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isRelayThemeId(stored) ? stored : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function storeTheme(id: RelayThemeId): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}
