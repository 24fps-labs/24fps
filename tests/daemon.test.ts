import { describe, expect, test } from "bun:test";
import { playViaDaemon, syncplayViaDaemon } from "../lib/daemon";

async function withMockedFetch<T>(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  fn: () => Promise<T>
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler as typeof fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

describe("Aemond daemon launch confirmation", () => {
  test("playViaDaemon succeeds only when daemon returns ok and status === 'launched'", async () => {
    await withMockedFetch(
      async () =>
        new Response(
          JSON.stringify({
            status: "launched",
            player: "mpv",
            progressSync: false,
            warning: "No DAEMON_KEY is set in Aemond .env — Continue Watching won't update.",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        ),
      async () => {
        const res = await playViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.data.progressSync).toBe(false);
          expect(res.data.warning).toContain("DAEMON_KEY");
        }
      }
    );

    await withMockedFetch(
      async () =>
        new Response(JSON.stringify({ status: "launched", player: "mpv" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      async () => {
        const res = await playViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(true);
      }
    );

    await withMockedFetch(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      async () => {
        const res = await playViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.reachable).toBe(true);
        }
      }
    );

    await withMockedFetch(
      async () =>
        new Response(JSON.stringify({ error: "MPV is not installed" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      async () => {
        const res = await playViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.reachable).toBe(true);
          expect(res.error).toContain("MPV is not installed");
        }
      }
    );

    await withMockedFetch(
      async () => {
        throw new Error("fetch failed: ECONNREFUSED 127.0.0.1:9070");
      },
      async () => {
        const res = await playViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.reachable).toBe(false);
        }
      }
    );
  });

  test("syncplayViaDaemon requires status === 'launched' and preserves room", async () => {
    await withMockedFetch(
      async () =>
        new Response(JSON.stringify({ status: "launched", player: "mpv", room: "movie-night" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      async () => {
        const res = await syncplayViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.data.room).toBe("movie-night");
        }
      }
    );

    await withMockedFetch(
      async () =>
        new Response(JSON.stringify({ room: "movie-night" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      async () => {
        const res = await syncplayViaDaemon({ player: "mpv", url: "https://example.test/v.mp4" });
        expect(res.ok).toBe(false);
      }
    );
  });
});
