"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PlayerSelector } from "@/components/player-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  Save,
  Loader2,
  Palette,
  Check,
  Plus,
  RotateCcw,
  UserCog,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  getCustomAccent,
  clearStoredAccent,
  storeAccent,
  applyAccent,
  normalizeHex,
} from "@/lib/accent";
import { RELAY_THEMES, getThemePreset, type RelayThemeId } from "@/lib/themes";
import { usernameSchema, passwordSchema } from "@/lib/auth-utils";
import { useFileStore } from "@/lib/store";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

interface SettingsClientProps {
  initialUsername: string;
  initialPlayerProtocol: string;
}

export function SettingsClient({
  initialUsername = "",
  initialPlayerProtocol,
}: SettingsClientProps) {
  const router = useRouter();
  const { theme, setTheme, hydrateTheme } = useFileStore();
  const [playerProtocol, setPlayerProtocol] = useState(initialPlayerProtocol);
  const [customTemplate, setCustomTemplate] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [customAccent, setCustomAccent] = useState<string | null>(null);
  const [customHex, setCustomHex] = useState(getThemePreset("obsidian").accent);

  const [savedUsername, setSavedUsername] = useState(initialUsername);
  const [usernameInput, setUsernameInput] = useState(initialUsername);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [isSavingUsername, setIsSavingUsername] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const activeThemePreset = getThemePreset(theme);
  const accentHex = customAccent ?? activeThemePreset.accent;

  useEffect(() => {
    let cancelled = false;
    hydrateTheme();
    Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = localStorage.getItem("relay-player-protocol");
      const savedTemplate = localStorage.getItem("relay-custom-template");
      if (saved && !initialPlayerProtocol) setPlayerProtocol(saved);
      if (savedTemplate) setCustomTemplate(savedTemplate);

      const storedAccent = getCustomAccent();
      setCustomAccent(storedAccent);
      setCustomHex(storedAccent ?? getThemePreset(useFileStore.getState().theme).accent);
    });
    return () => {
      cancelled = true;
    };
  }, [initialPlayerProtocol, hydrateTheme]);

  useEffect(() => {
    if (!initialUsername) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setSavedUsername((prev) => prev || initialUsername);
      setUsernameInput((prev) => prev ?? initialUsername);
    });
    return () => {
      cancelled = true;
    };
  }, [initialUsername]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      localStorage.setItem("relay-player-protocol", playerProtocol);
      if (customTemplate) {
        localStorage.setItem("relay-custom-template", customTemplate);
      }

      const res = await fetch("/api/auth/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerProtocol }),
      });
      if (!res.ok) {
        throw new Error("Save failed");
      }

      toast.success("Preferences saved");
      router.refresh();
    } catch {
      toast.error("Failed to save preferences");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetTheme = (nextTheme: RelayThemeId) => {
    setTheme(nextTheme);
    if (!customAccent) {
      setCustomHex(getThemePreset(nextTheme).accent);
    }
    toast.success(`Theme set to ${getThemePreset(nextTheme).label}`);
  };

  const handleSetAccent = (hex: string) => {
    const normalized = normalizeHex(hex);
    if (!normalized) {
      toast.error("Invalid hex color");
      return;
    }
    setCustomAccent(normalized);
    setCustomHex(normalized);
    applyAccent(normalized);
    storeAccent(normalized);
    toast.success("Theme accent updated");
  };

  const handleResetAccent = () => {
    clearStoredAccent();
    setCustomAccent(null);
    setCustomHex(activeThemePreset.accent);
    toast.success("Accent reset to theme default");
  };

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError(null);

    const parsed = usernameSchema.safeParse(safeUsernameInput);
    if (!parsed.success) {
      setUsernameError(parsed.error.issues[0].message);
      return;
    }

    if (parsed.data === safeSavedUsername) {
      return;
    }

    setIsSavingUsername(true);
    try {
      const res = await fetch("/api/auth/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "username",
          username: parsed.data,
        }),
      });

      const { ok, data, error } = await safeParseJson<{
        success?: boolean;
        username?: string;
      }>(res, "Failed to update username");

      if (!ok) {
        const message = cleanErrorMessage(error);
        setUsernameError(message);
        toast.error("Username update failed", { description: message });
        return;
      }

      const nextUsername = data?.username || parsed.data;
      setSavedUsername(nextUsername);
      setUsernameInput(nextUsername);
      toast.success("Username updated");
      router.refresh();
    } catch {
      const message = "Network error while updating username";
      setUsernameError(message);
      toast.error("Username update failed", { description: message });
    } finally {
      setIsSavingUsername(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError("Current password is required");
      return;
    }

    const parsedNew = passwordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
      setPasswordError(parsedNew.error.issues[0].message);
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords don't match");
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from your current password");
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await fetch("/api/auth/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "password",
          currentPassword,
          newPassword,
        }),
      });

      const { ok, error } = await safeParseJson(res, "Failed to update password");
      if (!ok) {
        const message = cleanErrorMessage(error);
        setPasswordError(message);
        toast.error("Password update failed", { description: message });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      toast.success("Password updated", {
        description: "Other signed-in sessions have been signed out.",
      });
      router.refresh();
    } catch {
      const message = "Network error while updating password";
      setPasswordError(message);
      toast.error("Password update failed", { description: message });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const safeUsernameInput = usernameInput ?? initialUsername ?? "";
  const safeSavedUsername = savedUsername ?? initialUsername ?? "";
  const trimmedUsername = safeUsernameInput.trim();
  const isUsernameUnchanged = trimmedUsername === safeSavedUsername;
  const canSubmitPassword =
    (currentPassword ?? "").length > 0 &&
    (newPassword ?? "").length > 0 &&
    (confirmNewPassword ?? "").length > 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-[84px] pb-8 md:px-6 md:pt-[88px]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5">
          <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <UserCog size={18} className="text-primary" />
              Account
            </CardTitle>
            <CardDescription>
              Update your username or password
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-6">
            <form onSubmit={handleUpdateUsername} className="space-y-2.5" noValidate>
              <label
                htmlFor="account-username"
                className="text-sm font-medium text-foreground block"
              >
                Username
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Input
                  id="account-username"
                  autoComplete="username"
                  value={safeUsernameInput}
                  onChange={(e) => {
                    setUsernameInput(e.target.value);
                    if (usernameError) setUsernameError(null);
                  }}
                  minLength={3}
                  maxLength={32}
                  disabled={isSavingUsername}
                  className="flex-1"
                />
                <Button
                  type="submit"
                  disabled={isSavingUsername || !trimmedUsername || isUsernameUnchanged}
                  className="gap-2 cursor-pointer shrink-0"
                  id="save-username"
                >
                  {isSavingUsername ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  {isSavingUsername ? "Saving..." : "Save"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                3–32 characters; letters, numbers, underscores, dots, or hyphens.
              </p>
              {usernameError && (
                <p className="text-xs text-destructive" role="alert">
                  {usernameError}
                </p>
              )}
            </form>

            <Separator className="bg-border/60" />

            <form onSubmit={handleUpdatePassword} className="space-y-4" noValidate>
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <KeyRound size={15} className="text-primary" />
                  Change password
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Verify your current password first. Other sessions will be signed out.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="current-password"
                  className="text-sm font-medium text-foreground"
                >
                  Current password
                </label>
                <div className="relative">
                  <Input
                    id="current-password"
                    type={showCurrentPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={currentPassword ?? ""}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    disabled={isSavingPassword}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="new-password"
                    className="text-sm font-medium text-foreground"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={newPassword ?? ""}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      minLength={8}
                      maxLength={100}
                      disabled={isSavingPassword}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="confirm-new-password"
                    className="text-sm font-medium text-foreground"
                  >
                    Confirm password
                  </label>
                  <div className="relative">
                    <Input
                      id="confirm-new-password"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmNewPassword ?? ""}
                      onChange={(e) => {
                        setConfirmNewPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      minLength={8}
                      maxLength={100}
                      disabled={isSavingPassword}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {passwordError && (
                <p className="text-xs text-destructive" role="alert">
                  {passwordError}
                </p>
              )}

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={isSavingPassword || !canSubmitPassword}
                  className="gap-2 cursor-pointer"
                  id="save-password"
                >
                  {isSavingPassword ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <KeyRound size={15} />
                  )}
                  {isSavingPassword ? "Updating..." : "Update password"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-7 space-y-6">
          <PlayerSelector
            value={playerProtocol}
            onChange={setPlayerProtocol}
            customTemplate={customTemplate}
            onCustomTemplateChange={setCustomTemplate}
            footerAction={
              <Button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="gap-2 cursor-pointer"
                id="save-settings"
              >
                {isSaving ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Save size={15} />
                )}
                {isSaving ? "Saving..." : "Save preferences"}
              </Button>
            }
          />

          <Card>
            <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <Palette size={18} className="text-primary" />
                Theme
              </CardTitle>
              <CardDescription>
                Choose a dark cinema palette and customize its accent color
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-5">
              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                {RELAY_THEMES.map((preset) => {
                  const active = theme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSetTheme(preset.id)}
                      aria-pressed={active}
                      className={`group flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        active
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border/60 bg-background/40 hover:border-border hover:bg-muted/40"
                      }`}
                    >
                      <div
                        className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10"
                        style={{ backgroundColor: preset.bg }}
                      >
                        <div
                          className="absolute inset-x-1.5 top-1.5 h-2.5 rounded-sm"
                          style={{ backgroundColor: preset.menu }}
                        />
                        <div
                          className="absolute bottom-1.5 left-1.5 h-5 w-5 rounded-sm"
                          style={{ backgroundColor: preset.card }}
                        />
                        <div
                          className="absolute bottom-1.5 left-8 h-5 w-6 rounded-sm"
                          style={{ backgroundColor: preset.card }}
                        />
                        <span
                          className="absolute right-2 top-2 h-1.5 w-3 rounded-full"
                          style={{ backgroundColor: preset.accent }}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground truncate">
                            {preset.label}
                          </span>
                          {active && (
                            <Check size={14} className="shrink-0 text-primary" />
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <Separator className="bg-border/60" />

              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Accent color</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Override the active theme&apos;s default accent
                    </p>
                  </div>
                  {customAccent && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleResetAccent}
                      className="gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                    >
                      <RotateCcw size={13} />
                      Reset
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {ACCENT_PRESETS.map((preset) => {
                    const active = accentHex === preset.hex;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        onClick={() => handleSetAccent(preset.hex)}
                        className={`relative h-8 w-8 rounded-full transition-all duration-200 cursor-pointer ${
                          active
                            ? "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-110"
                            : "ring-1 ring-border/60 hover:scale-110"
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        aria-label={`Set accent to ${preset.label}`}
                      >
                        {active && (
                          <Check
                            size={14}
                            className="absolute inset-0 m-auto text-white drop-shadow"
                          />
                        )}
                      </button>
                    );
                  })}

                  <label
                    className={`relative h-8 w-8 rounded-full cursor-pointer transition-all duration-200 ${
                      !ACCENT_PRESETS.some((p) => p.hex === accentHex)
                        ? "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-110"
                        : "ring-1 ring-border/60 hover:scale-110"
                    }`}
                    style={{
                      background:
                        "conic-gradient(#ef4444, #f59e0b, #22c55e, #3b82f6, #8b5cf6, #ec4899, #ef4444)",
                    }}
                    title="Custom color"
                  >
                    <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/30">
                      <Plus size={13} className="text-foreground" />
                    </span>
                    <input
                      type="color"
                      value={accentHex}
                      onChange={(e) => handleSetAccent(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      aria-label="Pick custom accent color"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-2.5">
                  <Input
                    id="custom-accent-hex"
                    aria-label="Custom accent hex color"
                    placeholder="#8b5cf6"
                    value={customHex}
                    onChange={(e) => setCustomHex(e.target.value)}
                    className="min-w-0 flex-1 max-w-xs font-mono text-sm"
                  />
                  <Button
                    type="button"
                    onClick={() => handleSetAccent(customHex)}
                    className="gap-1.5 cursor-pointer shrink-0"
                  >
                    <Check size={14} />
                    Set
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
