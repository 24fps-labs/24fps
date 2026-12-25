import { redirect } from "next/navigation";
import { getAuthenticatedUserWithSession } from "@/lib/api-auth";
import { formatDaemonKey } from "@/lib/crypto";
import { TopNavbar } from "@/components/top-navbar";
import { SettingsClient } from "@/components/settings-client";

export default async function SettingsPage() {
  const { session, user } = await getAuthenticatedUserWithSession();
  if (!user || user.status !== "active") {
    redirect("/login");
  }

  const initialPlayerProtocol = user.preferredPlayer || session.playerProtocol || "vlc";
  const daemonKey = formatDaemonKey(user.id, user.sessionVersion);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopNavbar username={user.username} />
      <main className="flex-1">
        <SettingsClient
          initialUsername={user.username}
          initialPlayerProtocol={initialPlayerProtocol}
          daemonKey={daemonKey}
        />
      </main>
    </div>
  );
}
