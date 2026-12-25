import { ACCENT_STORAGE_KEY, accentForeground, normalizeHex } from "@/lib/accent";

export const THEME_COLORS_STORAGE_KEY = "24fps-colors";
export const DYNAMIC_BANNER_COLORS_STORAGE_KEY = "24fps-dynamic-banner-colors";

export function getStoredDynamicBannerColors(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const stored = localStorage.getItem(DYNAMIC_BANNER_COLORS_STORAGE_KEY);
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

export function storeDynamicBannerColors(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DYNAMIC_BANNER_COLORS_STORAGE_KEY, String(enabled));
  } catch {}
}

export type ThemeColorKey =
  | "accent"
  | "ring"
  | "primaryForeground"
  | "background"
  | "card"
  | "menu"
  | "border"
  | "muted"
  | "text"
  | "mutedText"
  | "destructive";

export type ThemeColors = Record<ThemeColorKey, string>;
export type CustomThemeColors = Partial<ThemeColors>;

export type ThemeColorGroup = "highlight" | "surface" | "typography" | "status";

export interface ThemeColorField {
  key: ThemeColorKey;
  label: string;
  description: string;
  group: ThemeColorGroup;
  showSwatches?: boolean;
}

export const DEFAULT_THEME_COLORS: Pick<
  ThemeColors,
  "accent" | "ring" | "background" | "card" | "menu" | "text" | "destructive"
> = {
  accent: "#a78bfa",
  ring: "#a78bfa",
  background: "#101214",
  card: "#191b1e",
  menu: "#1f2226",
  text: "#e9ebef",
  destructive: "#e24947",
};

export const THEME_COLOR_GROUPS: Array<{ id: ThemeColorGroup; label: string }> = [
  { id: "highlight", label: "Highlights & rings" },
  { id: "surface", label: "Surfaces & borders" },
  { id: "typography", label: "Text & icons" },
  { id: "status", label: "Status" },
];

export const THEME_COLOR_FIELDS: ThemeColorField[] = [
  {
    key: "accent",
    label: "Accent",
    description: "Primary buttons, active tabs, progress bars, and toggles",
    group: "highlight",
    showSwatches: true,
  },
  {
    key: "ring",
    label: "Selection & focus ring",
    description: "Selected player border, focus rings, and keyboard outlines",
    group: "highlight",
    showSwatches: true,
  },
  {
    key: "primaryForeground",
    label: "Accent button text",
    description: "Text and icons placed inside accent-colored buttons and tabs",
    group: "highlight",
  },
  {
    key: "background",
    label: "Background",
    description: "Main page canvas and hero banner fade target",
    group: "surface",
  },
  {
    key: "card",
    label: "Cards & panels",
    description: "Media cards, settings cards, and surface containers",
    group: "surface",
  },
  {
    key: "menu",
    label: "Menus & popovers",
    description: "Floating navbar pills, dropdown menus, and dialogs",
    group: "surface",
  },
  {
    key: "border",
    label: "Borders & dividers",
    description: "Card outlines, input borders, and separator lines",
    group: "surface",
  },
  {
    key: "muted",
    label: "Muted surfaces",
    description: "Inputs, pill tracks, badges, and skeleton placeholders",
    group: "surface",
  },
  {
    key: "text",
    label: "Primary text & icons",
    description: "Headings, card titles, body copy, and UI icons",
    group: "typography",
  },
  {
    key: "mutedText",
    label: "Secondary text",
    description: "Years, metadata captions, hints, and descriptions",
    group: "typography",
  },
  {
    key: "destructive",
    label: "Destructive",
    description: "Error alerts, validation messages, and log out action",
    group: "status",
  },
];

const ALL_COLOR_KEYS: ThemeColorKey[] = THEME_COLOR_FIELDS.map((f) => f.key);

const MANAGED_CSS_VARS = [
  "--primary",
  "--primary-foreground",
  "--ring",
  "--background",
  "--foreground",
  "--muted",
  "--muted-foreground",
  "--card",
  "--card-foreground",
  "--secondary",
  "--secondary-foreground",
  "--accent",
  "--accent-foreground",
  "--border",
  "--input",
  "--popover",
  "--popover-foreground",
  "--menu-surface",
  "--destructive",
  "--destructive-foreground",
] as const;

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g)
    .toString(16)
    .padStart(2, "0")}${clamp(b).toString(16).padStart(2, "0")}`;
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function resolveThemeColors(overrides: CustomThemeColors): ThemeColors {
  const accent = normalizeHex(overrides.accent ?? "") ?? DEFAULT_THEME_COLORS.accent;
  const ring = normalizeHex(overrides.ring ?? "") ?? DEFAULT_THEME_COLORS.ring;
  const background =
    normalizeHex(overrides.background ?? "") ?? DEFAULT_THEME_COLORS.background;
  const card = normalizeHex(overrides.card ?? "") ?? DEFAULT_THEME_COLORS.card;
  const menu = normalizeHex(overrides.menu ?? "") ?? DEFAULT_THEME_COLORS.menu;
  const text = normalizeHex(overrides.text ?? "") ?? DEFAULT_THEME_COLORS.text;
  const destructive =
    normalizeHex(overrides.destructive ?? "") ?? DEFAULT_THEME_COLORS.destructive;

  const autoPrimaryFg = accentForeground(accent);
  const primaryForeground =
    normalizeHex(overrides.primaryForeground ?? "") ??
    (autoPrimaryFg.startsWith("oklch(0.2") ? "#171923" : "#faf8f5");
  const border = normalizeHex(overrides.border ?? "") ?? mixHex(card, text, 0.13);
  const muted = normalizeHex(overrides.muted ?? "") ?? mixHex(background, card, 0.55);
  const mutedText =
    normalizeHex(overrides.mutedText ?? "") ?? mixHex(text, background, 0.34);

  return {
    accent,
    ring,
    primaryForeground,
    background,
    card,
    menu,
    border,
    muted,
    text,
    mutedText,
    destructive,
  };
}

export function getStoredCustomThemeColors(): CustomThemeColors {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(THEME_COLORS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        const clean: CustomThemeColors = {};
        for (const key of ALL_COLOR_KEYS) {
          const val = typeof parsed[key] === "string" ? normalizeHex(parsed[key]) : null;
          if (val) clean[key] = val;
        }
        return clean;
      }
    }
    const legacyAccent = localStorage.getItem(ACCENT_STORAGE_KEY);
    const normalized = legacyAccent ? normalizeHex(legacyAccent) : null;
    return normalized ? { accent: normalized } : {};
  } catch {
    return {};
  }
}

export function applyThemeColors(overrides: CustomThemeColors): void {
  if (typeof document === "undefined") return;
  const style = document.documentElement.style;
  document.documentElement.classList.add("dark");

  if (Object.keys(overrides).length === 0) {
    for (const cssVar of MANAGED_CSS_VARS) {
      style.removeProperty(cssVar);
    }
    return;
  }

  const c = resolveThemeColors(overrides);
  const destructiveFg = accentForeground(c.destructive);

  style.setProperty("--primary", c.accent);
  style.setProperty("--ring", c.ring);
  style.setProperty("--primary-foreground", c.primaryForeground);
  style.setProperty("--background", c.background);
  style.setProperty("--foreground", c.text);
  style.setProperty("--muted", c.muted);
  style.setProperty("--muted-foreground", c.mutedText);
  style.setProperty("--card", c.card);
  style.setProperty("--card-foreground", c.text);
  style.setProperty("--secondary", mixHex(c.card, c.text, 0.05));
  style.setProperty("--secondary-foreground", mixHex(c.text, c.card, 0.1));
  style.setProperty("--accent", mixHex(c.card, c.text, 0.08));
  style.setProperty("--accent-foreground", c.text);
  style.setProperty("--border", c.border);
  style.setProperty("--input", c.border);
  style.setProperty("--popover", c.menu);
  style.setProperty("--popover-foreground", c.text);
  style.setProperty("--menu-surface", hexToRgba(c.menu, 0.96));
  style.setProperty("--destructive", c.destructive);
  style.setProperty("--destructive-foreground", destructiveFg);
}

export function storeCustomThemeColors(overrides: CustomThemeColors): void {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(overrides).length === 0) {
      localStorage.removeItem(THEME_COLORS_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_COLORS_STORAGE_KEY, JSON.stringify(overrides));
    }
    localStorage.removeItem(ACCENT_STORAGE_KEY);
  } catch {}
}

export function resetAllThemeColors(): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(THEME_COLORS_STORAGE_KEY);
      localStorage.removeItem(ACCENT_STORAGE_KEY);
      localStorage.removeItem("24fps-theme");
    } catch {}
  }
  applyThemeColors({});
}
