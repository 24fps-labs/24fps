"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Film,
  Flag,
  Loader2,
  LogOut,
  Settings,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clearLibraryCache } from "@/lib/library-cache";
import { useFileStore } from "@/lib/store";
import { cn } from "@/lib/utils";

interface TopNavbarProps {
  username: string;
}

const NAV_LINKS = [
  { href: "/", label: "Library", icon: Film },
  { href: "/requests", label: "Requests", icon: Sparkles },
  { href: "/issues", label: "My Issues", icon: Flag },
] as const;

export function TopNavbar({ username }: TopNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const initial = username.trim().charAt(0).toUpperCase() || "U";

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await clearLibraryCache();
      useFileStore.getState().clearCache();

      await fetch("/api/auth/logout", { method: "POST" });
      toast.success("Logged out");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Logout failed");
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 md:px-6">
        <div className="flex items-center gap-6 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
          >
            <div className="w-8 h-8 rounded-lg bg-linear-to-br from-primary to-primary/60 flex items-center justify-center shadow-sm">
              <span className="text-base font-bold font-display text-primary-foreground">
                R
              </span>
            </div>
            <span className="font-display text-base font-bold tracking-tight text-foreground">
              Relay
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  <item.icon size={15} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 gap-2 rounded-full pl-1.5 pr-2.5 border border-border/50 bg-muted/40 hover:bg-muted/70 cursor-pointer"
                id="user-menu-trigger"
              >
                <span className="w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold flex items-center justify-center uppercase">
                  {initial}
                </span>
                <span className="hidden sm:inline text-xs font-medium max-w-28 truncate">
                  {username}
                </span>
                <ChevronDown size={14} className="text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-52 bg-popover/95 backdrop-blur-xl">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-0.5">
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Signed in as
                  </span>
                  <span className="text-sm font-semibold truncate">{username}</span>
                </div>
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem asChild className="cursor-pointer md:hidden">
                <Link href="/">
                  <Film size={15} />
                  <span>Library</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer md:hidden">
                <Link href="/requests">
                  <Sparkles size={15} />
                  <span>Requests</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer md:hidden">
                <Link href="/issues">
                  <Flag size={15} />
                  <span>My Issues</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="md:hidden" />

              <DropdownMenuItem asChild className="cursor-pointer">
                <Link href="/settings">
                  <Settings size={15} />
                  <span>Settings</span>
                </Link>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="cursor-pointer text-destructive focus:text-destructive focus:bg-destructive/10"
                id="navbar-logout"
              >
                {isLoggingOut ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <LogOut size={15} />
                )}
                <span>{isLoggingOut ? "Logging out..." : "Log out"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <nav
        className="md:hidden flex items-center gap-1 px-4 py-1.5 border-t border-border/40 bg-background/60 overflow-x-auto scrollbar-hide"
        aria-label="Mobile navigation"
      >
        {NAV_LINKS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                active
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
              )}
            >
              <item.icon size={13} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
