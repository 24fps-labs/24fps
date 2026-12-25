"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  Film,
  LogOut,
  Palette,
  Play,
  RotateCcw,
  Search,
  Settings,
  Tv,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ACCENT_PRESETS, normalizeHex } from "@/lib/accent";
import {
  DEFAULT_THEME_COLORS,
  THEME_COLOR_FIELDS,
  THEME_COLOR_GROUPS,
  applyThemeColors,
  getStoredCustomThemeColors,
  resetAllThemeColors,
  resolveThemeColors,
  storeCustomThemeColors,
  type CustomThemeColors,
  type ThemeColorKey,
  type ThemeColors,
} from "@/lib/themes";
import { useFileStore } from "@/lib/store";

export function AppearanceClient() {
  const dynamicBannerColors = useFileStore((s) => s.dynamicBannerColors);
  const hydrateDynamicBannerColors = useFileStore((s) => s.hydrateDynamicBannerColors);
  const [customColors, setCustomColors] = useState<CustomThemeColors>({});
  const [hexDrafts, setHexDrafts] = useState<ThemeColors>(() =>
    resolveThemeColors({})
  );
  const rafRef = useRef<number | null>(null);
  const storeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingColorsRef = useRef<CustomThemeColors | null>(null);

  const flushPendingColors = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (storeTimerRef.current !== null) {
      clearTimeout(storeTimerRef.current);
      storeTimerRef.current = null;
    }
    if (pendingColorsRef.current) {
      const latest = pendingColorsRef.current;
      pendingColorsRef.current = null;
      applyThemeColors(latest);
      storeCustomThemeColors(latest);
    }
  }, []);

  const scheduleApplyAndStore = useCallback((next: CustomThemeColors) => {
    pendingColorsRef.current = next;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (pendingColorsRef.current) {
          applyThemeColors(pendingColorsRef.current);
        }
      });
    }
    if (storeTimerRef.current !== null) {
      clearTimeout(storeTimerRef.current);
    }
    storeTimerRef.current = setTimeout(() => {
      storeTimerRef.current = null;
      if (pendingColorsRef.current) {
        const latest = pendingColorsRef.current;
        pendingColorsRef.current = null;
        storeCustomThemeColors(latest);
      }
    }, 120);
  }, []);

  useEffect(() => {
    return () => {
      flushPendingColors();
    };
  }, [flushPendingColors]);

  useEffect(() => {
    let cancelled = false;
    hydrateDynamicBannerColors();
    Promise.resolve().then(() => {
      if (cancelled) return;
      const stored = getStoredCustomThemeColors();
      setCustomColors(stored);
      setHexDrafts(resolveThemeColors(stored));
      if (Object.keys(stored).length > 0) {
        applyThemeColors(stored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrateDynamicBannerColors]);

  const resolved = resolveThemeColors(customColors);
  const hasCustomColors = Object.keys(customColors).length > 0;

  const commitColor = (key: ThemeColorKey, rawHex: string, showError = false) => {
    const normalized = normalizeHex(rawHex);
    if (!normalized) {
      if (showError) toast.error("Invalid hex color");
      return;
    }

    const next: CustomThemeColors = { ...customColors };
    const defaultValue = (DEFAULT_THEME_COLORS as Partial<ThemeColors>)[key];
    if (defaultValue && normalized === defaultValue) {
      delete next[key];
    } else {
      next[key] = normalized;
    }

    setCustomColors(next);
    setHexDrafts(resolveThemeColors(next));
    scheduleApplyAndStore(next);
  };

  const handleHexDraftChange = (key: ThemeColorKey, value: string) => {
    setHexDrafts((prev) => ({ ...prev, [key]: value }));
    const cleaned = value.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
      commitColor(key, cleaned);
    }
  };

  const handleResetSingle = (key: ThemeColorKey) => {
    flushPendingColors();
    const next: CustomThemeColors = { ...customColors };
    delete next[key];
    setCustomColors(next);
    setHexDrafts(resolveThemeColors(next));
    applyThemeColors(next);
    storeCustomThemeColors(next);
  };

  const handleResetAll = () => {
    flushPendingColors();
    resetAllThemeColors();
    setCustomColors({});
    setHexDrafts(resolveThemeColors({}));
    toast.success("All colors reset to defaults");
  };

  const previewRingShadow = `0 0 0 2px ${resolved.ring}99`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-[84px] pb-10 md:px-6 md:pt-[88px]">
      <div className="flex items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5 text-foreground">
          <Palette size={22} className="text-foreground" />
          Appearance
        </h1>

        {hasCustomColors && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetAll}
            className="gap-1.5 cursor-pointer shrink-0"
          >
            <RotateCcw size={14} />
            Reset all
          </Button>
        )}
      </div>

      {dynamicBannerColors && (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/70 px-4 py-3 text-xs text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">Match banner colors</strong>{" "}
            is turned on — Movies and Shows temporarily tint from the active hero banner. These colors always apply on all other pages.
          </span>
          <Link
            href="/settings"
            className="font-medium text-foreground underline underline-offset-4 shrink-0 hover:opacity-80"
          >
            Toggle in Settings
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {THEME_COLOR_GROUPS.map((group) => {
            const fields = THEME_COLOR_FIELDS.filter((f) => f.group === group.id);
            return (
              <Card key={group.id}>
                <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
                  <CardTitle className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0 space-y-2.5">
                  {fields.map((field) => {
                    const isCustomized = Boolean(customColors[field.key]);
                    const activeHex = resolved[field.key];

                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-2.5 rounded-xl border border-border/50 bg-background/40 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <label
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-white/15 cursor-pointer transition-transform hover:scale-105"
                            style={{ backgroundColor: activeHex }}
                            title={`Pick ${field.label.toLowerCase()} color`}
                          >
                            <input
                              type="color"
                              value={activeHex}
                              onChange={(e) => commitColor(field.key, e.target.value)}
                              aria-label={`Pick ${field.label.toLowerCase()} color`}
                              className="absolute inset-0 opacity-0 cursor-pointer"
                            />
                          </label>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-foreground truncate">
                                {field.label}
                              </span>
                              {!isCustomized &&
                                !(field.key in DEFAULT_THEME_COLORS) && (
                                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shrink-0">
                                    Auto
                                  </span>
                                )}
                            </div>
                            <span className="text-xs text-muted-foreground block truncate">
                              {field.description}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Input
                              id={`color-${field.key}`}
                              aria-label={`${field.label} hex color`}
                              value={hexDrafts[field.key]}
                              onChange={(e) =>
                                handleHexDraftChange(field.key, e.target.value)
                              }
                              onBlur={() => {
                                const normalized = normalizeHex(hexDrafts[field.key]);
                                if (normalized) {
                                  commitColor(field.key, normalized);
                                } else {
                                  setHexDrafts((prev) => ({
                                    ...prev,
                                    [field.key]: activeHex,
                                  }));
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitColor(field.key, hexDrafts[field.key], true);
                                }
                              }}
                              className="h-8 w-[92px] font-mono text-xs px-2.5"
                            />
                            {isCustomized && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handleResetSingle(field.key)}
                                aria-label={`Reset ${field.label.toLowerCase()} color`}
                                title={`Reset ${field.label.toLowerCase()} to default`}
                                className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <RotateCcw size={13} />
                              </Button>
                            )}
                          </div>
                        </div>

                        {field.showSwatches && (
                          <div className="flex flex-wrap items-center gap-2 pl-12 pt-0.5">
                            {ACCENT_PRESETS.map((preset) => {
                              const active = activeHex === preset.hex;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  title={preset.label}
                                  onClick={() => commitColor(field.key, preset.hex)}
                                  className={`relative h-6 w-6 rounded-full transition-all duration-200 cursor-pointer ${
                                    active
                                      ? "ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110"
                                      : "ring-1 ring-border/60 hover:scale-110"
                                  }`}
                                  style={{ backgroundColor: preset.hex }}
                                  aria-label={`Set ${field.label.toLowerCase()} to ${preset.label}`}
                                >
                                  {active && (
                                    <Check
                                      size={12}
                                      className="absolute inset-0 m-auto text-white drop-shadow"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-[88px]">
          <Card>
            <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
              <CardTitle className="text-base font-semibold">Live preview</CardTitle>
              <CardDescription>
                Updates immediately as you adjust any color
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
              <div
                aria-label="Live site color preview"
                className="overflow-hidden rounded-2xl border"
                style={{
                  backgroundColor: resolved.background,
                  borderColor: resolved.border,
                }}
              >
                <div
                  className="relative h-44 w-full overflow-hidden p-3 flex flex-col justify-between"
                  style={{
                    backgroundImage: `radial-gradient(circle at 75% 25%, ${resolved.accent}55 0%, ${resolved.card} 55%, ${resolved.background} 100%)`,
                  }}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28"
                    style={{
                      backgroundImage: `linear-gradient(to top, ${resolved.background} 0%, transparent 100%)`,
                    }}
                  />

                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <div
                      className="inline-flex items-center gap-0.5 rounded-xl p-1"
                      style={{
                        backgroundColor: resolved.menu,
                        boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
                      }}
                    >
                      <span
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold"
                        style={{
                          backgroundColor: resolved.accent,
                          color: resolved.primaryForeground,
                        }}
                      >
                        <Film size={10} />
                        Movies
                      </span>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium"
                        style={{ color: resolved.mutedText }}
                      >
                        <Tv size={10} />
                        Shows
                      </span>
                    </div>

                    <div
                      className="inline-flex items-center gap-1.5 rounded-xl px-1.5 py-1"
                      style={{
                        backgroundColor: resolved.menu,
                        boxShadow: "0 4px 14px rgba(0,0,0,0.35)",
                      }}
                    >
                      <Search size={11} style={{ color: resolved.text }} />
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold"
                        style={{
                          backgroundColor: `${resolved.accent}33`,
                          color: resolved.text,
                        }}
                      >
                        S
                      </span>
                      <ChevronDown size={10} style={{ color: resolved.mutedText }} />
                    </div>
                  </div>

                  <div className="relative z-10 space-y-1.5 max-w-[78%]">
                    <p
                      className="text-base font-display font-bold leading-tight"
                      style={{ color: resolved.text }}
                    >
                      Featured Title
                    </p>
                    <p
                      className="text-[10px] leading-snug line-clamp-2"
                      style={{ color: resolved.mutedText }}
                    >
                      Hero banner typography and accent controls blend into your background.
                    </p>
                    <div className="pt-0.5">
                      <span
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-semibold"
                        style={{
                          backgroundColor: resolved.accent,
                          color: resolved.primaryForeground,
                        }}
                      >
                        <Play size={9} className="fill-current" />
                        Watch
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3 space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { title: "Blade Runner", year: "1982", progress: 62, selected: true },
                      { title: "Stalker", year: "1979", progress: 0, selected: false },
                      { title: "Arrival", year: "2016", progress: 100, selected: false },
                    ].map((movie) => (
                      <div
                        key={movie.title}
                        className="overflow-hidden rounded-lg border"
                        style={{
                          backgroundColor: resolved.card,
                          borderColor: movie.selected ? resolved.ring : resolved.border,
                          boxShadow: movie.selected ? previewRingShadow : undefined,
                        }}
                      >
                        <div
                          className="relative aspect-2/3 w-full"
                          style={{
                            backgroundImage: `linear-gradient(155deg, ${resolved.muted} 0%, ${resolved.card} 100%)`,
                          }}
                        >
                          <div className="absolute inset-x-0 bottom-0 p-1.5 space-y-0.5">
                            <p
                              className="text-[9px] font-semibold truncate"
                              style={{ color: resolved.text }}
                            >
                              {movie.title}
                            </p>
                            <p
                              className="text-[8px] tabular-nums"
                              style={{ color: resolved.mutedText }}
                            >
                              {movie.year}
                            </p>
                          </div>
                          {movie.progress > 0 && (
                            <div
                              className="absolute inset-x-0 bottom-0 h-0.5"
                              style={{ backgroundColor: `${resolved.text}22` }}
                            >
                              <div
                                className="h-full"
                                style={{
                                  width: `${movie.progress}%`,
                                  backgroundColor: resolved.accent,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className="rounded-xl border p-2 space-y-1.5"
                      style={{
                        backgroundColor: resolved.menu,
                        borderColor: resolved.border,
                      }}
                    >
                      <p
                        className="text-[8px] uppercase tracking-wider px-1"
                        style={{ color: resolved.mutedText }}
                      >
                        Menu preview
                      </p>
                      <div
                        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[10px]"
                        style={{ color: resolved.text }}
                      >
                        <Settings size={10} />
                        <span>Settings</span>
                      </div>
                      <div
                        className="h-px mx-1"
                        style={{ backgroundColor: resolved.border }}
                      />
                      <div
                        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[10px] font-medium"
                        style={{ color: resolved.destructive }}
                      >
                        <LogOut size={10} />
                        <span>Log out</span>
                      </div>
                    </div>

                    <div className="space-y-2 flex flex-col justify-between">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div
                          className="rounded-lg border px-2 py-1.5"
                          style={{
                            backgroundColor: `${resolved.accent}1a`,
                            borderColor: resolved.ring,
                            boxShadow: previewRingShadow,
                          }}
                        >
                          <p
                            className="text-[9px] font-semibold"
                            style={{ color: resolved.text }}
                          >
                            MPV
                          </p>
                          <p
                            className="text-[8px]"
                            style={{ color: resolved.mutedText }}
                          >
                            Selected
                          </p>
                        </div>
                        <div
                          className="rounded-lg border px-2 py-1.5"
                          style={{
                            backgroundColor: resolved.card,
                            borderColor: resolved.border,
                          }}
                        >
                          <p
                            className="text-[9px] font-semibold"
                            style={{ color: resolved.text }}
                          >
                            VLC
                          </p>
                          <p
                            className="text-[8px]"
                            style={{ color: resolved.mutedText }}
                          >
                            Desktop
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 rounded-lg border px-2 py-1.5"
                        style={{
                          backgroundColor: resolved.muted,
                          borderColor: resolved.border,
                        }}
                      >
                        <Search size={10} style={{ color: resolved.mutedText }} />
                        <span
                          className="text-[9px]"
                          style={{ color: resolved.mutedText }}
                        >
                          Search library...
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
