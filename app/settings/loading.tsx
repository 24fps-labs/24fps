import {
  LoginSkeleton,
  NavbarSkeleton,
  SettingsSkeleton,
} from "@/components/skeletons";
import { hasValidSessionCookie } from "@/lib/session";

export default async function SettingsLoading() {
  if (!(await hasValidSessionCookie())) {
    return <LoginSkeleton />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <NavbarSkeleton />
      <main className="flex-1">
        <SettingsSkeleton />
      </main>
    </div>
  );
}
