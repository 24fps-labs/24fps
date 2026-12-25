"use client";

import { useState, type ReactNode } from "react";
import { LOCAL_DAEMON_PLAYERS, PLAYERS } from "@/lib/constants";
import { playViaDaemon, toastDaemonPlayResult } from "@/lib/daemon";
import { buildPlayerURL } from "@/lib/players";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { ExternalLink, Loader2, PlayCircle } from "lucide-react";

interface PlayerSelectorProps {
  value: string;
  onChange: (value: string) => void;
  customTemplate?: string;
  onCustomTemplateChange?: (value: string) => void;
  footerAction?: ReactNode;
}

export function PlayerSelector({
  value,
  onChange,
  customTemplate = "",
  onCustomTemplateChange,
  footerAction,
}: PlayerSelectorProps) {
  const [isTesting, setIsTesting] = useState(false);

  const handleTest = async () => {
    if (isTesting) return;

    if (LOCAL_DAEMON_PLAYERS.includes(value)) {
      setIsTesting(true);
      try {
        const result = await playViaDaemon({
          player: value,
          url: "https://test-url.24fps.local/test.mp4",
        });
        toastDaemonPlayResult(value, result);
      } finally {
        setIsTesting(false);
      }
      return;
    }

    const testURL = "https://test-url.24fps.local/test.mp4";
    const playerURL = buildPlayerURL(value, testURL, customTemplate);

    const link = document.createElement("a");
    link.href = playerURL;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.info("Opening player...", {
      description: "If your player didn't open, the protocol handler may not be registered on your system.",
    });
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
        <CardTitle className="text-lg flex items-center gap-2">
          <PlayCircle size={18} className="text-foreground" />
          Media Player
        </CardTitle>
        <CardDescription>
          Choose the external player used when streaming a title
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-2.5">
          {PLAYERS.map((player) => (
            <button
              key={player.id}
              type="button"
              onClick={() => onChange(player.id)}
              aria-pressed={value === player.id}
              className={`px-3.5 py-3 cursor-pointer rounded-xl border text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
                value === player.id
                  ? "border-[var(--ring)] ring-2 ring-[var(--ring)]/65 bg-primary/10 text-foreground"
                  : "border-border/50 bg-background/30 hover:border-border hover:bg-muted/50 text-muted-foreground"
              }`}
            >
              <div className="text-sm font-medium text-foreground leading-snug truncate">
                {player.name}
              </div>
              <div className="text-xs text-muted-foreground mt-0.5 truncate">
                {player.platforms.join(", ")}
              </div>
            </button>
          ))}
        </div>

        {value === "custom" && (
          <div className="space-y-1.5">
            <label htmlFor="custom-player-template" className="text-sm font-medium">
              Custom URL template
            </label>
            <Input
              placeholder="protocol://{url}"
              value={customTemplate}
              onChange={(e) => onCustomTemplateChange?.(e.target.value)}
              id="custom-player-template"
            />
            <p className="text-xs text-muted-foreground">
              Use <code className="text-foreground">{"{url}"}</code> as a placeholder for the stream URL
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={handleTest}
            disabled={isTesting}
            aria-busy={isTesting}
            className="gap-2 cursor-pointer"
            id="test-player"
          >
            {isTesting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ExternalLink size={14} />
            )}
            {isTesting ? "Launching..." : "Test player"}
          </Button>
          {footerAction}
        </div>
      </CardContent>
    </Card>
  );
}
