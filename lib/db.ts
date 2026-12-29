import {
  getDb as getRelayDb,
  type RelayDatabase,
  admins,
  adminInviteKeys,
  adminTorboxAccounts,
  adminTorboxTorrents,
  adminTorboxFiles,
  media,
  tvEpisodes,
  users,
  userWatchProgress,
  issueReports,
  mediaRequests,
  mediaRequestVotes,
  eq,
  and,
  or,
  isNull,
  inArray,
  desc,
  sql,
} from "./db/index";
import { formatBytes } from "./utils";
import { getComponentLogger } from "./logger";
import type {
  ContinueWatchingItem,
  FeaturedBannerItem,
  MediaFileVersion,
  MovieGroup,
  TvEpisodeGroup,
  TvEpisodeVersion,
  TvSeasonGroup,
  TvShowDetailResponse,
  TvShowItem,
} from "./types";

export function getDb(): RelayDatabase {
  return getRelayDb();
}

const dbLog = getComponentLogger("db");

const SAFE_USER_SELECT = {
  id: users.id,
  username: users.username,
  status: users.status,
  sessionVersion: users.sessionVersion,
  preferredPlayer: users.preferredPlayer,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export type SafeUser = {
  id: number;
  username: string;
  status: "active" | "disabled";
  sessionVersion: number;
  preferredPlayer: string;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function extractPgErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const obj = err as { code?: string; cause?: { code?: string } };
  return obj.cause?.code ?? obj.code;
}

function computePercent(positionSeconds: number, durationSeconds: number | null): number {
  if (!durationSeconds || durationSeconds <= 0) return 0;
  return Math.min(100, Math.round((positionSeconds / durationSeconds) * 100));
}

export async function getUserById(id: number): Promise<SafeUser | null> {
  const db = getDb();
  const [user] = await db
    .select(SAFE_USER_SELECT)
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  return user ?? null;
}

export async function getUserByUsername(username: string): Promise<SafeUser | null> {
  const db = getDb();
  const normalized = username.trim();
  const [user] = await db
    .select(SAFE_USER_SELECT)
    .from(users)
    .where(sql`lower(${users.username}) = lower(${normalized})`)
    .limit(1);

  return user ?? null;
}

export async function getUserForLogin(username: string) {
  const db = getDb();
  const normalized = username.trim();
  const [user] = await db
    .select({
      ...SAFE_USER_SELECT,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(sql`lower(${users.username}) = lower(${normalized})`)
    .limit(1);

  return user ?? null;
}

export type RedeemInviteResult =
  | { ok: true; user: SafeUser }
  | { ok: false; reason: "INVALID_INVITE_KEY" | "USERNAME_TAKEN" };

export async function redeemInviteKeyAndCreateUser(params: {
  code: string;
  username: string;
  passwordHash: string;
}): Promise<RedeemInviteResult> {
  const db = getDb();
  const trimmedCode = params.code.trim();
  const trimmedUsername = params.username.trim();
  const now = new Date();

  try {
    const user = await db.transaction(async (tx) => {
      // Atomically claim the one-time invite key before inserting the user.
      const [claimedKey] = await tx
        .update(adminInviteKeys)
        .set({
          isUsed: true,
          usedAt: now,
        })
        .where(
          and(
            eq(adminInviteKeys.code, trimmedCode),
            eq(adminInviteKeys.isUsed, false),
            eq(adminInviteKeys.isRevoked, false),
            or(isNull(adminInviteKeys.expiresAt), sql`${adminInviteKeys.expiresAt} > NOW()`)
          )
        )
        .returning({ id: adminInviteKeys.id });

      if (!claimedKey) {
        throw new Error("INVALID_INVITE_KEY");
      }

      let created: SafeUser | undefined;
      try {
        [created] = await tx
          .insert(users)
          .values({
            username: trimmedUsername,
            passwordHash: params.passwordHash,
            status: "active",
            sessionVersion: 1,
            preferredPlayer: "vlc",
            lastLoginAt: now,
          })
          .returning(SAFE_USER_SELECT);
      } catch (err: unknown) {
        if (extractPgErrorCode(err) === "23505") {
          throw new Error("USERNAME_TAKEN");
        }
        throw err;
      }

      if (!created) {
        throw new Error("USER_CREATE_FAILED");
      }

      await tx
        .update(adminInviteKeys)
        .set({ usedByUserId: created.id })
        .where(eq(adminInviteKeys.id, claimedKey.id));

      return created;
    });

    return { ok: true, user };
  } catch (err: unknown) {
    if (err instanceof Error) {
      if (err.message === "INVALID_INVITE_KEY") {
        return { ok: false, reason: "INVALID_INVITE_KEY" };
      }
      if (err.message === "USERNAME_TAKEN") {
        return { ok: false, reason: "USERNAME_TAKEN" };
      }
    }
    throw err;
  }
}

export async function updateUserLastLogin(userId: number) {
  const db = getDb();
  await db
    .update(users)
    .set({
      lastLoginAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function updateUserPreferredPlayer(userId: number, preferredPlayer: string) {
  const db = getDb();
  await db
    .update(users)
    .set({
      preferredPlayer,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function getUserPasswordHash(userId: number): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return row?.passwordHash ?? null;
}

export type UpdateUsernameResult =
  | { ok: true; user: SafeUser }
  | { ok: false; reason: "USERNAME_TAKEN" | "NOT_FOUND" };

export async function updateUserUsername(
  userId: number,
  username: string
): Promise<UpdateUsernameResult> {
  const db = getDb();
  const trimmed = username.trim();

  try {
    const [updated] = await db
      .update(users)
      .set({
        username: trimmed,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning(SAFE_USER_SELECT);

    if (!updated) {
      return { ok: false, reason: "NOT_FOUND" };
    }
    return { ok: true, user: updated };
  } catch (err: unknown) {
    if (extractPgErrorCode(err) === "23505") {
      return { ok: false, reason: "USERNAME_TAKEN" };
    }
    throw err;
  }
}

export async function updateUserPassword(
  userId: number,
  passwordHash: string
): Promise<SafeUser | null> {
  const db = getDb();
  const [updated] = await db
    .update(users)
    .set({
      passwordHash,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning(SAFE_USER_SELECT);

  return updated ?? null;
}

export async function getAccountById(torboxAccountId: number) {
  const db = getDb();
  try {
    const [row] = await db
      .select()
      .from(adminTorboxAccounts)
      .where(eq(adminTorboxAccounts.id, torboxAccountId))
      .limit(1);

    if (!row) return null;
    return {
      id: row.id,
      torbox_email: row.torboxEmail,
      torbox_password: row.torboxPassword,
      access_token: row.accessToken,
      refresh_token: row.refreshToken,
      token_expires_at: row.tokenExpiresAt ? Number(row.tokenExpiresAt) : null,
      is_active: row.isActive,
      last_synced_at: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  } catch (e) {
    dbLog.error({ err: e, torboxAccountId }, "Failed to fetch TorBox account");
    return null;
  }
}

export async function updateAccountTokens(
  torboxAccountId: number,
  accessToken: string,
  refreshToken?: string,
  expiresAt?: number
) {
  const db = getDb();
  try {
    await db
      .update(adminTorboxAccounts)
      .set({
        accessToken,
        refreshToken: refreshToken ?? undefined,
        tokenExpiresAt: expiresAt ?? undefined,
        lastError: null,
        lastErrorAt: null,
        updatedAt: new Date(),
      })
      .where(eq(adminTorboxAccounts.id, torboxAccountId));
  } catch (e) {
    dbLog.error({ err: e, torboxAccountId }, "Failed to update TorBox account tokens");
  }
}

export async function expireAccountToken(torboxAccountId: number, accessToken: string) {
  const db = getDb();
  try {
    await db
      .update(adminTorboxAccounts)
      .set({ tokenExpiresAt: 0 })
      .where(
        and(
          eq(adminTorboxAccounts.id, torboxAccountId),
          eq(adminTorboxAccounts.accessToken, accessToken)
        )
      );
  } catch (e) {
    dbLog.error({ err: e, torboxAccountId }, "Failed to expire TorBox account token");
  }
}

export async function updateAccountError(torboxAccountId: number, message: string) {
  const db = getDb();
  try {
    await db
      .update(adminTorboxAccounts)
      .set({
        lastError: message.slice(0, 500),
        lastErrorAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminTorboxAccounts.id, torboxAccountId));
  } catch (e) {
    dbLog.error({ err: e, torboxAccountId }, "Failed to persist TorBox account error");
  }
}

export interface AccessibleFileRecord {
  fileId: number;
  mediaId: number;
  mediaType: "movie" | "tv";
  mediaTitle: string;
  filename: string;
  torboxAccountId: number;
  torboxTorrentId: number;
  torboxFileId: number;
}

/**
 * Resolves an internal file ID only when it belongs to an active TorBox account,
 * a curated non-hidden Movie/TV media entry, and a non-hidden file & episode.
 * Never exposes TorBox account or torrent IDs to callers outside the server.
 */
export async function getAccessibleFileForUser(
  fileId: number
): Promise<AccessibleFileRecord | null> {
  const db = getDb();
  try {
    const [row] = await db
      .select({
        fileId: adminTorboxFiles.id,
        mediaId: media.id,
        mediaType: media.mediaType,
        mediaTitle: media.title,
        filename: adminTorboxFiles.filename,
        torboxAccountId: adminTorboxAccounts.id,
        torboxTorrentId: adminTorboxTorrents.torboxTorrentId,
        torboxFileId: adminTorboxFiles.torboxFileId,
      })
      .from(adminTorboxFiles)
      .innerJoin(adminTorboxTorrents, eq(adminTorboxFiles.torrentId, adminTorboxTorrents.id))
      .innerJoin(
        adminTorboxAccounts,
        eq(adminTorboxTorrents.torboxAccountId, adminTorboxAccounts.id)
      )
      .innerJoin(media, eq(adminTorboxFiles.mediaId, media.id))
      .leftJoin(
        tvEpisodes,
        and(
          eq(media.mediaType, "tv"),
          eq(tvEpisodes.mediaId, media.id),
          eq(tvEpisodes.seasonNumber, adminTorboxFiles.seasonNumber),
          eq(tvEpisodes.episodeNumber, adminTorboxFiles.episodeNumber)
        )
      )
      .where(
        and(
          eq(adminTorboxFiles.id, fileId),
          eq(adminTorboxAccounts.isActive, true),
          eq(adminTorboxFiles.isHidden, false),
          or(eq(adminTorboxFiles.mediaType, "movie"), eq(adminTorboxFiles.mediaType, "tv")),
          eq(media.isHidden, false),
          or(isNull(tvEpisodes.isHidden), eq(tvEpisodes.isHidden, false))
        )
      )
      .limit(1);

    return row ?? null;
  } catch (e) {
    dbLog.error({ err: e, fileId }, "Failed to resolve accessible file");
    return null;
  }
}

export async function getLibraryVersionSignature(userId: number): Promise<string> {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      COALESCE((
        SELECT string_agg(id::text, '|' ORDER BY id)
        FROM admin_torbox_accounts
        WHERE is_active = true
      ), 'no_accounts') AS accounts_sig,
      (
        SELECT COALESCE(MAX(p.last_updated)::text, 'none') || ':' || COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE p.completed)::text
        FROM user_watch_progress p
        JOIN admin_torbox_files f ON f.id = p.file_id
        WHERE p.user_id = ${userId}
          AND f.media_type = 'movie'
      ) AS watched_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none') || ':' || COUNT(*) FILTER (WHERE is_hidden)::text
        FROM media
      ) AS media_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM admin_torbox_files
      ) AS files_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM tv_episodes
      ) AS episodes_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM featured_banners
      ) AS banners_sig
  `);

  const row = result.rows[0] as Record<string, string | null> | undefined;
  if (!row) return "empty";
  return [
    row.accounts_sig,
    row.watched_sig,
    row.media_sig,
    row.files_sig,
    row.episodes_sig,
    row.banners_sig,
  ].join("|");
}

export async function getTvLibraryVersionSignature(): Promise<string> {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      COALESCE((
        SELECT string_agg(id::text, '|' ORDER BY id)
        FROM admin_torbox_accounts
        WHERE is_active = true
      ), 'no_accounts') AS accounts_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none') || ':' || COUNT(*) FILTER (WHERE is_hidden)::text
        FROM media
      ) AS media_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM admin_torbox_files
      ) AS files_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM tv_episodes
      ) AS episodes_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM featured_banners
      ) AS banners_sig
  `);

  const row = result.rows[0] as Record<string, string | null> | undefined;
  if (!row) return "empty";
  return [
    row.accounts_sig,
    row.media_sig,
    row.files_sig,
    row.episodes_sig,
    row.banners_sig,
  ].join("|");
}

export async function getBannersVersionSignature(): Promise<string> {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      COALESCE((
        SELECT string_agg(id::text, '|' ORDER BY id)
        FROM admin_torbox_accounts
        WHERE is_active = true
      ), 'no_accounts') AS accounts_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM featured_banners
      ) AS banners_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none') || ':' || COUNT(*) FILTER (WHERE is_hidden)::text
        FROM media
      ) AS media_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM admin_torbox_files
      ) AS files_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM tv_episodes
      ) AS episodes_sig
  `);
  const row = result.rows[0] as Record<string, string | null> | undefined;
  if (!row) return "empty";
  return [
    row.accounts_sig,
    row.banners_sig,
    row.media_sig,
    row.files_sig,
    row.episodes_sig,
  ].join("|");
}

export async function getContinueWatchingVersionSignature(
  userId: number
): Promise<string> {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      COALESCE((
        SELECT string_agg(id::text, '|' ORDER BY id)
        FROM admin_torbox_accounts
        WHERE is_active = true
      ), 'no_accounts') AS accounts_sig,
      (
        SELECT COUNT(*)::text
          || ':' || COALESCE(MAX(last_updated)::text, 'none')
          || ':' || COUNT(*) FILTER (WHERE completed)::text
          || ':' || COUNT(*) FILTER (WHERE hidden)::text
          || ':' || COALESCE(SUM(position_seconds)::bigint::text, '0')
        FROM user_watch_progress
        WHERE user_id = ${userId}
      ) AS progress_sig,
      (
        SELECT COUNT(*)::text || ':' || COALESCE(MAX(updated_at)::text, 'none') || ':' || COUNT(*) FILTER (WHERE is_hidden)::text
        FROM media
      ) AS media_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM admin_torbox_files
      ) AS files_sig,
      (
        SELECT COUNT(*)::text || ':' || COUNT(*) FILTER (WHERE is_hidden)::text || ':' || COALESCE(MAX(updated_at)::text, 'none')
        FROM tv_episodes
      ) AS episodes_sig
  `);
  const row = result.rows[0] as Record<string, string | null> | undefined;
  if (!row) return "empty";
  return [
    row.accounts_sig,
    row.progress_sig,
    row.media_sig,
    row.files_sig,
    row.episodes_sig,
  ].join("|");
}

export async function getFeaturedBannersForUser(): Promise<FeaturedBannerItem[]> {
  const db = getDb();
  try {
    const result = await db.execute(sql`
      SELECT
        fb.position,
        m.id AS media_id,
        m.tmdb_id,
        m.media_type,
        m.title,
        m.year,
        m.poster_url,
        fb.backdrop_url,
        m.overview,
        m.genres,
        m.runtime_minutes
      FROM featured_banners fb
      JOIN media m ON m.id = fb.media_id
      WHERE m.is_hidden = false
        AND EXISTS (
          SELECT 1
          FROM admin_torbox_files f
          JOIN admin_torbox_torrents t ON f.torrent_id = t.id
          JOIN admin_torbox_accounts a ON t.torbox_account_id = a.id
          LEFT JOIN tv_episodes e
            ON f.media_type = 'tv'
           AND e.media_id = m.id
           AND e.season_number = f.season_number
           AND e.episode_number = f.episode_number
          WHERE f.media_id = m.id
            AND f.media_type = m.media_type
            AND f.is_hidden = false
            AND a.is_active = true
            AND (f.media_type <> 'tv' OR e.is_hidden IS NULL OR e.is_hidden = false)
        )
      ORDER BY fb.position ASC
    `);

    return (result.rows as Array<Record<string, unknown>>).map((row) => ({
      position: Number(row.position),
      media_id: Number(row.media_id),
      tmdb_id: Number(row.tmdb_id),
      media_type: row.media_type === "tv" ? "tv" : "movie",
      title: String(row.title),
      year: (row.year as string | null) ?? null,
      poster_url: (row.poster_url as string | null) ?? null,
      backdrop_url: String(row.backdrop_url),
      overview: (row.overview as string | null) ?? null,
      genres: Array.isArray(row.genres) ? (row.genres as string[]) : null,
      runtime_minutes:
        row.runtime_minutes != null ? Number(row.runtime_minutes) : null,
    }));
  } catch (e) {
    dbLog.error({ err: e }, "Failed to fetch featured banners");
    throw e;
  }
}

export async function getMoviesForUser(userId: number): Promise<MovieGroup[]> {
  const db = getDb();
  try {
    const rows = await db
      .select({
        fileId: adminTorboxFiles.id,
        size: adminTorboxFiles.size,
        resolution: adminTorboxFiles.resolution,
        releaseTags: adminTorboxFiles.releaseTags,
        parsedYear: adminTorboxFiles.parsedYear,
        mediaId: media.id,
        tmdbId: media.tmdbId,
        title: media.title,
        year: media.year,
        posterUrl: media.posterUrl,
        backdropUrl: media.backdropUrl,
        overview: media.overview,
        genres: media.genres,
        runtimeMinutes: media.runtimeMinutes,
        createdAt: media.createdAt,
        positionSeconds: userWatchProgress.positionSeconds,
        durationSeconds: userWatchProgress.durationSeconds,
        completed: userWatchProgress.completed,
      })
      .from(adminTorboxFiles)
      .innerJoin(adminTorboxTorrents, eq(adminTorboxFiles.torrentId, adminTorboxTorrents.id))
      .innerJoin(
        adminTorboxAccounts,
        eq(adminTorboxTorrents.torboxAccountId, adminTorboxAccounts.id)
      )
      .innerJoin(media, eq(adminTorboxFiles.mediaId, media.id))
      .leftJoin(
        userWatchProgress,
        and(
          eq(userWatchProgress.userId, userId),
          eq(userWatchProgress.fileId, adminTorboxFiles.id)
        )
      )
      .where(
        and(
          eq(adminTorboxAccounts.isActive, true),
          eq(adminTorboxFiles.mediaType, "movie"),
          eq(adminTorboxFiles.isHidden, false),
          eq(media.mediaType, "movie"),
          eq(media.isHidden, false)
        )
      )
      .orderBy(sql`${media.title} ASC, ${adminTorboxFiles.size} DESC`);

    const grouped = new Map<number, MovieGroup>();

    for (const row of rows) {
      const size = Number(row.size) || 0;
      const percent = computePercent(row.positionSeconds ?? 0, row.durationSeconds ?? null);
      const completed = !!row.completed;

      const version: MediaFileVersion = {
        file_id: row.fileId,
        resolution: row.resolution,
        release_tags: row.releaseTags,
        sizeFormatted: formatBytes(size),
        percent,
        completed,
      };

      const existing = grouped.get(row.mediaId);
      if (!existing) {
        grouped.set(row.mediaId, {
          media_id: row.mediaId,
          tmdb_id: row.tmdbId,
          title: row.title,
          year: row.year ?? row.parsedYear ?? null,
          poster_url: row.posterUrl,
          backdrop_url: row.backdropUrl,
          overview: row.overview,
          genres: row.genres ?? null,
          runtime_minutes: row.runtimeMinutes ?? null,
          created_at: row.createdAt.toISOString(),
          percent,
          completed,
          versions: [version],
        });
      } else {
        existing.versions.push(version);
        if (percent > existing.percent) {
          existing.percent = percent;
        }
        if (completed) {
          existing.completed = true;
        }
      }
    }

    return Array.from(grouped.values());
  } catch (e) {
    dbLog.error({ err: e, userId }, "Failed to fetch curated movies");
    throw e;
  }
}

export async function getTvShowsForUser(): Promise<TvShowItem[]> {
  const db = getDb();
  try {
    const result = await db.execute(sql`
      SELECT
        m.id AS media_id,
        m.tmdb_id,
        m.title AS show_title,
        m.poster_url,
        m.backdrop_url,
        m.overview,
        m.genres,
        m.runtime_minutes,
        (EXTRACT(EPOCH FROM m.created_at) * 1000)::bigint AS created_at_ms,
        COUNT(DISTINCT COALESCE(f.season_number, 1))::int AS season_count,
        COUNT(DISTINCT (COALESCE(f.season_number, 1)::text || ':' || COALESCE(f.episode_number::text, f.id::text)))::int AS episode_count,
        COALESCE(m.year, MIN(f.parsed_year)) AS start_year
      FROM media m
      JOIN admin_torbox_files f ON f.media_id = m.id
      JOIN admin_torbox_torrents t ON f.torrent_id = t.id
      JOIN admin_torbox_accounts a ON t.torbox_account_id = a.id
      LEFT JOIN tv_episodes e
        ON e.media_id = m.id
       AND e.season_number = f.season_number
       AND e.episode_number = f.episode_number
      WHERE a.is_active = true
        AND m.media_type = 'tv'
        AND m.is_hidden = false
        AND f.media_type = 'tv'
        AND f.is_hidden = false
        AND (e.is_hidden IS NULL OR e.is_hidden = false)
      GROUP BY m.id, m.tmdb_id, m.title, m.year, m.poster_url, m.backdrop_url, m.overview, m.genres, m.runtime_minutes, m.created_at
      ORDER BY m.title ASC
    `);

    return (result.rows as Array<Record<string, unknown>>).map((row) => ({
      media_id: Number(row.media_id),
      tmdb_id: Number(row.tmdb_id),
      show_title: String(row.show_title),
      poster_url: (row.poster_url as string | null) ?? null,
      backdrop_url: (row.backdrop_url as string | null) ?? null,
      overview: (row.overview as string | null) ?? null,
      genres: Array.isArray(row.genres) ? (row.genres as string[]) : null,
      runtime_minutes:
        row.runtime_minutes != null ? Number(row.runtime_minutes) : null,
      created_at: new Date(Number(row.created_at_ms)).toISOString(),
      season_count: Number(row.season_count ?? 0),
      episode_count: Number(row.episode_count ?? 0),
      start_year: (row.start_year as string | null) ?? null,
    }));
  } catch (e) {
    dbLog.error({ err: e }, "Failed to fetch curated TV shows");
    throw e;
  }
}

function fileDisplayName(filename: string): string {
  const base = filename.split("/").pop() || filename;
  return base.replace(/\.[^.]+$/, "");
}

export async function getTvShowDetailsForUser(
  userId: number,
  showIdentifier: number | string
): Promise<TvShowDetailResponse | null> {
  const db = getDb();
  try {
    const filterCond =
      typeof showIdentifier === "number"
        ? sql`m.id = ${showIdentifier}`
        : sql`LOWER(m.title) = LOWER(${showIdentifier})`;

    const result = await db.execute(sql`
      SELECT
        f.id AS file_id,
        f.filename,
        f.size,
        f.season_number,
        f.episode_number,
        f.episode_end_number,
        f.resolution,
        f.release_tags,
        m.id AS media_id,
        m.tmdb_id,
        m.title AS show_title,
        m.poster_url AS show_poster_url,
        m.backdrop_url AS show_backdrop_url,
        m.overview AS show_overview,
        e.episode_title,
        e.overview AS episode_overview,
        e.still_url AS episode_still_url,
        w.position_seconds,
        w.duration_seconds,
        w.completed
      FROM admin_torbox_files f
      JOIN admin_torbox_torrents t ON f.torrent_id = t.id
      JOIN admin_torbox_accounts a ON t.torbox_account_id = a.id
      JOIN media m ON f.media_id = m.id
      LEFT JOIN tv_episodes e
        ON e.media_id = m.id
       AND e.season_number = f.season_number
       AND e.episode_number = f.episode_number
      LEFT JOIN user_watch_progress w
        ON w.user_id = ${userId} AND w.file_id = f.id
      WHERE a.is_active = true
        AND m.media_type = 'tv'
        AND m.is_hidden = false
        AND f.media_type = 'tv'
        AND f.is_hidden = false
        AND (e.is_hidden IS NULL OR e.is_hidden = false)
        AND ${filterCond}
      ORDER BY COALESCE(f.season_number, 1) ASC, f.episode_number ASC NULLS LAST, f.size DESC
    `);

    interface RawEpisodeRow {
      file_id: number;
      filename: string;
      size: number | string;
      season_number: number | null;
      episode_number: number | null;
      episode_end_number: number | null;
      resolution: string | null;
      release_tags: string | null;
      media_id: number;
      tmdb_id: number;
      show_title: string;
      show_poster_url: string | null;
      show_backdrop_url: string | null;
      show_overview: string | null;
      episode_title: string | null;
      episode_overview: string | null;
      episode_still_url: string | null;
      position_seconds: number | null;
      duration_seconds: number | null;
      completed: boolean | null;
    }

    const rows = (result.rows as unknown as RawEpisodeRow[]) || [];
    if (rows.length === 0) return null;

    const first = rows[0];
    const show = {
      media_id: first.media_id,
      tmdbId: first.tmdb_id,
      showTitle: first.show_title,
      posterUrl: first.show_poster_url,
      backdropUrl: first.show_backdrop_url,
      overview: first.show_overview,
    };

    const seasonMap = new Map<number, Map<string, TvEpisodeGroup>>();

    for (const row of rows) {
      const seasonNumber = row.season_number ?? 1;
      const episodeNumber = row.episode_number;
      const epKey =
        episodeNumber == null
          ? `file:${row.file_id}`
          : `${seasonNumber}:${episodeNumber}:${row.episode_end_number ?? ""}`;
      const size = Number(row.size) || 0;
      const percent = computePercent(row.position_seconds ?? 0, row.duration_seconds ?? null);
      const completed = !!row.completed;

      const version: TvEpisodeVersion = {
        file_id: row.file_id,
        resolution: row.resolution,
        release_tags: row.release_tags,
        sizeFormatted: formatBytes(size),
        season_number: seasonNumber,
        episode_number: episodeNumber,
        episode_end_number: row.episode_end_number,
        percent,
        completed,
      };

      if (!seasonMap.has(seasonNumber)) {
        seasonMap.set(seasonNumber, new Map());
      }
      const epMap = seasonMap.get(seasonNumber)!;
      const existingEp = epMap.get(epKey);

      if (!existingEp) {
        epMap.set(epKey, {
          season_number: seasonNumber,
          episode_number: episodeNumber,
          episode_end_number: row.episode_end_number,
          episode_title:
            row.episode_title ||
            (episodeNumber == null
              ? fileDisplayName(row.filename)
              : `Episode ${episodeNumber}`),
          episode_overview: row.episode_overview,
          still_url: row.episode_still_url,
          percent,
          completed,
          versions: [version],
        });
      } else {
        existingEp.versions.push(version);
        if (percent > existingEp.percent) existingEp.percent = percent;
        if (completed) existingEp.completed = true;
      }
    }

    const seasons: TvSeasonGroup[] = Array.from(seasonMap.entries()).map(
      ([seasonNumber, epMap]) => ({
        seasonNumber,
        episodes: Array.from(epMap.values()),
      })
    );

    return { show, seasons };
  } catch (e) {
    dbLog.error({ err: e, userId, showIdentifier }, "Failed to fetch TV show detail");
    return null;
  }
}

export async function upsertWatchedPosition(
  userId: number,
  fileId: number,
  position: number,
  duration: number | null,
  completed: boolean,
  hidden: boolean = false
) {
  const db = getDb();
  try {
    await db
      .insert(userWatchProgress)
      .values({
        userId,
        fileId,
        positionSeconds: position,
        durationSeconds: duration ?? undefined,
        completed,
        hidden,
        lastUpdated: new Date(),
      })
      .onConflictDoUpdate({
        target: [userWatchProgress.userId, userWatchProgress.fileId],
        set: {
          positionSeconds: position,
          ...(duration != null ? { durationSeconds: duration } : {}),
          completed,
          hidden,
          lastUpdated: new Date(),
        },
      });
  } catch (e) {
    dbLog.error({ err: e, userId, fileId }, "Failed to upsert watch progress");
    throw e;
  }
}

export async function hideFromContinueWatching(userId: number, fileId: number) {
  const db = getDb();
  try {
    await db
      .insert(userWatchProgress)
      .values({
        userId,
        fileId,
        positionSeconds: 0,
        completed: false,
        hidden: true,
        lastUpdated: new Date(),
      })
      .onConflictDoUpdate({
        target: [userWatchProgress.userId, userWatchProgress.fileId],
        set: {
          hidden: true,
          lastUpdated: new Date(),
        },
      });
  } catch (e) {
    dbLog.error({ err: e, userId, fileId }, "Failed to hide item from continue watching");
    throw e;
  }
}

export async function getWatchedPosition(userId: number, fileId: number) {
  const db = getDb();
  try {
    const [row] = await db
      .select()
      .from(userWatchProgress)
      .where(
        and(eq(userWatchProgress.userId, userId), eq(userWatchProgress.fileId, fileId))
      )
      .limit(1);

    if (!row) return null;
    return {
      ...row,
      position_seconds: row.positionSeconds,
      duration_seconds: row.durationSeconds,
    };
  } catch (e) {
    dbLog.error({ err: e, userId, fileId }, "Failed to read watch progress");
    return null;
  }
}

export interface NextEpisode {
  file_id: number;
  media_id: number;
  season_number: number | null;
  episode_number: number | null;
  episode_title: string | null;
  show_title: string | null;
  torbox_account_id: number;
  torbox_torrent_id: number;
  torbox_file_id: number;
}

interface VisibleTvFileRow {
  file_id: number;
  media_id: number;
  size: number;
  season_number: number | null;
  episode_number: number | null;
  episode_end_number: number | null;
  show_title: string;
  poster_url: string | null;
  backdrop_url: string | null;
  year: string | null;
  episode_title: string | null;
  still_url: string | null;
  position_seconds: number | null;
  duration_seconds: number | null;
  completed: boolean | null;
  torbox_account_id: number;
  torbox_torrent_id: number;
  torbox_file_id: number;
}

async function getVisibleTvFiles(
  userId: number,
  mediaIds?: number[]
): Promise<VisibleTvFileRow[]> {
  if (mediaIds && mediaIds.length === 0) return [];
  const db = getDb();
  const mediaFilter = mediaIds
    ? sql`AND m.id IN (${sql.join(
        mediaIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    : sql``;
  const result = await db.execute(sql`
    SELECT
      f.id AS file_id,
      m.id AS media_id,
      f.size,
      f.season_number,
      f.episode_number,
      f.episode_end_number,
      m.title AS show_title,
      m.poster_url,
      m.backdrop_url,
      m.year,
      e.episode_title,
      e.still_url,
      w.position_seconds,
      w.duration_seconds,
      w.completed,
      a.id AS torbox_account_id,
      t.torbox_torrent_id AS torbox_torrent_id,
      f.torbox_file_id AS torbox_file_id
    FROM admin_torbox_files f
    JOIN admin_torbox_torrents t ON f.torrent_id = t.id
    JOIN admin_torbox_accounts a ON t.torbox_account_id = a.id
    JOIN media m ON f.media_id = m.id
    LEFT JOIN tv_episodes e
      ON e.media_id = m.id
     AND e.season_number = f.season_number
     AND e.episode_number = f.episode_number
    LEFT JOIN user_watch_progress w
      ON w.user_id = ${userId} AND w.file_id = f.id
    WHERE a.is_active = true
      AND m.media_type = 'tv'
      AND m.is_hidden = false
      AND f.media_type = 'tv'
      AND f.is_hidden = false
      AND (e.is_hidden IS NULL OR e.is_hidden = false)
      ${mediaFilter}
    ORDER BY f.size DESC
  `);
  return (result.rows as unknown as VisibleTvFileRow[]) || [];
}

function coversEpisode(f: VisibleTvFileRow, season: number, episode: number): boolean {
  return (
    (f.season_number ?? 1) === season &&
    (f.episode_number ?? 0) <= episode &&
    (f.episode_end_number ?? f.episode_number ?? 0) >= episode
  );
}

function findNextFromTvFiles(
  files: VisibleTvFileRow[],
  curSeason: number,
  curEndEpisode: number
): { file: VisibleTvFileRow; season: number; episode: number } | null {
  const nextEp = curEndEpisode + 1;
  let file = files.find((f) => coversEpisode(f, curSeason, nextEp));
  if (file) return { file, season: curSeason, episode: nextEp };

  file = files.find(
    (f) =>
      (f.season_number ?? 1) === curSeason + 1 &&
      (f.episode_number ?? 0) === 1
  );
  return file ? { file, season: curSeason + 1, episode: 1 } : null;
}

export async function findNextEpisodeForFile(
  userId: number,
  fileId: number
): Promise<NextEpisode | null> {
  const db = getDb();
  try {
    const [current] = await db
      .select({
        fileId: adminTorboxFiles.id,
        mediaId: adminTorboxFiles.mediaId,
        mediaType: adminTorboxFiles.mediaType,
        seasonNumber: adminTorboxFiles.seasonNumber,
        episodeNumber: adminTorboxFiles.episodeNumber,
        episodeEndNumber: adminTorboxFiles.episodeEndNumber,
      })
      .from(adminTorboxFiles)
      .where(eq(adminTorboxFiles.id, fileId))
      .limit(1);

    if (
      !current ||
      current.mediaId == null ||
      current.mediaType !== "tv" ||
      current.episodeNumber == null
    ) {
      return null;
    }

    const showFiles = await getVisibleTvFiles(userId, [current.mediaId]);
    const next = findNextFromTvFiles(
      showFiles,
      current.seasonNumber ?? 1,
      current.episodeEndNumber ?? current.episodeNumber
    );
    if (!next) return null;

    const { file } = next;
    return {
      file_id: file.file_id,
      media_id: file.media_id,
      season_number: file.season_number ?? null,
      episode_number: file.episode_number ?? null,
      episode_title: file.episode_title ?? null,
      show_title: file.show_title ?? null,
      torbox_account_id: file.torbox_account_id,
      torbox_torrent_id: file.torbox_torrent_id,
      torbox_file_id: file.torbox_file_id,
    };
  } catch (e) {
    dbLog.error({ err: e, userId, fileId }, "Failed to resolve next episode");
    return null;
  }
}

interface WatchedMediaRow {
  file_id: number;
  media_id: number;
  position_seconds: number;
  duration_seconds: number | null;
  last_updated: Date | string;
  media_type: "movie" | "tv";
  season_number: number | null;
  episode_number: number | null;
  episode_end_number: number | null;
  title: string;
  poster_url: string | null;
  backdrop_url: string | null;
  year: string | null;
  episode_title: string | null;
}

export async function getContinueWatching(
  userId: number,
  limit = 10
): Promise<ContinueWatchingItem[]> {
  const db = getDb();
  try {
    const queryWatched = (completed: boolean, extraFilter: ReturnType<typeof sql>) =>
      db.execute(sql`
        SELECT DISTINCT ON (m.id)
          w.file_id,
          m.id AS media_id,
          w.position_seconds,
          w.duration_seconds,
          w.last_updated,
          m.media_type,
          f.season_number,
          f.episode_number,
          f.episode_end_number,
          m.title,
          m.poster_url,
          COALESCE(e.still_url, m.backdrop_url, m.poster_url) AS backdrop_url,
          m.year,
          e.episode_title
        FROM user_watch_progress w
        JOIN admin_torbox_files f ON f.id = w.file_id
        JOIN admin_torbox_torrents t ON t.id = f.torrent_id
        JOIN admin_torbox_accounts a ON a.id = t.torbox_account_id
        JOIN media m ON m.id = f.media_id
        LEFT JOIN tv_episodes e
          ON e.media_id = m.id
         AND e.season_number = f.season_number
         AND e.episode_number = f.episode_number
        WHERE w.user_id = ${userId}
          AND a.is_active = true
          AND w.completed = ${completed}
          AND w.hidden = false
          AND NOT EXISTS (
            SELECT 1
            FROM user_watch_progress hw
            JOIN admin_torbox_files hf ON hf.id = hw.file_id
            WHERE hw.user_id = ${userId}
              AND hw.hidden = true
              AND hw.last_updated >= w.last_updated
              AND hf.media_id = m.id
          )
          AND f.is_hidden = false
          AND m.is_hidden = false
          AND (e.is_hidden IS NULL OR e.is_hidden = false)
          AND f.media_type != 'other'
          ${extraFilter}
        ORDER BY m.id, w.last_updated DESC
      `);

    const [inProgressRes, completedTvRes] = await Promise.all([
      queryWatched(false, sql`AND w.position_seconds > 0`),
      queryWatched(true, sql`AND m.media_type = 'tv'`),
    ]);

    const inProgress = (inProgressRes.rows as unknown as WatchedMediaRow[]) || [];
    const completedTv = (completedTvRes.rows as unknown as WatchedMediaRow[]) || [];
    const completedMediaIds = completedTv.map((row) => row.media_id);
    const tvFiles =
      completedMediaIds.length > 0
        ? await getVisibleTvFiles(userId, completedMediaIds)
        : [];

    const filesByMedia = new Map<number, VisibleTvFileRow[]>();
    for (const f of tvFiles) {
      const arr = filesByMedia.get(f.media_id);
      if (arr) arr.push(f);
      else filesByMedia.set(f.media_id, [f]);
    }

    const toIso = (d: Date | string) =>
      d instanceof Date ? d.toISOString() : new Date(d).toISOString();
    const toMillis = (d: Date | string) =>
      d instanceof Date ? d.getTime() : new Date(d).getTime();

    const completedByShow = new Map<number, WatchedMediaRow>();
    for (const row of completedTv) {
      const existing = completedByShow.get(row.media_id);
      if (!existing || toMillis(row.last_updated) > toMillis(existing.last_updated)) {
        completedByShow.set(row.media_id, row);
      }
    }

    const cards = new Map<string, ContinueWatchingItem>();
    const mergeCard = (key: string, card: ContinueWatchingItem) => {
      const existing = cards.get(key);
      if (!existing || toMillis(card.last_updated) > toMillis(existing.last_updated)) {
        cards.set(key, card);
      }
    };

    for (const row of inProgress) {
      const key =
        row.media_type === "tv" ? `tv:${row.media_id}` : `movie:${row.media_id}`;

      if (row.media_type === "tv") {
        const latestCompleted = completedByShow.get(row.media_id);
        if (
          latestCompleted &&
          toMillis(latestCompleted.last_updated) >= toMillis(row.last_updated)
        ) {
          continue;
        }
      }

      mergeCard(key, {
        file_id: row.file_id,
        media_id: row.media_id,
        title: row.title,
        media_type: row.media_type,
        show_title: row.media_type === "tv" ? row.title : null,
        season_number: row.season_number,
        episode_number: row.episode_number,
        episode_title: row.episode_title,
        poster_url: row.poster_url,
        backdrop_url: row.backdrop_url,
        year: row.year,
        position_seconds: row.position_seconds,
        duration_seconds: row.duration_seconds,
        percent: computePercent(row.position_seconds, row.duration_seconds),
        last_updated: toIso(row.last_updated),
        up_next: false,
      });
    }

    for (const [mediaId, completedRow] of completedByShow) {
      const showFiles = filesByMedia.get(mediaId) || [];
      const next = findNextFromTvFiles(
        showFiles,
        completedRow.season_number ?? 1,
        completedRow.episode_end_number ?? completedRow.episode_number ?? 0
      );
      if (!next) continue;

      const { season, episode } = next;
      const startedFile = showFiles.find(
        (f) =>
          coversEpisode(f, season, episode) && !f.completed && (f.position_seconds ?? 0) > 0
      );
      const file = startedFile ?? next.file;
      const position = startedFile?.position_seconds ?? 0;
      const duration = startedFile?.duration_seconds ?? null;
      mergeCard(`tv:${mediaId}`, {
        file_id: file.file_id,
        media_id: file.media_id,
        title: file.show_title,
        media_type: "tv",
        show_title: file.show_title,
        season_number: season,
        episode_number: episode,
        episode_title: file.episode_title,
        poster_url: file.poster_url,
        backdrop_url: file.still_url || file.backdrop_url || file.poster_url,
        year: file.year,
        position_seconds: position,
        duration_seconds: duration,
        percent: computePercent(position, duration),
        last_updated: toIso(completedRow.last_updated),
        up_next: true,
      });
    }

    return Array.from(cards.values())
      .sort((a, b) => toMillis(b.last_updated) - toMillis(a.last_updated))
      .slice(0, limit);
  } catch (e) {
    dbLog.error({ err: e, userId }, "Failed to fetch continue watching items");
    return [];
  }
}

export async function createIssueReport(params: {
  userId: number;
  category: (typeof issueReports.$inferInsert)["category"];
  title: string;
  description: string;
  mediaId?: number | null;
  fileId?: number | null;
}) {
  const db = getDb();

  let resolvedMediaId: number | null = null;
  let resolvedFileId: number | null = null;
  let mediaTitleSnapshot: string | null = null;
  let fileNameSnapshot: string | null = null;

  if (params.fileId != null) {
    const file = await getAccessibleFileForUser(params.fileId);
    if (!file) {
      return { ok: false as const, error: "Tagged media file not found" };
    }
    resolvedFileId = file.fileId;
    resolvedMediaId = file.mediaId;
    mediaTitleSnapshot = file.mediaTitle;
    fileNameSnapshot = file.filename;
  } else if (params.mediaId != null) {
    const [targetMedia] = await db
      .select({ id: media.id, title: media.title })
      .from(media)
      .where(and(eq(media.id, params.mediaId), eq(media.isHidden, false)))
      .limit(1);

    if (!targetMedia) {
      return { ok: false as const, error: "Tagged media title not found" };
    }
    resolvedMediaId = targetMedia.id;
    mediaTitleSnapshot = targetMedia.title;
  }

  const [created] = await db
    .insert(issueReports)
    .values({
      userId: params.userId,
      category: params.category,
      title: params.title.trim(),
      description: params.description.trim(),
      mediaId: resolvedMediaId,
      fileId: resolvedFileId,
      mediaTitleSnapshot,
      fileNameSnapshot,
      status: "open",
    })
    .returning();

  return { ok: true as const, report: created };
}

export async function getIssueReportsForUser(userId: number) {
  const db = getDb();
  return db
    .select({
      id: issueReports.id,
      category: issueReports.category,
      title: issueReports.title,
      description: issueReports.description,
      mediaId: issueReports.mediaId,
      fileId: issueReports.fileId,
      mediaTitleSnapshot: issueReports.mediaTitleSnapshot,
      status: issueReports.status,
      adminNotes: issueReports.adminNotes,
      resolvedAt: issueReports.resolvedAt,
      resolvedByUsername: admins.username,
      createdAt: issueReports.createdAt,
      updatedAt: issueReports.updatedAt,
    })
    .from(issueReports)
    .leftJoin(admins, eq(issueReports.resolvedByAdminId, admins.id))
    .where(eq(issueReports.userId, userId))
    .orderBy(desc(issueReports.createdAt));
}

export async function getTmdbCatalogAndRequestStatus(
  userId: number,
  items: Array<{ tmdbId: number; mediaType: "movie" | "tv" }>
) {
  const db = getDb();
  if (items.length === 0) {
    return {
      inLibrary: new Map<string, number>(),
      requests: new Map<
        string,
        { requestId: number; status: string; voteCount: number; userVoted: boolean }
      >(),
    };
  }

  const uniqueKeys = new Set<string>();
  const uniqueItems: Array<{ tmdbId: number; mediaType: "movie" | "tv" }> = [];
  for (const item of items) {
    const key = `${item.mediaType}:${item.tmdbId}`;
    if (!uniqueKeys.has(key)) {
      uniqueKeys.add(key);
      uniqueItems.push(item);
    }
  }

  const pairMatch = (
    tmdbIdCol: typeof media.tmdbId | typeof mediaRequests.tmdbId,
    mediaTypeCol: typeof media.mediaType | typeof mediaRequests.mediaType
  ) =>
    or(
      ...uniqueItems.map((i) =>
        and(eq(tmdbIdCol, i.tmdbId), eq(mediaTypeCol, i.mediaType))
      )
    );

  const [libraryRows, requestRows] = await Promise.all([
    db
      .select({
        mediaId: media.id,
        tmdbId: media.tmdbId,
        mediaType: media.mediaType,
      })
      .from(media)
      .innerJoin(adminTorboxFiles, eq(adminTorboxFiles.mediaId, media.id))
      .innerJoin(adminTorboxTorrents, eq(adminTorboxFiles.torrentId, adminTorboxTorrents.id))
      .innerJoin(
        adminTorboxAccounts,
        eq(adminTorboxTorrents.torboxAccountId, adminTorboxAccounts.id)
      )
      .where(
        and(
          pairMatch(media.tmdbId, media.mediaType),
          eq(media.isHidden, false),
          eq(adminTorboxFiles.isHidden, false),
          eq(adminTorboxAccounts.isActive, true)
        )
      ),
    db
      .select({
        id: mediaRequests.id,
        tmdbId: mediaRequests.tmdbId,
        mediaType: mediaRequests.mediaType,
        status: mediaRequests.status,
      })
      .from(mediaRequests)
      .where(pairMatch(mediaRequests.tmdbId, mediaRequests.mediaType)),
  ]);

  const inLibrary = new Map<string, number>();
  for (const row of libraryRows) {
    inLibrary.set(`${row.mediaType}:${row.tmdbId}`, row.mediaId);
  }

  const reqIds = requestRows.map((r) => r.id);
  const voteAggRows =
    reqIds.length > 0
      ? await db
          .select({
            requestId: mediaRequestVotes.requestId,
            count: sql<number>`COUNT(*)::int`,
            userVoted: sql<boolean>`BOOL_OR(${mediaRequestVotes.userId} = ${userId})`,
          })
          .from(mediaRequestVotes)
          .where(inArray(mediaRequestVotes.requestId, reqIds))
          .groupBy(mediaRequestVotes.requestId)
      : [];

  const countsByReq = new Map<number, { count: number; userVoted: boolean }>();
  for (const v of voteAggRows) {
    countsByReq.set(v.requestId, {
      count: v.count,
      userVoted: Boolean(v.userVoted),
    });
  }

  const requests = new Map<
    string,
    { requestId: number; status: string; voteCount: number; userVoted: boolean }
  >();
  for (const req of requestRows) {
    const voteInfo = countsByReq.get(req.id) ?? { count: 1, userVoted: false };
    requests.set(`${req.mediaType}:${req.tmdbId}`, {
      requestId: req.id,
      status: req.status,
      voteCount: Math.max(1, voteInfo.count),
      userVoted: voteInfo.userVoted,
    });
  }

  return { inLibrary, requests };
}

export async function createOrVoteMediaRequest(
  params: {
    userId: number;
    tmdbId: number;
    mediaType: "movie" | "tv";
    title: string;
    year?: string | null;
    posterUrl?: string | null;
    backdropUrl?: string | null;
    overview?: string | null;
    userNote?: string | null;
  },
  dbOverride?: RelayDatabase
) {
  const db = dbOverride ?? getDb();

  const [available] = await db
    .select({ mediaId: media.id })
    .from(media)
    .innerJoin(adminTorboxFiles, eq(adminTorboxFiles.mediaId, media.id))
    .innerJoin(adminTorboxTorrents, eq(adminTorboxFiles.torrentId, adminTorboxTorrents.id))
    .innerJoin(
      adminTorboxAccounts,
      eq(adminTorboxTorrents.torboxAccountId, adminTorboxAccounts.id)
    )
    .where(
      and(
        eq(media.tmdbId, params.tmdbId),
        eq(media.mediaType, params.mediaType),
        eq(media.isHidden, false),
        eq(adminTorboxFiles.isHidden, false),
        eq(adminTorboxAccounts.isActive, true)
      )
    )
    .limit(1);

  if (available) {
    return { outcome: "in_library" as const, mediaId: available.mediaId };
  }

  return db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(mediaRequests)
      .values({
        tmdbId: params.tmdbId,
        mediaType: params.mediaType,
        title: params.title.trim(),
        year: params.year ?? null,
        posterUrl: params.posterUrl ?? null,
        backdropUrl: params.backdropUrl ?? null,
        overview: params.overview ?? null,
        requestedByUserId: params.userId,
        status: "pending",
      })
      .onConflictDoNothing({
        target: [mediaRequests.tmdbId, mediaRequests.mediaType],
      })
      .returning();

    let requestRow = inserted;
    const isNewRequest = !!inserted;

    if (!requestRow) {
      const [existing] = await tx
        .select()
        .from(mediaRequests)
        .where(
          and(
            eq(mediaRequests.tmdbId, params.tmdbId),
            eq(mediaRequests.mediaType, params.mediaType)
          )
        )
        .limit(1);
      requestRow = existing;
    }

    if (!requestRow) {
      throw new Error("Failed to resolve media request record");
    }

    const noteTrimmed = params.userNote?.trim() || null;
    const voteInsert = tx.insert(mediaRequestVotes).values({
      requestId: requestRow.id,
      userId: params.userId,
      userNote: noteTrimmed,
    });

    if (params.userNote != null) {
      await voteInsert.onConflictDoUpdate({
        target: [mediaRequestVotes.requestId, mediaRequestVotes.userId],
        set: { userNote: noteTrimmed },
      });
    } else {
      await voteInsert.onConflictDoNothing({
        target: [mediaRequestVotes.requestId, mediaRequestVotes.userId],
      });
    }

    const [{ count }] = await tx
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(mediaRequestVotes)
      .where(eq(mediaRequestVotes.requestId, requestRow.id));

    return {
      outcome: isNewRequest ? ("created" as const) : ("already_requested" as const),
      request: requestRow,
      voteCount: count ?? 1,
    };
  });
}

export async function getMediaRequestsForUser(userId: number) {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      r.id,
      r.tmdb_id,
      r.media_type,
      r.title,
      r.year,
      r.poster_url,
      r.backdrop_url,
      r.overview,
      r.status,
      r.admin_notes,
      r.fulfilled_media_id,
      r.fulfilled_at,
      r.created_at,
      r.updated_at,
      uv.user_note AS my_note,
      (uv.user_id IS NOT NULL OR r.requested_by_user_id = ${userId}) AS is_mine,
      (SELECT COUNT(*)::int FROM media_request_votes v WHERE v.request_id = r.id) AS vote_count
    FROM media_requests r
    LEFT JOIN media_request_votes uv
      ON uv.request_id = r.id AND uv.user_id = ${userId}
    ORDER BY r.updated_at DESC
  `);
  return result.rows;
}
