"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { chatHealth } from "../lib/api";

interface Health {
  /** True once the MCP server has answered through the API. */
  ready: boolean;
  /** Round trip of the last successful probe, for the status card. */
  latencyMs: number | null;
}

const HealthContext = createContext<Health>({ ready: false, latencyMs: null });

export function useHealth(): Health {
  return useContext(HealthContext);
}

/**
 * Wakes the knowledge base and reports when it can answer.
 *
 * It sits in the root layout rather than the chat page so that opening any page starts
 * the cold boot: the free-tier deploy spins both services down when idle, and a visitor
 * who lands on the library first should not pay that delay on their first question.
 */
export function HealthProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<Health>({ ready: false, latencyMs: null });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    // `/chat/health` wakes the MCP server only indirectly, by proxying a probe through
    // the API; when both services are asleep, the API's own cold start can eat that
    // request's budget before the probe reaches a warm MCP server. So alongside the poll,
    // hit the MCP server's own `/healthz` the moment its URL is known. Best-effort: a
    // failure here only means the next tick tries again.
    const wakeMcp = (url: string) => {
      fetch(`${url.replace(/\/+$/, "")}/healthz`, { mode: "no-cors" }).catch(() => {});
    };

    const check = () => {
      const started = performance.now();
      chatHealth()
        .then((result) => {
          if (cancelled) return;
          if (result.mcp_server === "ok") {
            setHealth({ ready: true, latencyMs: Math.round(performance.now() - started) });
          } else {
            if (result.mcp_server_url) wakeMcp(result.mcp_server_url);
            timer = setTimeout(check, 4000);
          }
        })
        .catch(() => {
          if (!cancelled) timer = setTimeout(check, 4000);
        });
    };
    check();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return <HealthContext.Provider value={health}>{children}</HealthContext.Provider>;
}
