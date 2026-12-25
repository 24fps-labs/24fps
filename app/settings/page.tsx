import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { getSession } from "@/lib/session";
import { TopNavbar } from "@/components/top-navbar";
import { SettingsClient } from "@/components/settings-client";

export default async function SettingsPage() {
  const user = await getAuthenticatedUser();
  if (!user || user.status !== "active") {
    redirect("/login");
  }

  const session = await getSession();
  const initialPlayerProtocol = user.preferredPlayer || session.playerProtocol || "vlc";

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopNavbar username={user.username} />
      <main className="flex-1">
        <SettingsClient
          initialUsername={user.username}
          initialPlayerProtocol={initialPlayerProtocol}
        />
      </main>
    </div>
  );
}
