"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Tag, listTags } from "../lib/api";
import { useHealth } from "./health";
import { ChatIcon, CortexMark, LibraryIcon } from "./icons";

/** Fired by the library after any change, so the tag list here does not go stale. */
export const LIBRARY_CHANGED = "cortex:library-changed";

const NAV = [
  { href: "/chat", label: "Ask", Icon: ChatIcon },
  { href: "/documents", label: "Library", Icon: LibraryIcon },
];

export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTag = pathname === "/documents" ? searchParams.get("tag") : null;
  const { ready, latencyMs } = useHealth();
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    const load = () =>
      listTags()
        .then(setTags)
        .catch(() => {});
    load();
    window.addEventListener(LIBRARY_CHANGED, load);
    return () => window.removeEventListener(LIBRARY_CHANGED, load);
  }, []);

  return (
    <aside className="side">
      <Link className="brand" href="/chat">
        <span className="brand__mark">
          <CortexMark />
        </span>
        Cortex
      </Link>

      <nav className="side__group" aria-label="Main">
        {NAV.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={`side__item${pathname === href && !activeTag ? " is-active" : ""}`}
          >
            <Icon />
            {label}
          </Link>
        ))}
      </nav>

      {tags.length > 0 && (
        <div className="side__group side__group--tags">
          <div className="side__label">Tags</div>
          {tags.map((tag) => (
            <Link
              key={tag.name}
              href={`/documents?tag=${encodeURIComponent(tag.name)}`}
              className={`side__item${activeTag === tag.name ? " is-active" : ""}`}
            >
              <span className="dot" style={{ background: tagColour(tag.name) }} />
              {tag.name}
              <span className="count">{tag.document_count}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="side__foot">
        <div className="health" title={ready ? "MCP server reachable" : "Waking the MCP server"}>
          <span className={`dot ${ready ? "dot--live" : "dot--warn"}`} />
          <span>{ready ? "MCP server reachable" : "Waking the MCP server"}</span>
          {ready && latencyMs !== null && <span className="mono">{latencyMs} ms</span>}
        </div>
        <div className="side__credit">
          Built by{" "}
          <a href="https://enricozanetti.dev" target="_blank" rel="noopener noreferrer">
            ezan
          </a>
        </div>
      </div>
    </aside>
  );
}

// Muted earth tones that sit on the green-black ground; a tag keeps its colour across
// reloads because the pick is a hash of its name, not its position in the list.
const TAG_COLOURS = ["#9fc7b8", "#c9b48a", "#8fb0c9", "#c99a8f", "#a7b39a", "#b9a3a0", "#8fc2c0"];

export function tagColour(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TAG_COLOURS[hash % TAG_COLOURS.length];
}
