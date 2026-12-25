"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Film,
  Flag,
  MessageSquare,
  Plus,
  RefreshCw,
  Wrench,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { IssueCardSkeleton } from "@/components/skeletons";
import { ReportIssueDialog } from "@/components/report-issue-dialog";
import { clearPersistedUserData } from "@/lib/store";
import type { IssueCategory, IssueStatus } from "@/lib/db/schema";
import { cleanErrorMessage, cn, safeParseJson } from "@/lib/utils";

interface IssueReportItem {
  id: number;
  category: IssueCategory;
  title: string;
  description: string;
  mediaId: number | null;
  fileId: number | null;
  mediaTitleSnapshot: string | null;
  fileNameSnapshot: string | null;
  status: IssueStatus;
  adminNotes: string | null;
  resolvedAt: string | null;
  resolvedByUsername: string | null;
  createdAt: string;
  updatedAt: string;
}

const CATEGORY_LABELS: Record<IssueCategory, string> = {
  playback_failure: "Playback Failure",
  audio_subtitle: "Audio / Subtitle",
  wrong_metadata: "Wrong Metadata",
  buffering: "Buffering",
  other: "Other",
};

const STATUS_META: Record<
  IssueStatus,
  { label: string; badgeClass: string; icon: typeof Clock }
> = {
  open: {
    label: "Open",
    badgeClass: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    icon: Clock,
  },
  in_progress: {
    label: "In Progress",
    badgeClass: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    icon: Wrench,
  },
  resolved: {
    label: "Resolved",
    badgeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    icon: CheckCircle2,
  },
  closed: {
    label: "Closed",
    badgeClass: "bg-muted text-muted-foreground border-border",
    icon: XCircle,
  },
};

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

export function IssuesView() {
  const [reports, setReports] = useState<IssueReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | IssueStatus>("all");
  const [dialogOpen, setDialogOpen] = useState(false);

  const loadReports = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const res = await fetch("/api/issues", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        await clearPersistedUserData();
        window.location.href = "/login";
        return;
      }
      const { ok, data, error } = await safeParseJson<{ reports?: IssueReportItem[] }>(
        res,
        "Failed to load issue reports"
      );
      if (!ok || !data) {
        toast.error("Could not load issues", {
          description: cleanErrorMessage(error),
        });
        return;
      }
      setReports(data.reports ?? []);
    } catch {
      toast.error("Network error while loading issues");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadReports();
    });
    return () => {
      cancelled = true;
    };
  }, [loadReports]);

  const counts = useMemo(() => {
    const map: Record<"all" | IssueStatus, number> = {
      all: reports.length,
      open: 0,
      in_progress: 0,
      resolved: 0,
      closed: 0,
    };
    for (const r of reports) {
      map[r.status] = (map[r.status] ?? 0) + 1;
    }
    return map;
  }, [reports]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-[84px] pb-6 md:px-6 md:pt-[88px] md:pb-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Flag size={22} className="text-foreground" />
            My Issues
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track playback, subtitle, metadata, or site issue reports and admin responses.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadReports(true)}
            disabled={isRefreshing}
            className="gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setDialogOpen(true)}
            className="gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            Report Issue
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
        {(["all", "open", "in_progress", "resolved", "closed"] as const).map((key) => {
          const active = statusFilter === key;
          const label = key === "all" ? "All" : STATUS_META[key].label;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/70 text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <span>{label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                  active ? "bg-primary-foreground/20" : "bg-background/60"
                )}
              >
                {counts[key]}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <IssueCardSkeleton count={4} />
      ) : filtered.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <Flag size={36} className="text-muted-foreground/40 mb-3" />
            <p className="text-base font-semibold">
              {reports.length === 0
                ? "No issue reports yet"
                : "No issues match this filter"}
            </p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              {reports.length === 0
                ? "You can report broken links, bad subtitles, or site bugs from any movie/episode card or right here."
                : "Try selecting a different status filter above."}
            </p>
            {reports.length === 0 && (
              <Button
                type="button"
                size="sm"
                onClick={() => setDialogOpen(true)}
                className="mt-4 gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                Report an Issue
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((report) => {
            const statusMeta = STATUS_META[report.status];
            const StatusIcon = statusMeta.icon;

            return (
              <Card
                key={report.id}
                className="border-border/50 bg-card/60 backdrop-blur-sm transition-colors hover:border-border"
              >
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={cn("gap-1 font-medium", statusMeta.badgeClass)}
                      >
                        <StatusIcon size={12} />
                        {statusMeta.label}
                      </Badge>
                      <Badge variant="secondary" className="text-[11px] font-medium">
                        {CATEGORY_LABELS[report.category]}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Submitted {formatDate(report.createdAt)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-base font-semibold leading-snug text-foreground">
                      {report.title}
                    </h2>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                      {report.description}
                    </p>
                  </div>

                  {(report.mediaTitleSnapshot || report.fileNameSnapshot) && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                      <Film size={13} className="text-foreground shrink-0" />
                      {report.mediaTitleSnapshot && (
                        <span className="font-medium text-foreground">
                          {report.mediaTitleSnapshot}
                        </span>
                      )}
                      {report.fileNameSnapshot && (
                        <span className="truncate max-w-full font-mono text-[11px] opacity-80">
                          {report.fileNameSnapshot}
                        </span>
                      )}
                    </div>
                  )}

                  {report.adminNotes && (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <MessageSquare size={12} />
                          Admin Note
                          {report.resolvedByUsername
                            ? ` · ${report.resolvedByUsername}`
                            : ""}
                        </span>
                        {report.resolvedAt && (
                          <span className="text-[11px] text-muted-foreground">
                            {formatDate(report.resolvedAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-foreground/90 whitespace-pre-wrap">
                        {report.adminNotes}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ReportIssueDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={() => void loadReports(true)}
      />
    </div>
  );
}
