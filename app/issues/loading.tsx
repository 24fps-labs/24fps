import { Skeleton } from "@/components/ui/skeleton";
import {
  IssueCardSkeleton,
  LoginSkeleton,
  NavbarSkeleton,
} from "@/components/skeletons";
import { hasValidSessionCookie } from "@/lib/session";

export default async function IssuesLoading() {
  if (!(await hasValidSessionCookie())) {
    return <LoginSkeleton />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <NavbarSkeleton />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-4xl px-4 pt-[84px] pb-6 md:px-6 md:pt-[88px] md:pb-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-7 w-36 rounded-md" />
              <Skeleton className="h-4 w-80 max-w-full rounded-md" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-9 w-24 rounded-md" />
              <Skeleton className="h-9 w-32 rounded-md" />
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-20 rounded-xl shrink-0" />
            ))}
          </div>

          <IssueCardSkeleton count={4} />
        </div>
      </main>
    </div>
  );
}
