export const THEME_STORAGE_KEY = "24fps-theme";

export type AppThemeId = "obsidian" | "midnight" | "screening" | "slate";

export interface AppThemePreset {
  id: AppThemeId;
  label: string;
  description: string;
  bg: string;
  card: string;
  menu: string;
  accent: string;
}

export const APP_THEMES: AppThemePreset[] = [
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

export const DEFAULT_THEME_ID: AppThemeId = "obsidian";

export function isAppThemeId(value: string | null | undefined): value is AppThemeId {
  return APP_THEMES.some((t) => t.id === value);
}

export function getThemePreset(id: AppThemeId): AppThemePreset {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function applyTheme(id: AppThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = id;
  document.documentElement.classList.add("dark");
}

export function getStoredTheme(): AppThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME_ID;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isAppThemeId(stored) ? stored : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function storeTheme(id: AppThemeId): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}
