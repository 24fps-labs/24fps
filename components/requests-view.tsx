"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Film,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  BookmarkPlus,
  ThumbsUp,
  Tv,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RequestCardSkeleton } from "@/components/skeletons";
import { clearPersistedUserData } from "@/lib/store";
import type { MediaCatalogType, RequestStatus } from "@/lib/db/schema";
import { cleanErrorMessage, cn, safeParseJson } from "@/lib/utils";

interface TmdbSearchCandidate {
  tmdb_id: number;
  media_type: MediaCatalogType;
  title: string;
  year: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  in_library_media_id: number | null;
  existing_request: {
    requestId: number;
    status: RequestStatus;
    voteCount: number;
    userVoted: boolean;
  } | null;
}

interface CommunityRequestRow {
  id: number;
  tmdb_id: number;
  media_type: MediaCatalogType;
  title: string;
  year: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  status: RequestStatus;
  admin_notes: string | null;
  fulfilled_media_id: number | null;
  fulfilled_at: string | null;
  created_at: string;
  updated_at: string;
  my_note: string | null;
  is_mine: boolean;
  vote_count: number;
}

interface PendingActionTarget {
  tmdb_id: number;
  media_type: MediaCatalogType;
  title: string;
  year: string | null;
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  isUpvote: boolean;
  initialNote?: string;
}

const STATUS_META: Record<
  RequestStatus,
  { label: string; badgeClass: string; icon: typeof Clock }
> = {
  pending: {
    label: "Pending",
    badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    icon: Clock,
  },
  downloading: {
    label: "Downloading",
    badgeClass: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    icon: Download,
  },
  available: {
    label: "Available",
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    icon: CheckCircle2,
  },
  rejected: {
    label: "Rejected",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/30",
    icon: XCircle,
  },
};

function buildLibraryHref(
  mediaType: MediaCatalogType,
  mediaId: number | null,
  title: string
): string {
  if (mediaType === "tv" && mediaId != null) {
    return `/?tab=tv&showId=${mediaId}`;
  }
  const params = new URLSearchParams({ tab: mediaType === "tv" ? "tv" : "movies" });
  if (title) params.set("q", title);
  return `/?${params.toString()}`;
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function RequestsView() {
  const [searchType, setSearchType] = useState<MediaCatalogType>("movie");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<TmdbSearchCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [requests, setRequests] = useState<CommunityRequestRow[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedFilter, setFeedFilter] = useState<
    "all" | "mine" | "active" | "available" | "rejected"
  >("all");

  const [dialogTarget, setDialogTarget] = useState<PendingActionTarget | null>(null);
  const [userNote, setUserNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);

  const loadRequests = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const res = await fetch("/api/requests", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        await clearPersistedUserData();
        window.location.href = "/login";
        return;
      }
      const { ok, data, error } = await safeParseJson<{
        requests?: CommunityRequestRow[];
      }>(res, "Failed to load media requests");
      if (!ok || !data) {
        toast.error("Could not load requests", {
          description: cleanErrorMessage(error),
        });
        return;
      }
      setRequests(data.requests ?? []);
    } catch {
      toast.error("Network error while loading requests");
    } finally {
      setIsLoadingRequests(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadRequests();
    });
    return () => {
      cancelled = true;
    };
  }, [loadRequests]);

  const runTmdbSearch = useCallback(
    async (queryText: string, type: MediaCatalogType) => {
      const trimmed = queryText.trim();
      searchAbortRef.current?.abort();

      if (trimmed.length < 2) {
        setSearchResults([]);
        setSearchError(null);
        setIsSearching(false);
        return;
      }

      const controller = new AbortController();
      searchAbortRef.current = controller;
      setIsSearching(true);
      setSearchError(null);

      try {
        const params = new URLSearchParams({ query: trimmed, type });
        const res = await fetch(`/api/tmdb/search?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });

        if (res.status === 401 || res.status === 403) {
          await clearPersistedUserData();
          window.location.href = "/login";
          return;
        }

        const { ok, data, error } = await safeParseJson<{
          results?: TmdbSearchCandidate[];
        }>(res, "TMDB search failed");

        if (controller.signal.aborted) return;

        if (!ok || !data) {
          setSearchError(cleanErrorMessage(error));
          setSearchResults([]);
          return;
        }

        setSearchResults(data.results ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSearchError("Network error while searching TMDB");
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    },
    []
  );

  const handleSearchTypeChange = (nextType: MediaCatalogType) => {
    if (nextType === searchType) return;
    searchAbortRef.current?.abort();
    setSearchType(nextType);
    setSearchResults([]);
    setSearchError(null);
    setIsSearching(searchQuery.trim().length >= 2);
  };

  const handleSearchQueryChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    if (nextQuery.trim().length < 2) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearchError(null);
      setIsSearching(false);
    }
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    const timer = setTimeout(() => {
      void runTmdbSearch(trimmed, searchType);
    }, 400);

    return () => clearTimeout(timer);
  }, [searchQuery, searchType, runTmdbSearch]);

  const openActionModal = (target: PendingActionTarget) => {
    setDialogTarget(target);
    setUserNote(target.initialNote ?? "");
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialogTarget) return;
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tmdb_id: dialogTarget.tmdb_id,
          media_type: dialogTarget.media_type,
          title: dialogTarget.title,
          year: dialogTarget.year,
          poster_url: dialogTarget.poster_url,
          backdrop_url: dialogTarget.backdrop_url,
          overview: dialogTarget.overview,
          user_note: userNote.trim() || (dialogTarget.initialNote ? "" : null),
        }),
      });

      const { ok, data, error } = await safeParseJson<{
        outcome?: "in_library" | "created" | "already_requested";
        vote_count?: number;
        message?: string;
      }>(res, "Failed to submit request");

      if (!ok || !data) {
        toast.error("Request failed", {
          description: cleanErrorMessage(error),
        });
        return;
      }

      if (data.outcome === "in_library") {
        toast.info("Already in library", {
          description: data.message || `${dialogTarget.title} is ready to watch.`,
        });
      } else if (data.outcome === "created") {
        toast.success("Request submitted", {
          description: `${dialogTarget.title} has been added to the request queue.`,
        });
      } else {
        toast.success("Vote recorded", {
          description: `${dialogTarget.title} now has ${data.vote_count ?? 1} votes.`,
        });
      }

      setDialogTarget(null);
      setUserNote("");
      await Promise.all([
        loadRequests(true),
        searchQuery.trim().length >= 2
          ? runTmdbSearch(searchQuery, searchType)
          : Promise.resolve(),
      ]);
    } catch {
      toast.error("Network error while submitting request");
    } finally {
      setIsSubmitting(false);
    }
  };

  const feedCounts = useMemo(() => {
    let mine = 0;
    let active = 0;
    let available = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.is_mine) mine += 1;
      if (r.status === "pending" || r.status === "downloading") active += 1;
      if (r.status === "available") available += 1;
      if (r.status === "rejected") rejected += 1;
    }
    return {
      all: requests.length,
      mine,
      active,
      available,
      rejected,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (feedFilter === "mine") return r.is_mine;
      if (feedFilter === "active") {
        return r.status === "pending" || r.status === "downloading";
      }
      if (feedFilter === "available") return r.status === "available";
      if (feedFilter === "rejected") return r.status === "rejected";
      return true;
    });
  }, [requests, feedFilter]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-[84px] pb-6 md:px-6 md:pt-[88px] md:pb-8 space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
              <BookmarkPlus size={22} className="text-foreground" />
              Media Requests
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Search TMDB to request missing titles or upvote existing community requests.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadRequests(true)}
            disabled={isRefreshing}
            className="gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
            <span>Refresh</span>
          </Button>
        </div>

        <Card className="border-border/60 bg-card/90">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="inline-flex items-center gap-1 bg-muted p-1 rounded-xl shrink-0 self-start">
                <Button
                  type="button"
                  size="sm"
                  variant={searchType === "movie" ? "default" : "ghost"}
                  onClick={() => handleSearchTypeChange("movie")}
                  className="gap-1.5 rounded-lg text-xs font-semibold cursor-pointer px-3"
                >
                  <Film size={14} />
                  Movies
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={searchType === "tv" ? "default" : "ghost"}
                  onClick={() => handleSearchTypeChange("tv")}
                  className="gap-1.5 rounded-lg text-xs font-semibold cursor-pointer px-3"
                >
                  <Tv size={14} />
                  TV Shows
                </Button>
              </div>

              <div className="relative flex-1">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => handleSearchQueryChange(e.target.value)}
                  placeholder={`Search TMDB for ${searchType === "movie" ? "movies" : "TV shows"}...`}
                  className="pl-9 pr-9 h-10 bg-background/70 border-border/60 rounded-xl"
                />
                {isSearching ? (
                  <Loader2
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
                  />
                ) : (
                  searchQuery && (
                    <button
                      type="button"
                      onClick={() => handleSearchQueryChange("")}
                      aria-label="Clear TMDB search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  )
                )}
              </div>
            </div>

            {searchError && (
              <p className="text-xs text-destructive font-medium">{searchError}</p>
            )}

            {searchQuery.trim().length >= 2 && !isSearching && !searchError && searchResults.length === 0 && (
              <p className="text-sm text-muted-foreground py-2">
                No TMDB results found for &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            )}

            {isSearching && searchResults.length === 0 && (
              <div className="pt-1">
                <RequestCardSkeleton count={2} />
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {searchResults.map((item) => {
                  const existing = item.existing_request;
                  const statusMeta = existing ? STATUS_META[existing.status] : null;
                  const StatusIcon = statusMeta?.icon;

                  return (
                    <div
                      key={`${item.media_type}:${item.tmdb_id}`}
                      className="flex gap-3 rounded-xl border border-border/50 bg-background/60 p-3 transition-colors hover:border-border"
                    >
                      <div className="w-16 h-24 shrink-0 rounded-lg overflow-hidden bg-muted/40 border border-border/40">
                        {item.poster_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.poster_url}
                            alt={item.title}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            {item.media_type === "tv" ? <Tv size={20} /> : <Film size={20} />}
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold leading-snug line-clamp-1">
                              {item.title}
                            </h3>
                            {item.year && (
                              <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                                {item.year}
                              </span>
                            )}
                          </div>
                          {item.overview && (
                            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                              {item.overview}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {item.in_library_media_id != null ? (
                            <>
                              <Badge
                                variant="outline"
                                className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 gap-1"
                              >
                                <CheckCircle2 size={11} />
                                In Library
                              </Badge>
                              <Button asChild size="sm" variant="secondary" className="h-7 text-xs gap-1">
                                <Link
                                  href={buildLibraryHref(
                                    item.media_type,
                                    item.in_library_media_id,
                                    item.title
                                  )}
                                >
                                  <span>Watch Now</span>
                                  <ExternalLink size={11} />
                                </Link>
                              </Button>
                            </>
                          ) : existing && statusMeta && StatusIcon ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn("gap-1 text-[11px]", statusMeta.badgeClass)}
                                >
                                  <StatusIcon size={11} />
                                  {statusMeta.label}
                                </Badge>
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <ThumbsUp size={11} />
                                  {existing.voteCount}
                                </span>
                              </div>

                              {existing.status !== "rejected" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={existing.userVoted ? "secondary" : "default"}
                                  className="h-7 text-xs gap-1 cursor-pointer"
                                  onClick={() =>
                                    openActionModal({
                                      tmdb_id: item.tmdb_id,
                                      media_type: item.media_type,
                                      title: item.title,
                                      year: item.year,
                                      poster_url: item.poster_url,
                                      backdrop_url: item.backdrop_url,
                                      overview: item.overview,
                                      isUpvote: true,
                                      initialNote:
                                        requests.find(
                                          (r) =>
                                            r.tmdb_id === item.tmdb_id &&
                                            r.media_type === item.media_type
                                        )?.my_note ?? "",
                                    })
                                  }
                                >
                                  <ThumbsUp size={11} />
                                  {existing.userVoted ? "Voted · Edit Note" : "+1 Upvote"}
                                </Button>
                              )}
                            </>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 text-xs gap-1 ml-auto cursor-pointer"
                              onClick={() =>
                                openActionModal({
                                  tmdb_id: item.tmdb_id,
                                  media_type: item.media_type,
                                  title: item.title,
                                  year: item.year,
                                  poster_url: item.poster_url,
                                  backdrop_url: item.backdrop_url,
                                  overview: item.overview,
                                  isUpvote: false,
                                })
                              }
                            >
                              <Plus size={12} />
                              Request Title
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-display font-semibold tracking-tight">
            Request Queue
          </h2>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            {(
              [
                { key: "all", label: "All" },
                { key: "mine", label: "My Requests" },
                { key: "active", label: "Active" },
                { key: "available", label: "Available" },
                { key: "rejected", label: "Rejected" },
              ] as const
            ).map((tab) => {
              const active = feedFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFeedFilter(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/70 text-muted-foreground hover:text-foreground hover:bg-muted"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                      active ? "bg-primary-foreground/20" : "bg-background/60"
                    )}
                  >
                    {feedCounts[tab.key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {isLoadingRequests ? (
          <RequestCardSkeleton count={4} />
        ) : filteredRequests.length === 0 ? (
          <Card className="border-dashed border-border/70 bg-card/40">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <BookmarkPlus size={34} className="text-muted-foreground/40 mb-2.5" />
              <p className="text-base font-semibold">
                {requests.length === 0
                  ? "No requests yet"
                  : "No requests match this filter"}
              </p>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                {requests.length === 0
                  ? "Search TMDB above to request a movie or TV series."
                  : "Switch filters above to see other requests."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRequests.map((req) => {
              const statusMeta = STATUS_META[req.status];
              const StatusIcon = statusMeta.icon;
              const canVote =
                !req.is_mine && req.status !== "rejected" && req.status !== "available";

              return (
                <Card
                  key={req.id}
                  className="border-border/50 bg-card/85 transition-colors hover:border-border"
                >
                  <CardContent className="p-4 flex gap-3.5">
                    <div className="w-16 h-24 shrink-0 rounded-lg overflow-hidden bg-muted/40 border border-border/40">
                      {req.poster_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={req.poster_url}
                          alt={req.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                          {req.media_type === "tv" ? <Tv size={20} /> : <Film size={20} />}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn("gap-1 text-[11px]", statusMeta.badgeClass)}
                            >
                              <StatusIcon size={11} />
                              {statusMeta.label}
                            </Badge>
                            <Badge variant="secondary" className="text-[10px] uppercase">
                              {req.media_type === "tv" ? "TV" : "Movie"}
                            </Badge>
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            {formatDate(req.updated_at)}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold leading-snug line-clamp-1">
                            {req.title}
                            {req.year ? (
                              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                ({req.year})
                              </span>
                            ) : null}
                          </h3>
                          {req.my_note && (
                            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                              Your note: {req.my_note}
                            </p>
                          )}
                          {req.admin_notes && (
                            <p className="text-xs text-foreground mt-1 inline-flex items-start gap-1">
                              <MessageSquare size={11} className="shrink-0 mt-0.5" />
                              <span>{req.admin_notes}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <ThumbsUp size={12} className={req.is_mine ? "text-foreground" : ""} />
                          {req.vote_count} {req.vote_count === 1 ? "vote" : "votes"}
                        </span>

                        {req.status === "available" && req.fulfilled_media_id != null ? (
                          <Button asChild size="sm" variant="secondary" className="h-7 text-xs gap-1">
                            <Link
                              href={buildLibraryHref(
                                req.media_type,
                                req.fulfilled_media_id,
                                req.title
                              )}
                            >
                              <span>Open in Library</span>
                              <ExternalLink size={11} />
                            </Link>
                          </Button>
                        ) : canVote ? (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs gap-1 cursor-pointer"
                            onClick={() =>
                              openActionModal({
                                tmdb_id: req.tmdb_id,
                                media_type: req.media_type,
                                title: req.title,
                                year: req.year,
                                poster_url: req.poster_url,
                                backdrop_url: req.backdrop_url,
                                overview: req.overview,
                                isUpvote: true,
                              })
                            }
                          >
                            <ThumbsUp size={11} />
                            +1 Upvote
                          </Button>
                        ) : req.is_mine && req.status !== "rejected" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs text-foreground hover:text-foreground cursor-pointer"
                            onClick={() =>
                              openActionModal({
                                tmdb_id: req.tmdb_id,
                                media_type: req.media_type,
                                title: req.title,
                                year: req.year,
                                poster_url: req.poster_url,
                                backdrop_url: req.backdrop_url,
                                overview: req.overview,
                                isUpvote: true,
                                initialNote: req.my_note ?? "",
                              })
                            }
                          >
                            {req.my_note ? "Edit Note" : "Add Note"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <Dialog
        open={!!dialogTarget}
        onOpenChange={(open) => {
          if (!open) setDialogTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-background/95 sm:backdrop-blur-xl border-border/60">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dialogTarget?.isUpvote ? (
                <ThumbsUp size={16} className="text-foreground" />
              ) : (
                <BookmarkPlus size={16} className="text-foreground" />
              )}
              {dialogTarget?.isUpvote ? "Upvote Media Request" : "Request Title"}
            </DialogTitle>
            {dialogTarget && (
              <DialogDescription className="truncate">
                {dialogTarget.title}
                {dialogTarget.year ? ` (${dialogTarget.year})` : ""}
              </DialogDescription>
            )}
          </DialogHeader>

          <form onSubmit={handleSubmitRequest} className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <label
                htmlFor="request-note"
                className="text-xs font-medium text-muted-foreground"
              >
                Optional note for administrators
              </label>
              <textarea
                id="request-note"
                placeholder="Preferred quality, audio language, or season details (optional)..."
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                maxLength={500}
                rows={3}
                disabled={isSubmitting}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDialogTarget(null)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="gap-1.5 cursor-pointer">
                {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                {dialogTarget?.isUpvote ? "Submit Vote" : "Submit Request"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
