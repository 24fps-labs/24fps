"use client";

import { Check, ChevronDown, Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { moveFocusSpatially } from "@/lib/spatial-nav";
import { cn } from "@/lib/utils";

export interface GenreOption {
  name: string;
  count: number;
}

export function collectGenreOptions(
  items: Iterable<{ genres?: string[] | null }>
): GenreOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.genres || item.genres.length === 0) continue;
    const seen = new Set<string>();
    for (const raw of item.genres) {
      const name = raw.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

interface GenreFilterProps {
  genres: GenreOption[];
  totalCount: number;
  selectedGenre: string | null;
  onChange: (genre: string | null) => void;
  className?: string;
}

export function GenreFilter({
  genres,
  totalCount,
  selectedGenre,
  onChange,
  className,
}: GenreFilterProps) {
  if (genres.length === 0) return null;

  const isActive = selectedGenre !== null;

  return (
    <div className={cn("inline-flex items-center gap-1.5", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger
          asChild
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown") return;
            e.preventDefault();
            const main = e.currentTarget.closest("main");
            if (main) {
              moveFocusSpatially(main, "ArrowDown", {
                excludeInputs: true,
                skipInvisible: true,
              });
            }
          }}
        >
          <Button
            variant="outline"
            size="sm"
            aria-label={
              isActive
                ? `Filter by genre: ${selectedGenre}`
                : "Filter by genre"
            }
            className={cn(
              "h-8 gap-2 rounded-xl text-xs font-medium cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              isActive
                ? "border-primary/40 bg-primary/15 text-foreground hover:bg-primary/20 hover:text-foreground"
                : "border-border/60 bg-card/80 text-foreground/90 hover:bg-card hover:text-foreground"
            )}
          >
            <Filter
              size={13}
              className={isActive ? "text-primary" : "text-muted-foreground"}
            />
            <span className="truncate max-w-[140px]">
              {isActive ? selectedGenre : "All genres"}
            </span>
            <ChevronDown size={13} className="text-muted-foreground shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="w-60 max-h-[min(360px,55vh)] overflow-y-auto rounded-xl border-0 bg-[var(--menu-surface)] p-1.5 backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]"
        >
          <DropdownMenuItem
            onSelect={() => onChange(null)}
            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer focus:bg-accent focus:text-accent-foreground"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Check
                size={13}
                className={cn(
                  "shrink-0 text-primary",
                  !isActive ? "opacity-100" : "opacity-0"
                )}
              />
              <span className="truncate">All genres</span>
            </span>
            <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
              {totalCount}
            </span>
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1 bg-border/50" />
          {genres.map((genre) => {
            const selected = selectedGenre === genre.name;
            return (
              <DropdownMenuItem
                key={genre.name}
                onSelect={() => onChange(selected ? null : genre.name)}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer focus:bg-accent focus:text-accent-foreground"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Check
                    size={13}
                    className={cn(
                      "shrink-0 text-primary",
                      selected ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <span className="truncate">{genre.name}</span>
                </span>
                <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                  {genre.count}
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      {isActive && (
        <Button
          variant="outline"
          size="icon"
          onClick={() => onChange(null)}
          aria-label="Clear genre filter"
          title="Clear genre filter"
          className="h-8 w-8 rounded-xl border-border/60 bg-card/80 text-muted-foreground hover:bg-card hover:text-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <X size={13} />
        </Button>
      )}
    </div>
  );
}
