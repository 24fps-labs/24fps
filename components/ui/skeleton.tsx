import * as React from "react"
import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "skeleton-shimmer rounded-lg bg-foreground/[0.08]",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
