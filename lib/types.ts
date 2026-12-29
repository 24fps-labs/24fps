export interface SessionData {
  userId?: number;
  sessionVersion?: number;
  playerProtocol: string;
}

export interface PlayerConfig {
  id: string;
  name: string;
  urlTemplate: string;
  platforms: string[];
}

export interface MediaFileVersion {
  file_id: number;
  resolution: string | null;
  release_tags: string | null;
  sizeFormatted: string;
  percent: number;
  completed: boolean;
}

export interface MovieGroup {
  media_id: number;
  tmdb_id: number;
  title: string;
  year: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  genres: string[] | null;
  runtime_minutes: number | null;
  created_at: string;
  percent: number;
  completed: boolean;
  versions: MediaFileVersion[];
}

export interface TvShowItem {
  media_id: number;
  tmdb_id: number;
  show_title: string;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  genres: string[] | null;
  runtime_minutes: number | null;
  created_at: string;
  season_count: number;
  episode_count: number;
  start_year: string | null;
}

export interface TvEpisodeVersion {
  file_id: number;
  resolution: string | null;
  release_tags: string | null;
  sizeFormatted: string;
  season_number: number;
  episode_number: number | null;
  episode_end_number: number | null;
  percent: number;
  completed: boolean;
}

export interface TvEpisodeGroup {
  season_number: number;
  episode_number: number | null;
  episode_end_number: number | null;
  episode_title: string;
  episode_overview: string | null;
  still_url: string | null;
  percent: number;
  completed: boolean;
  versions: TvEpisodeVersion[];
}

export interface TvSeasonGroup {
  seasonNumber: number;
  episodes: TvEpisodeGroup[];
}

export interface TvShowDetailResponse {
  show: {
    media_id: number;
    tmdbId: number;
    showTitle: string;
    posterUrl: string | null;
    backdropUrl: string | null;
    overview: string | null;
  };
  seasons: TvSeasonGroup[];
}

export interface ContinueWatchingItem {
  file_id: number;
  media_id: number;
  title: string;
  media_type: "movie" | "tv";
  show_title: string | null;
  season_number: number | null;
  episode_number: number | null;
  episode_title: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  year: string | null;
  position_seconds: number;
  duration_seconds: number | null;
  percent: number;
  last_updated: string;
  up_next: boolean;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  inviteKey: string;
}

export interface CdnLinkRequest {
  file_id: number;
}

export interface CdnLinkResponse {
  success: boolean;
  url: string;
  daemonKeyId: string;
}

export type CdnLinkSseEvent =
  | { type: "queued"; ahead: number }
  | { type: "processing" }
  | { type: "ready"; url: string; daemonKeyId: string }
  | { type: "error"; error: string; status?: number };

export interface ApiError {
  error: string;
}

export interface FeaturedBannerItem {
  position: number;
  media_id: number;
  tmdb_id: number;
  media_type: "movie" | "tv";
  title: string;
  year: string | null;
  poster_url: string | null;
  backdrop_url: string;
  overview: string | null;
  genres: string[] | null;
  runtime_minutes: number | null;
}
