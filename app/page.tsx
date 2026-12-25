import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { TopNavbar } from "@/components/top-navbar";
import { FileBrowser } from "@/components/file-browser";

interface HomePageProps {
  searchParams: Promise<{
    tab?: string;
    showId?: string;
    q?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const user = await getAuthenticatedUser();
  if (!user || user.status !== "active") {
    redirect("/login");
  }

  const [session, params] = await Promise.all([getSession(), searchParams]);
  const initialTab =
    params.tab === "tv" ? "tv" : params.tab === "movies" ? "movies" : undefined;
  const parsedShowId =
    params.showId && /^\d+$/.test(params.showId) ? Number(params.showId) : null;
  const initialQuery = typeof params.q === "string" ? params.q.trim() : "";

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      <TopNavbar username={user.username} initialTab={initialTab} />
      <main className="flex-1 overflow-hidden flex flex-col">
        <FileBrowser
          key={`${initialTab ?? ""}:${parsedShowId ?? ""}:${initialQuery}`}
          userId={user.id}
          playerProtocol={user.preferredPlayer || session.playerProtocol || "vlc"}
          initialTab={initialTab}
          initialShowId={parsedShowId}
          initialQuery={initialQuery}
        />
      </main>
    </div>
  );
}
