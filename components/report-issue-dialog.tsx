"use client";

import { useState } from "react";
import { ChevronDown, Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ISSUE_CATEGORIES, type IssueCategory } from "@/lib/db/schema";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

const CATEGORY_LABELS: Record<IssueCategory, string> = {
  playback_failure: "Playback Failure",
  audio_subtitle: "Audio / Subtitle Issue",
  wrong_metadata: "Wrong Metadata / Poster",
  buffering: "Slow / Buffering",
  other: "Other Issue",
};

interface ReportIssueDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mediaId?: number | null;
  fileId?: number | null;
  mediaLabel?: string;
  onSuccess?: () => void;
}

export function ReportIssueDialog({
  open,
  onOpenChange,
  mediaId = null,
  fileId = null,
  mediaLabel,
  onSuccess,
}: ReportIssueDialogProps) {
  const defaultCategory: IssueCategory = mediaId || fileId ? "playback_failure" : "other";
  const targetKey = `${open ? 1 : 0}:${mediaId ?? ""}:${fileId ?? ""}`;
  const [categoryState, setCategoryState] = useState<{
    key: string;
    value: IssueCategory;
  } | null>(null);
  const category = categoryState?.key === targetKey ? categoryState.value : defaultCategory;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title,
          description,
          media_id: mediaId,
          file_id: fileId,
        }),
      });
      const { ok, error } = await safeParseJson(res, "Failed to submit issue report");
      if (!ok) {
        toast.error("Report failed", { description: cleanErrorMessage(error) });
        return;
      }

      toast.success("Issue reported", {
        description: "Administrators have been notified.",
      });
      setCategoryState(null);
      setTitle("");
      setDescription("");
      onOpenChange(false);
      onSuccess?.();
    } catch {
      toast.error("Network error while submitting report");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-h-[90vh] overflow-y-auto sm:max-w-md rounded-2xl border-0 bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag size={16} className="shrink-0 text-foreground" />
            Report an Issue
          </DialogTitle>
          {mediaLabel && (
            <DialogDescription className="flex flex-col gap-1 pt-1">
              <span className="text-xs text-muted-foreground">Tagged media</span>
              <span
                title={mediaLabel}
                className="block w-full truncate rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 font-mono text-[11px] text-foreground/90"
              >
                {mediaLabel}
              </span>
            </DialogDescription>
          )}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="min-w-0 space-y-4 mt-2">
          <div className="space-y-1.5">
            <label htmlFor="issue-category" className="text-xs font-medium text-muted-foreground">
              Category
            </label>
            <div className="relative">
              <select
                id="issue-category"
                value={category}
                onChange={(e) =>
                  setCategoryState({
                    key: targetKey,
                    value: e.target.value as IssueCategory,
                  })
                }
                className="w-full h-9 appearance-none rounded-md border border-input bg-background pl-3 pr-9 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isSubmitting}
              >
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="issue-title" className="text-xs font-medium text-muted-foreground">
              Summary
            </label>
            <Input
              id="issue-title"
              placeholder="e.g. Audio out of sync or link broken"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              minLength={3}
              maxLength={160}
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="issue-description" className="text-xs font-medium text-muted-foreground">
              Details
            </label>
            <textarea
              id="issue-description"
              placeholder="Describe what happened..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              minLength={10}
              maxLength={2000}
              rows={4}
              required
              disabled={isSubmitting}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="gap-2">
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              Submit Report
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
