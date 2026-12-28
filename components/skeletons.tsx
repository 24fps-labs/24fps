import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

const TITLE_WIDTHS = ["w-4/5", "w-3/5", "w-11/12", "w-2/3", "w-3/4"];

export function LoginFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading sign in"
      className="relative z-10 w-full max-w-[420px] flex flex-col items-center"
    >
      <span className="sr-only">Loading...</span>
      <Skeleton className="mb-7 sm:mb-8 w-20 sm:w-[92px] aspect-[945/834] rounded-2xl bg-foreground/[0.06]" />

      <div className="w-full rounded-2xl border-0 bg-[var(--menu-surface)] backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--menu-shadow)]">
        <div className="flex flex-col items-center space-y-2 px-6 pt-7 pb-5 sm:px-7">
          <Skeleton className="h-7 w-40 rounded-md" />
          <Skeleton className="h-4 w-64 max-w-full rounded-md" />
        </div>

        <div className="space-y-5 px-6 pb-7 sm:px-7">
          <div className="grid h-10 w-full grid-cols-2 gap-1 rounded-xl bg-muted/80 p-1">
            <Skeleton className="h-full w-full rounded-lg" />
            <Skeleton className="h-full w-full rounded-lg bg-transparent" />
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
          </div>

          <Skeleton className="mt-1 h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function LoginSkeleton() {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 sm:p-6 bg-background relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,transparent_0%,rgba(0,0,0,0.42)_100%)]" />
        <div className="absolute -bottom-48 left-1/2 h-[320px] w-[620px] -translate-x-1/2 rounded-full bg-primary/6 blur-[110px]" />
      </div>
      <LoginFormSkeleton />
    </div>
  );
}

export function NavbarSkeleton({ variant = "bar" }: { variant?: "split" | "bar" }) {
  if (variant === "split") {
    return (
      <header
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-4 md:px-6"
      >
        <div className="flex w-full items-center justify-between gap-1.5 rounded-2xl bg-[var(--menu-surface)] px-1.5 py-1.5 backdrop-blur-md [box-shadow:var(--nav-shadow-idle)] min-[560px]:gap-3 min-[560px]:bg-transparent min-[560px]:p-0 min-[560px]:shadow-none min-[560px]:backdrop-blur-none">
          <div className="flex items-center gap-1 rounded-2xl bg-transparent p-0 min-[560px]:bg-[var(--menu-surface)] min-[560px]:p-[5px] min-[560px]:backdrop-blur-md sm:min-[560px]:backdrop-blur-2xl min-[560px]:[box-shadow:var(--nav-shadow-idle)]">
            <Skeleton className="ml-1 mr-1 h-[20px] w-[23px] rounded-md min-[560px]:ml-1.5 min-[560px]:mr-[11px] min-[560px]:h-[22px] min-[560px]:w-[25px]" />
            <div className="flex items-center gap-0.5 rounded-xl bg-muted/80 p-0.5 min-[560px]:gap-1 min-[560px]:rounded-none min-[560px]:bg-transparent min-[560px]:p-0">
              <Skeleton className="h-[30px] w-[78px] rounded-lg min-[560px]:w-20" />
              <Skeleton className="h-[30px] w-[74px] rounded-lg" />
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-2xl bg-transparent p-0 min-[560px]:bg-[var(--menu-surface)] min-[560px]:p-1 min-[560px]:backdrop-blur-md sm:min-[560px]:backdrop-blur-2xl min-[560px]:[box-shadow:var(--nav-shadow-idle)]">
            <Skeleton className="h-9 w-9 rounded-xl min-[560px]:h-8 min-[560px]:w-8" />
            <Skeleton className="h-9 w-14 rounded-full min-[560px]:h-8 min-[560px]:w-12" />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3 sm:px-4"
    >
      <div className="flex w-full max-w-[1080px] items-center justify-between gap-3 rounded-2xl bg-[var(--menu-surface)] px-2 py-1.5 backdrop-blur-md sm:backdrop-blur-2xl [box-shadow:var(--nav-shadow-idle)]">
        <div className="flex flex-1 items-center justify-between gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <Skeleton className="ml-1.5 h-[22px] w-[25px] rounded-md" />
            <div className="flex items-center gap-1 rounded-xl bg-muted/80 p-[3px] shrink-0">
              <Skeleton className="h-[30px] w-20 rounded-lg" />
              <Skeleton className="h-[30px] w-[74px] rounded-lg" />
            </div>
          </div>
          <Skeleton className="hidden sm:block h-9 flex-1 max-w-sm rounded-xl" />
          <Skeleton className="sm:hidden h-9 w-9 rounded-xl shrink-0" />
        </div>
        <Skeleton className="h-9 w-9 sm:w-28 rounded-xl shrink-0" />
      </div>
    </header>
  );
}

interface LibraryGridSkeletonProps {
  count?: number;
}

export function LibraryGridSkeleton({
  count = 10,
}: LibraryGridSkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading library"
      className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5"
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="relative aspect-2/3 w-full overflow-hidden rounded-xl bg-card"
        >
          <Skeleton className="h-full w-full rounded-none" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/70 via-black/30 to-transparent pt-16 pb-3 px-3.5 space-y-1.5">
            <Skeleton
              className={`h-4 rounded-md bg-white/15 ${TITLE_WIDTHS[i % TITLE_WIDTHS.length]}`}
            />
            <Skeleton className="h-3 w-10 rounded-md bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HeroBannerSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading featured media"
      className="relative h-[460px] sm:h-[540px] lg:h-[640px] w-full overflow-hidden bg-background"
    >
      <span className="sr-only">Loading featured media...</span>
      <Skeleton className="h-full w-full rounded-none bg-foreground/[0.06]" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 sm:h-64 bg-linear-to-t from-background via-background/45 to-transparent"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 md:px-6 pb-2 sm:pb-3">
        <div className="flex w-full items-end justify-between gap-6">
          <div className="min-w-0 max-w-xl flex-1 space-y-3 pb-5 sm:pb-7">
            <div className="flex items-center gap-2">
              <Skeleton className="h-3.5 w-14 rounded-md bg-white/15" />
              <Skeleton className="h-3.5 w-10 rounded-md bg-white/10" />
            </div>
            <Skeleton className="h-9 sm:h-11 w-3/4 max-w-md rounded-lg bg-white/15" />
            <div className="space-y-2 max-w-lg">
              <Skeleton className="h-3.5 w-full rounded-md bg-white/10" />
              <Skeleton className="h-3.5 w-4/5 rounded-md bg-white/10" />
            </div>
            <Skeleton className="h-9 w-28 rounded-xl bg-white/15" />
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pb-1">
            <Skeleton className="h-1.5 w-6 rounded-full bg-white/25" />
            <Skeleton className="h-1.5 w-1.5 rounded-full bg-white/15" />
            <Skeleton className="h-1.5 w-1.5 rounded-full bg-white/15" />
            <Skeleton className="h-1.5 w-1.5 rounded-full bg-white/15" />
            <Skeleton className="h-1.5 w-1.5 rounded-full bg-white/15" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function RequestCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading requests"
      className="grid grid-cols-1 md:grid-cols-2 gap-3"
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex gap-3.5 rounded-xl border border-border/50 bg-card/60 p-4"
        >
          <Skeleton className="w-16 h-24 shrink-0 rounded-lg" />
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-5 w-12 rounded-full" />
                </div>
                <Skeleton className="h-3 w-16 rounded-md" />
              </div>
              <Skeleton className="h-4 w-3/4 rounded-md" />
              <Skeleton className="h-3 w-1/2 rounded-md" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-16 rounded-md" />
              <Skeleton className="h-7 w-24 rounded-md" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function IssueCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading issues"
      className="space-y-3"
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-border/50 bg-card/60 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <Skeleton className="h-3 w-28 rounded-md" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-2/3 rounded-md" />
            <Skeleton className="h-3.5 w-full rounded-md" />
            <Skeleton className="h-3.5 w-4/5 rounded-md" />
          </div>
          <Skeleton className="h-8 w-64 max-w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading settings"
      className="mx-auto w-full max-w-6xl px-4 pt-[84px] pb-8 md:px-6 md:pt-[88px]"
    >
      <span className="sr-only">Loading settings...</span>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5">
          <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4 space-y-2">
            <Skeleton className="h-5 w-28 rounded-md" />
            <Skeleton className="h-3.5 w-48 rounded-md" />
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-6">
            <div className="space-y-2.5">
              <Skeleton className="h-3.5 w-20 rounded-md" />
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Skeleton className="h-10 flex-1 rounded-md" />
                <Skeleton className="h-10 w-20 rounded-md shrink-0" />
              </div>
              <Skeleton className="h-3 w-4/5 rounded-md" />
            </div>
            <Separator className="bg-border/60" />
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-36 rounded-md" />
                <Skeleton className="h-3 w-5/6 rounded-md" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-32 rounded-md" />
                <Skeleton className="h-10 w-full rounded-md" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-10 w-full rounded-md" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-28 rounded-md" />
                  <Skeleton className="h-10 w-full rounded-md" />
                </div>
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-36 rounded-md" />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4 space-y-2">
              <Skeleton className="h-5 w-36 rounded-md" />
              <Skeleton className="h-3.5 w-56 rounded-md" />
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-xl" />
                ))}
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-36 rounded-md" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4 space-y-2">
              <Skeleton className="h-5 w-28 rounded-md" />
              <Skeleton className="h-3.5 w-64 rounded-md" />
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
              <Skeleton className="h-[62px] w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function AppearanceSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading appearance settings"
      className="mx-auto w-full max-w-6xl px-4 pt-[84px] pb-10 md:px-6 md:pt-[88px]"
    >
      <span className="sr-only">Loading appearance...</span>
      <div className="flex items-center justify-between gap-3 mb-6">
        <Skeleton className="h-7 w-40 rounded-md" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {[3, 5, 2, 1].map((rowCount, groupIdx) => (
            <Card key={groupIdx}>
              <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
                <Skeleton className="h-4 w-36 rounded-md" />
              </CardHeader>
              <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0 space-y-2.5">
                {Array.from({ length: rowCount }).map((_, i) => (
                  <Skeleton key={i} className="h-[62px] w-full rounded-xl" />
                ))}
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="lg:col-span-5">
          <Card>
            <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3 space-y-2">
              <Skeleton className="h-5 w-28 rounded-md" />
              <Skeleton className="h-3.5 w-52 rounded-md" />
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
              <Skeleton className="h-[420px] w-full rounded-2xl" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
