"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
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
  UserCog,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  Check,
  Terminal,
} from "lucide-react";
import { usernameSchema, passwordSchema } from "@/lib/auth-utils";
import { useFileStore } from "@/lib/store";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

interface SettingsClientProps {
  initialUsername: string;
  initialPlayerProtocol: string;
  daemonKey: string;
}

export function SettingsClient({
  initialUsername = "",
  initialPlayerProtocol,
  daemonKey,
}: SettingsClientProps) {
  const router = useRouter();
  const {
    dynamicBannerColors,
    setDynamicBannerColors,
    hydrateDynamicBannerColors,
  } = useFileStore();
  const [playerProtocol, setPlayerProtocol] = useState(initialPlayerProtocol);
  const [customTemplate, setCustomTemplate] = useState("");
  const [isSaving, setIsSaving] = useState(false);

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

  const [showDaemonKey, setShowDaemonKey] = useState(false);
  const [daemonKeyCopied, setDaemonKeyCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    hydrateDynamicBannerColors();
    Promise.resolve().then(() => {
      if (cancelled) return;
      const saved = localStorage.getItem("24fps-player-protocol");
      const savedTemplate = localStorage.getItem("24fps-custom-template");
      if (saved && !initialPlayerProtocol) setPlayerProtocol(saved);
      if (savedTemplate) setCustomTemplate(savedTemplate);
    });
    return () => {
      cancelled = true;
    };
  }, [initialPlayerProtocol, hydrateDynamicBannerColors]);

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
      localStorage.setItem("24fps-player-protocol", playerProtocol);
      if (customTemplate.trim()) {
        localStorage.setItem("24fps-custom-template", customTemplate);
      } else {
        localStorage.removeItem("24fps-custom-template");
      }

      const res = await fetch("/api/auth/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerProtocol }),
      });
      const { ok, error } = await safeParseJson(res, "Failed to save preferences");
      if (!ok) {
        toast.error("Failed to save preferences", {
          description: cleanErrorMessage(error),
        });
        return;
      }

      toast.success("Preferences saved");
      router.refresh();
    } catch {
      toast.error("Failed to save preferences");
    } finally {
      setIsSaving(false);
    }
  };

  const trimmedUsername = usernameInput.trim();
  const isUsernameUnchanged = trimmedUsername === savedUsername;
  const canSubmitPassword =
    currentPassword.length > 0 &&
    newPassword.length > 0 &&
    confirmNewPassword.length > 0;

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError(null);

    const parsed = usernameSchema.safeParse(usernameInput);
    if (!parsed.success) {
      setUsernameError(parsed.error.issues[0].message);
      return;
    }

    if (parsed.data === savedUsername) {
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
        description: "Other sessions were signed out and your daemon key was rotated.",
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

  const handleCopyDaemonKey = async () => {
    try {
      await navigator.clipboard.writeText(daemonKey);
      setDaemonKeyCopied(true);
      toast.success("Daemon key copied");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setDaemonKeyCopied(false), 2000);
    } catch {
      toast.error("Failed to copy daemon key");
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-[84px] pb-8 md:px-6 md:pt-[88px]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5">
          <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <UserCog size={18} className="text-foreground" />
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
                  value={usernameInput}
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
                  <KeyRound size={15} className="text-foreground" />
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
                <Palette size={18} className="text-foreground" />
                Appearance
              </CardTitle>
              <CardDescription>
                Automatic banner color matching — saved on this device
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border/50 bg-background/40 px-3.5 py-3">
                <div className="min-w-0">
                  <label
                    htmlFor="dynamic-banner-colors-toggle"
                    className="text-sm font-semibold text-foreground block cursor-pointer"
                  >
                    Match banner colors
                  </label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Temporarily tint Movies and Shows from the active hero banner
                  </p>
                </div>

                <button
                  id="dynamic-banner-colors-toggle"
                  type="button"
                  role="switch"
                  aria-checked={dynamicBannerColors}
                  onClick={() => {
                    const next = !dynamicBannerColors;
                    setDynamicBannerColors(next);
                    toast.success(
                      next
                        ? "Banner color matching enabled"
                        : "Banner color matching disabled"
                    );
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
                    dynamicBannerColors ? "bg-primary" : "bg-muted border border-border/70"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                      dynamicBannerColors ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <Terminal size={18} className="text-foreground" />
                Local Daemon Key
              </CardTitle>
              <CardDescription>
                Bearer token for Aemond progress sync and next-episode playback
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Input
                    id="daemon-key"
                    readOnly
                    type={showDaemonKey ? "text" : "password"}
                    value={daemonKey}
                    aria-label="Local daemon key"
                    className="font-mono text-xs pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDaemonKey((prev) => !prev)}
                    aria-label={showDaemonKey ? "Hide daemon key" : "Show daemon key"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showDaemonKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <motion.div whileTap={{ scale: 0.94 }}>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleCopyDaemonKey}
                    aria-label="Copy daemon key"
                    className="shrink-0 cursor-pointer"
                    id="copy-daemon-key"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={daemonKeyCopied ? "check" : "copy"}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.14 }}
                        className="inline-flex"
                      >
                        {daemonKeyCopied ? <Check size={14} /> : <Copy size={14} />}
                      </motion.span>
                    </AnimatePresence>
                  </Button>
                </motion.div>
              </div>
              <p className="text-xs text-muted-foreground">
                Set as <code className="text-foreground">DAEMON_KEY</code> in Aemond <code className="text-foreground">.env</code>. Updating your password rotates this key.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
