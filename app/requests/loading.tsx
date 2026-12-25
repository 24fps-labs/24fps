import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  LoginSkeleton,
  NavbarSkeleton,
  RequestCardSkeleton,
} from "@/components/skeletons";
import { hasValidSessionCookie } from "@/lib/session";

export default async function RequestsLoading() {
  if (!(await hasValidSessionCookie())) {
    return <LoginSkeleton />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <NavbarSkeleton />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-5xl px-4 pt-[84px] pb-6 md:px-6 md:pt-[88px] md:pb-8 space-y-8">
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-7 w-44 rounded-md" />
                <Skeleton className="h-4 w-80 max-w-full rounded-md" />
              </div>
              <Skeleton className="h-9 w-24 rounded-md self-start sm:self-auto" />
            </div>

            <Card className="border-border/60 bg-card/70">
              <CardContent className="p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <Skeleton className="h-10 w-44 rounded-xl shrink-0" />
                  <Skeleton className="h-10 flex-1 rounded-xl" />
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <Skeleton className="h-6 w-36 rounded-md" />
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-7 w-20 rounded-xl shrink-0" />
                ))}
              </div>
            </div>
            <RequestCardSkeleton count={4} />
          </section>
        </div>
      </main>
    </div>
  );
}
