import {
  HeroBannerSkeleton,
  LibraryGridSkeleton,
  LoginSkeleton,
  NavbarSkeleton,
} from "@/components/skeletons";
import { hasValidSessionCookie } from "@/lib/session";

export default async function Loading() {
  if (!(await hasValidSessionCookie())) {
    return <LoginSkeleton />;
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      <NavbarSkeleton variant="split" />
      <main className="flex-1 overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto pb-6">
          <HeroBannerSkeleton />
          <div className="px-4 md:px-6 pt-5">
            <LibraryGridSkeleton />
          </div>
        </div>
      </main>
    </div>
  );
}
