import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { sanitizeRedirectPath } from "@/lib/auth-utils";
import { LoginForm } from "@/components/login-form";
import { LoginFormSkeleton } from "@/components/skeletons";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const user = await getAuthenticatedUser();
  const params = await searchParams;
  const destination = sanitizeRedirectPath(params?.redirect);

  if (user && user.status === "active") {
    redirect(destination);
  }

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

      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
