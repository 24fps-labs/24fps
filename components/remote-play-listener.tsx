"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { playViaDaemon, toastDaemonPlayResult } from "@/lib/daemon";

export function RemotePlayListener() {
    const pathname = usePathname();

    useEffect(() => {
        if (pathname === "/login") return;

        const es = new EventSource("/api/remote-control");

        es.onmessage = async (event) => {
            try {
                const payload = JSON.parse(event.data);
                const player = typeof payload?.player === "string" ? payload.player : "vlc";
                const result = await playViaDaemon({ ...payload, player });
                toastDaemonPlayResult(player, result);
            } catch (err) {
                console.error("Remote play error:", err);
            }
        };

        return () => es.close();
    }, [pathname]);

    return null;
}