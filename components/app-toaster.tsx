"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
} from "lucide-react";
import { Toaster } from "sonner";

export function AppToaster() {
  return (
    <Toaster
      theme="dark"
      position="bottom-right"
      gap={10}
      offset={20}
      mobileOffset={16}
      closeButton
      icons={{
        success: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-300">
            <CheckCircle2 size={15} />
          </span>
        ),
        error: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--destructive)_16%,transparent)] text-[var(--destructive)]">
            <AlertCircle size={15} />
          </span>
        ),
        warning: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-300">
            <AlertTriangle size={15} />
          </span>
        ),
        info: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.07] text-foreground">
            <Info size={15} />
          </span>
        ),
        loading: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.07] text-foreground">
            <Loader2 size={15} className="animate-spin" />
          </span>
        ),
      }}
    />
  );
}
