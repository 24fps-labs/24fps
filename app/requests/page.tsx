import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { TopNavbar } from "@/components/top-navbar";
import { RequestsView } from "@/components/requests-view";

export default async function RequestsPage() {
  const user = await getAuthenticatedUser();
  if (!user || user.status !== "active") {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopNavbar username={user.username} />
      <main className="flex-1">
        <RequestsView />
      </main>
    </div>
  );
}
