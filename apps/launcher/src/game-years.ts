/**
 * The year each game first came out, by its slug, for sorting the library by release date (sort.ts). The catalog's
 * apps don't carry it, only its game pages (client.game), so it's asked for each game once, a few at a time, and only
 * while a release date sort is on; kept on this device after. A game the catalog has no year for is null.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { Client } from "@quiverlauncher/api";

const KEY = "quiver.gameYears";
/** How many games are asked about at once. */
const AT_ONCE = 4;

function load(): Record<string, number | null> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

let years = load();
/** Slugs whose lookup failed this session: kept in memory as `null` so release-date sorting never hangs forever, without persisting transient errors to localStorage. */
const failed = new Set<string>();
const asking = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));
let current: Record<string, number | null> = years;
const snapshot = () => current;

let pendingPersist: Record<string, number | null> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  flushTimer = null;
  if (Object.keys(pendingPersist).length) {
    years = { ...years, ...pendingPersist };
    pendingPersist = {};
    try {
      localStorage.setItem(KEY, JSON.stringify(years));
    } catch {
      // Kept for this run only.
    }
  }
  const next: Record<string, number | null> = { ...years };
  for (const slug of failed) if (!(slug in next)) next[slug] = null;
  current = next;
  for (const listener of listeners) listener();
}

function scheduleFlush() {
  if (flushTimer === null) flushTimer = setTimeout(flush, 60);
}

/** The years known so far; with `wanted`, the games in `slugs` not known yet are asked for. */
export function useGameYears(client: Client, slugs: readonly string[], wanted: boolean): Record<string, number | null> {
  const known = useSyncExternalStore(subscribe, snapshot);
  const missing = wanted ? [...new Set(slugs)].filter((slug) => slug && !(slug in known) && !asking.has(slug)) : [];
  const key = missing.join(" ");
  useEffect(() => {
    if (!missing.length) return;
    missing.forEach((slug) => asking.add(slug));
    let next = 0;
    const work = async () => {
      while (next < missing.length) {
        const slug = missing[next++];
        const detail = await client.game(slug).catch(() => undefined);
        asking.delete(slug);
        if (detail !== undefined) {
          failed.delete(slug);
          pendingPersist[slug] = detail?.game.year ?? null;
        } else {
          failed.add(slug);
        }
        scheduleFlush();
      }
    };
    void Promise.all(Array.from({ length: Math.min(AT_ONCE, missing.length) }, work)).then(() => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flush();
      }
    });
  }, [client, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return known;
}
