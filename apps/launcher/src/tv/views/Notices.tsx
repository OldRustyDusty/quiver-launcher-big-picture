/**
 * Errors as they happen: a game that wouldn't start, a download or update that
 * failed. The tile keeps its ⚠ badge; this says what went wrong.
 */
import { useEffect, useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import { AlertTriangle } from "lucide-react";
import { useTv } from "../context";
import { romNeed } from "../programs/romNeed";

const SHOWN_FOR = 7000;

type Notice = { key: number; title: string; text: string };

export function Notices() {
  const { bridge } = useTv();
  const [notices, setNotices] = useState<Notice[]>([]);
  const before = useRef<Map<string, string | undefined> | null>(null);
  const next = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active) clearTimeout(timer);
      active.clear();
    };
  }, []);

  useEffect(() => {
    const was = before.current;
    const fresh: Notice[] = [];
    for (const app of bridge.apps) {
      // Errors already there when TV mode opened aren't news.
      // A game that needs its ROM has its own dialog (programs/RomDialog.tsx).
      // An installed game's error rides along with its state (bridge.ts): a new error is news, whatever the state.
      if (was && app.error && was.get(app.id) !== app.error && romNeed.get()?.id !== app.id) {
        const name = app.title;
        // A crash's message comes from failureLine (game-report.ts: "Crashed…") or legacy session output ("It crashed…").
        const crashed = app.error.startsWith("Crashed") || app.error.startsWith("It crashed");
        const title = !app.installedVersion ? t`${name} didn't install` : app.downloadFailed ? t`${name} didn't update` : crashed ? t`${name} crashed` : t`${name} didn't start`;
        fresh.push({ key: ++next.current, title, text: app.error ?? "" });
      }
    }
    before.current = new Map(bridge.apps.map((a) => [a.id, a.error]));
    if (!fresh.length) return;
    setNotices((n) => [...n, ...fresh].slice(-3));
    const keys = fresh.map((f) => f.key);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setNotices((n) => n.filter((x) => !keys.includes(x.key)));
    }, SHOWN_FOR);
    timers.current.add(timer);
  }, [bridge.apps]);

  return (
    <div className="tv-notices pointer-events-none fixed top-[calc(var(--u)*72)] right-6 z-25 flex max-w-[calc(var(--u)*420)] flex-col gap-2" aria-live="assertive">
      {notices.map((n) => (
        <div
          key={n.key}
          className="tv-notice flex gap-3 rounded-xl border border-[#e38c8766] bg-[#1d1416f2] px-4 py-3 shadow-[0_calc(var(--u)*12)_calc(var(--u)*30)_#000a] animate-[tv-pop_240ms_var(--tv-ease)]"
        >
          <AlertTriangle className="size-[calc(var(--u)*22)] flex-none text-danger" aria-hidden="true" />
          <div className="flex flex-col gap-[calc(var(--u)*3)]">
            <strong className="text-sm">{n.title}</strong>
            {n.text && <span className="text-[calc(var(--u)*13)] leading-[1.4] text-[#e3c9c5]">{n.text}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
