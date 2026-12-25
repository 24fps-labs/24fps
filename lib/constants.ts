import type { PlayerConfig } from "./types";

export const PLAYERS: PlayerConfig[] = [
  {
    id: "vlc",
    name: "VLC Media Player",
    urlTemplate: "vlc://{url}",
    platforms: ["windows", "macos", "linux"],
  },
  {
    id: "iina",
    name: "IINA",
    urlTemplate: "iina://weblink?url={url}",
    platforms: ["macos"],
  },
  {
    id: "mpv",
    name: "mpv (via mpv-handler)",
    urlTemplate: "mpv://play/{base64url}",
    platforms: ["windows", "macos", "linux"],
  },
  {
    id: "potplayer",
    name: "PotPlayer",
    urlTemplate: "potplayer://{url}",
    platforms: ["windows"],
  },
  {
    id: "infuse",
    name: "Infuse",
    urlTemplate: "infuse://x-callback-url/play?url={url}",
    platforms: ["macos", "ios"],
  },
  {
    id: "custom",
    name: "Custom",
    urlTemplate: "",
    platforms: ["windows", "macos", "linux"],
  },
];

export const LOCAL_DAEMON_PLAYERS = ["mpv", "vlc", "iina"];
