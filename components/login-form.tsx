"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { z } from "zod";
import { toast } from "sonner";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Loader2, LogIn, UserPlus, Eye, EyeOff, KeyRound } from "lucide-react";
import appIcon from "@/app/icon.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { passwordSchema, sanitizeRedirectPath, usernameSchema } from "@/lib/auth-utils";
import { cn, safeParseJson } from "@/lib/utils";

const MODE_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 34,
  mass: 0.7,
};

const AUTH_INPUT_CLASS =
  "h-11 rounded-xl border border-transparent bg-muted/70 px-3.5 text-sm shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)] placeholder:text-muted-foreground/65 transition-all focus-visible:border-ring/40 focus-visible:bg-muted/90 focus-visible:ring-1 focus-visible:ring-ring/70 focus-visible:ring-offset-0";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

const registerSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    inviteKey: z.string().trim().min(1, "Invite key is required"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

interface LoginFormProps {
  onSuccess?: () => void;
}

export function LoginForm({ onSuccess }: LoginFormProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [regInviteKey, setRegInviteKey] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const formPayload =
        authMode === "login"
          ? { username: loginUsername, password: loginPassword }
          : {
              username: regUsername,
              password: regPassword,
              confirmPassword: regConfirmPassword,
              inviteKey: regInviteKey,
            };

      const schema = authMode === "login" ? loginSchema : registerSchema;
      const parsed = schema.safeParse(formPayload);
      if (!parsed.success) {
        setError(parsed.error.issues[0].message);
        setIsLoading(false);
        return;
      }

      const apiBody =
        authMode === "login"
          ? { username: loginUsername.trim(), password: loginPassword }
          : {
              username: regUsername.trim(),
              password: regPassword,
              inviteKey: regInviteKey.trim(),
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apiBody),
      });

      const { ok, error: apiErr } = await safeParseJson(
        res,
        authMode === "login" ? "Login failed" : "Registration failed"
      );

      if (!ok) {
        setError(apiErr || (authMode === "login" ? "Login failed" : "Registration failed"));
        return;
      }

      toast.success(
        authMode === "login" ? "Logged in successfully" : "Account created successfully"
      );
      if (onSuccess) {
        onSuccess();
      } else {
        const destination = sanitizeRedirectPath(searchParams.get("redirect"));
        router.push(destination);
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[420px] flex flex-col items-center"
      >
        <div className="relative mb-7 sm:mb-8 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-24 w-36 rounded-full bg-primary/14 blur-2xl"
          />
          <Image
            src={appIcon}
            alt="24fps"
            width={945}
            height={834}
            priority
            draggable={false}
            className="relative w-20 sm:w-[92px] h-auto select-none drop-shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
          />
        </div>

        <div className="relative w-full overflow-hidden rounded-2xl border-0 bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-primary/40 to-transparent"
          />

          <div className="px-6 pt-7 pb-5 text-center sm:px-7">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={authMode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="space-y-1.5"
              >
                <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
                  {authMode === "login" ? "Welcome back" : "Redeem invite key"}
                </h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {authMode === "login"
                    ? "Sign in to browse and stream your curated library"
                    : "Create your account using a one-time invite key"}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="px-6 pb-7 sm:px-7">
            <Tabs
              value={authMode}
              onValueChange={(v) => {
                setAuthMode(v as "login" | "register");
                setError(null);
              }}
            >
              <TabsList className="grid h-10 w-full grid-cols-2 gap-1 rounded-xl bg-muted/80 p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.22)] mb-5">
                <TabsTrigger
                  value="login"
                  className={cn(
                    "relative isolate gap-1.5 rounded-lg text-xs font-semibold transition-colors data-[state=active]:bg-transparent data-[state=active]:shadow-none",
                    authMode === "login"
                      ? "text-primary-foreground data-[state=active]:text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                  )}
                >
                  {authMode === "login" && (
                    <motion.span
                      layoutId="auth-mode-pill"
                      transition={MODE_SPRING}
                      className="absolute inset-0 -z-10 rounded-lg bg-primary shadow-sm"
                    />
                  )}
                  <LogIn size={13} className="shrink-0" />
                  <span>Log In</span>
                </TabsTrigger>
                <TabsTrigger
                  value="register"
                  className={cn(
                    "relative isolate gap-1.5 rounded-lg text-xs font-semibold transition-colors data-[state=active]:bg-transparent data-[state=active]:shadow-none",
                    authMode === "register"
                      ? "text-primary-foreground data-[state=active]:text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                  )}
                >
                  {authMode === "register" && (
                    <motion.span
                      layoutId="auth-mode-pill"
                      transition={MODE_SPRING}
                      className="absolute inset-0 -z-10 rounded-lg bg-primary shadow-sm"
                    />
                  )}
                  <UserPlus size={13} className="shrink-0" />
                  <span>Sign Up</span>
                </TabsTrigger>
              </TabsList>

              <form onSubmit={handleSubmit}>
                <TabsContent value="login" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="space-y-4"
                  >
                    <div className="space-y-2">
                      <label htmlFor="login-username" className="text-xs font-medium text-foreground/90">
                        Username
                      </label>
                      <Input
                        id="login-username"
                        type="text"
                        placeholder="yourusername"
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        disabled={isLoading}
                        autoComplete="username"
                        className={AUTH_INPUT_CLASS}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="login-password" className="text-xs font-medium text-foreground/90">
                        Password
                      </label>
                      <div className="relative">
                        <Input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          placeholder="**********"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete="current-password"
                          className={cn(AUTH_INPUT_CLASS, "pr-10")}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 top-1/2 cursor-pointer -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus:outline-hidden"
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </TabsContent>

                <TabsContent value="register" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="space-y-4"
                  >
                    <div className="space-y-2">
                      <label htmlFor="reg-invite-key" className="text-xs font-medium text-foreground/90 flex items-center gap-1.5">
                        <KeyRound size={13} className="text-primary" />
                        Invite Key
                      </label>
                      <Input
                        id="reg-invite-key"
                        type="text"
                        placeholder="Enter your one-time invite key"
                        value={regInviteKey}
                        onChange={(e) => setRegInviteKey(e.target.value)}
                        disabled={isLoading}
                        autoComplete="off"
                        className={AUTH_INPUT_CLASS}
                        required
                      />
                      <p className="text-xs text-muted-foreground">
                        Provided by an administrator. Valid for one account only.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="reg-username" className="text-xs font-medium text-foreground/90">
                        Username
                      </label>
                      <Input
                        id="reg-username"
                        type="text"
                        placeholder="yourusername"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        disabled={isLoading}
                        autoComplete="username"
                        className={AUTH_INPUT_CLASS}
                        required
                        minLength={3}
                        maxLength={32}
                      />
                      <p className="text-xs text-muted-foreground">
                        3–32 characters (letters, numbers, _ . -)
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="reg-password" className="text-xs font-medium text-foreground/90">
                        Password
                      </label>
                      <div className="relative">
                        <Input
                          id="reg-password"
                          type={showPassword ? "text" : "password"}
                          placeholder="**********"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete="new-password"
                          className={cn(AUTH_INPUT_CLASS, "pr-10")}
                          required
                          minLength={8}
                          maxLength={100}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 top-1/2 cursor-pointer -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus:outline-hidden"
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        At least 8 characters. Keep it safe — passwords cannot be reset.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="reg-confirm-password" className="text-xs font-medium text-foreground/90">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Input
                          id="reg-confirm-password"
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder="**********"
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          disabled={isLoading}
                          autoComplete="new-password"
                          className={cn(AUTH_INPUT_CLASS, "pr-10")}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          className="absolute cursor-pointer right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus:outline-hidden"
                        >
                          {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </TabsContent>

                <AnimatePresence initial={false}>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      className="mt-4 rounded-xl bg-destructive/12 px-3.5 py-2.5 text-sm text-destructive ring-1 ring-inset ring-destructive/20"
                    >
                      {error}
                    </motion.div>
                  )}
                </AnimatePresence>

                <Button
                  type="submit"
                  className="mt-6 h-11 w-full gap-2 rounded-xl font-semibold shadow-[0_2px_10px_rgba(0,0,0,0.35)] active:translate-y-px active:scale-100"
                  disabled={isLoading}
                  id="login-submit"
                >
                  {isLoading ? (
                    <Loader2 className="animate-spin" size={17} />
                  ) : authMode === "login" ? (
                    <LogIn size={17} />
                  ) : (
                    <UserPlus size={17} />
                  )}
                  {isLoading
                    ? authMode === "login"
                      ? "Signing in..."
                      : "Creating account..."
                    : authMode === "login"
                      ? "Sign In"
                      : "Create Account"}
                </Button>
              </form>
            </Tabs>
          </div>
        </div>
      </motion.div>
    </MotionConfig>
  );
}
