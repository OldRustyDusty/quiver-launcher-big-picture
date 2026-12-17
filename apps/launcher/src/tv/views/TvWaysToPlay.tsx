/**
 * Full-screen TV Game Page / Ways to play overlay: shows the original game
 * (artwork, year, original systems, alternate names, description) and every
 * port or recreation that plays it, sorted best-first by player feedback so
 * the player can compare and jump straight to any port with a controller.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Layers } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { Artwork, OS_ICONS, OS_NAMES, SourcedImage, cardSources, heroSources } from "@quiverlauncher/ui";
import { useInputHandler } from "../context";
import { LAYER, type ButtonHint } from "../input/router";
import { availableOn, useLauncher } from "../../store";
import { reportCount } from "../../catalog";
import { runsWellShare, useGameApps, waysToPlay } from "../../ways-to-play";
import { byVersion, gameVersionLabel } from "../../game";

const back = () => t({ message: "Back", comment: "Controller hint: what Back does, closing or going back" });

type Item = {
  entry: Entry;
  section?: string;
  far: boolean;
};

function feedbackTone(share: number): "positive" | "caution" | "negative" {
  return share >= 80 ? "positive" : share >= 50 ? "caution" : "negative";
}

const TONE_STYLE: Record<"positive" | "caution" | "negative", string> = {
  positive: "border-[#8ac3a255] bg-[#8ac3a224] text-[#bbf7d0]",
  caution: "border-[#fbbf2455] bg-[#fbbf2420] text-[#fde68a]",
  negative: "border-[#e38c8755] bg-[#e38c8724] text-[#fecaca]",
};

function Platforms({ os }: { os: readonly string[] }) {
  const phone = os.includes("ios") && !os.includes("android") ? "ios" : "android";
  const all = [phone, "macos", "linux", "windows"] as const;
  const label = all
    .filter((id) => os.includes(id))
    .map((id) => OS_NAMES[id])
    .join(", ");
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-text-2" role="img" aria-label={label} title={label}>
      {all.map((id) => {
        const Icon = OS_ICONS[id];
        return <Icon key={id} className={`size-4 ${os.includes(id) ? "opacity-90" : "opacity-20"}`} aria-hidden="true" />;
      })}
    </span>
  );
}

export function TvWaysToPlay({
  game: link,
  currentId,
  onSelect,
  onClose,
}: {
  game: { slug: string; title: string };
  currentId: string;
  onSelect: (entry: Entry) => void;
  onClose: () => void;
}) {
  const { config, installs, library, consoleNames } = useLauncher();
  const data = useGameApps(link.slug);
  const [index, showIndex] = useState(0);
  const atRef = useRef(0);
  const listRef = useRef<HTMLUListElement>(null);

  const inLibrary = useMemo(() => new Set(library.map((l) => l.id)), [library]);

  const { items, top } = useMemo(() => {
    const entries = data?.entries ?? [];
    if (!entries.length) return { items: [] as Item[], top: undefined as string | undefined };
    const { here, elsewhere, top: topId } = waysToPlay(entries, config.os);
    const out: Item[] = [];
    const groups = byVersion(here);
    if (groups.length > 1) {
      for (const g of groups) {
        const heading = g.version ? gameVersionLabel(g.version, consoleNames) : t`Other ways to play`;
        g.entries.forEach((entry, idx) => out.push({ entry, section: idx === 0 ? heading : undefined, far: false }));
      }
    } else {
      here.forEach((entry) => out.push({ entry, far: false }));
    }
    if (elsewhere.length > 0) {
      const heading = config.os === "android" ? t`Not for this device` : t`Not for this computer`;
      elsewhere.forEach((entry, idx) => out.push({ entry, section: idx === 0 ? heading : undefined, far: true }));
    }
    return { items: out, top: topId };
  }, [data, config.os, consoleNames]);

  // Focus the currently opened port first once loaded so the player immediately sees where they are.
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !items.length) return;
    initialized.current = true;
    const cur = items.findIndex((it) => it.entry.id === currentId);
    const start = cur >= 0 ? cur : 0;
    atRef.current = start;
    showIndex(start);
  }, [items, currentId]);

  const at = items.length ? Math.min(index, items.length - 1) : -1;
  atRef.current = at;
  const setIndex = (i: number) => {
    const clamped = items.length ? Math.max(0, Math.min(items.length - 1, i)) : -1;
    atRef.current = clamped;
    showIndex(clamped);
  };

  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(".focused");
    if (!list || !item) return;
    const topPos = item.offsetTop;
    const bottomPos = topPos + item.offsetHeight;
    if (topPos < list.scrollTop) list.scrollTop = topPos;
    else if (bottomPos > list.scrollTop + list.clientHeight) list.scrollTop = bottomPos - list.clientHeight;
  }, [at, items.length]);

  const pick = (entry: Entry) => {
    if (entry.id === currentId) return onClose();
    onSelect(entry);
  };

  const focused = at >= 0 ? items[at] : undefined;

  useInputHandler(
    {
      onAction(action) {
        if (action === "back") return onClose();
        if (!items.length) return;
        if (action === "up") setIndex((atRef.current - 1 + items.length) % items.length);
        else if (action === "down") setIndex((atRef.current + 1) % items.length);
        else if (action === "accept") {
          const item = items[Math.min(Math.max(0, atRef.current), items.length - 1)];
          if (item) pick(item.entry);
        }
      },
      hints: (): ButtonHint[] => [
        ...(focused
          ? [
              {
                action: "accept" as const,
                label: focused.entry.id === currentId ? t`Stay on this port` : t`Open port`,
              },
            ]
          : []),
        { action: "back", label: back() },
      ],
    },
    LAYER.dialog,
  );

  const game = data?.game;
  const title = game?.title ?? link.title;
  const backdrop = game?.libraryArt?.hero || game?.libraryArt?.header;
  const boxArt = game?.libraryArt?.capsule;
  const cover = boxArt ?? game?.artwork;
  const systems = [...new Set(game?.originalSystems ?? [])];
  const others = game?.alternateTitles?.join(" · ");

  return (
    <section
      className="tv-overlay tv-ways-page fixed inset-0 z-15 flex flex-col overflow-hidden bg-[#070a10f5] backdrop-blur-[min(calc(var(--u)*10),20px)] animate-[tv-fade_160ms_ease]"
      role="dialog"
      aria-modal="true"
      aria-label={t`Ways to play ${title}`}
    >
      {backdrop && (
        <SourcedImage
          key={backdrop}
          className="pointer-events-none absolute inset-x-0 top-0 h-[44vh] w-full object-cover opacity-35 [mask-image:linear-gradient(180deg,#000_25%,transparent_100%)] [-webkit-mask-image:linear-gradient(180deg,#000_25%,transparent_100%)]"
          sources={heroSources(backdrop)}
          alt=""
          priority
          onFail={() => {}}
        />
      )}
      <header className="relative z-1 flex flex-none items-start gap-5 border-b border-white/10 px-14 pt-9 pb-5">
        {cover && (
          <Artwork
            key={cover}
            src={cover}
            sources={cardSources(cover, boxArt ? "220px" : "96px")}
            name={title}
            className={
              boxArt
                ? "h-[calc(var(--u)*120)] w-[calc(var(--u)*80)] shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#141a23]"
                : "size-[calc(var(--u)*76)] shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#141a23] p-2"
            }
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[calc(var(--u)*11.5)] font-bold tracking-[0.08em] text-accent uppercase">
            <Layers className="size-3.5" aria-hidden="true" />
            <Trans>The original game</Trans>
          </div>
          <h2 className="m-0 mt-1 truncate text-[calc(var(--u)*30)] font-extrabold leading-tight text-strong">{title}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[calc(var(--u)*13)] text-text-2">
            {game?.year && <span className="font-semibold text-strong">{game.year}</span>}
            {systems.map((id) => (
              <span key={id} className="rounded-full border border-white/15 bg-[#0b1018a6] px-2.5 py-0.5 text-[calc(var(--u)*12)] font-semibold text-[#e2e8f0]">
                {consoleNames[id] ?? id.toUpperCase()}
              </span>
            ))}
            {others && (
              <span className="truncate text-muted">
                <Trans>Also known as {others}</Trans>
              </span>
            )}
          </div>
          {game?.description.trim() && (
            <p className="m-0 mt-2 line-clamp-2 max-w-[calc(var(--u)*820)] text-[calc(var(--u)*14)] leading-snug text-text-2">
              {game.description}
            </p>
          )}
        </div>
      </header>

      <div className="relative z-1 flex min-h-0 flex-1 flex-col px-14 pt-4 pb-[calc(var(--u)*68)]">
        <div className="mb-3 flex flex-none items-center justify-between gap-4">
          <h3 className="m-0 flex items-center gap-2.5 text-[calc(var(--u)*18)] font-extrabold text-strong">
            <Trans>Ways to play</Trans>
            {items.length > 0 && (
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[calc(var(--u)*12.5)] font-bold text-[#e0f2fe]">
                {items.length}
              </span>
            )}
          </h3>
          <span className="text-[calc(var(--u)*12.5)] text-muted">
            {items.length > 1 ? t`Best first, by player feedback` : t`Community ports and recreations`}
          </span>
        </div>

        {data === undefined ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted">
            <Trans>Loading ways to play…</Trans>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted">
            <Trans>No apps play this game yet.</Trans>
          </div>
        ) : (
          <ul
            ref={listRef}
            className="tv-ways-list relative m-0 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-0 pr-1 [scrollbar-width:none]"
          >
            {items.map((item, i) => {
              const { entry, section, far } = item;
              const isFocused = i === at;
              const isCurrent = entry.id === currentId;
              const isInst = Boolean(installs[entry.id]);
              const isLib = !isInst && inLibrary.has(entry.id);
              const isTop = entry.id === top;
              const total = reportCount(entry);
              const share = runsWellShare(entry);
              const tone = share !== undefined ? feedbackTone(share) : undefined;
              const art = entry.artwork ?? entry.libraryArt?.capsule ?? entry.libraryArt?.header;
              const compat = availableOn(entry, config.os);

              return (
                <li key={entry.id} className="flex flex-col">
                  {section && (
                    <div className={`${i > 0 ? "mt-3 border-t border-white/8 pt-3" : ""} mb-1.5 px-1 text-[calc(var(--u)*11.5)] font-bold tracking-[0.06em] text-muted uppercase`}>
                      {section}
                    </div>
                  )}
                  <div
                    role="button"
                    data-slug={entry.slug}
                    data-current={isCurrent || undefined}
                    className={`tv-way-row flex items-center gap-4 rounded-xl border px-4 py-3 transition-[background-color,border-color,opacity] duration-140 ${
                      isFocused
                        ? "focused border-white/80 bg-white/12 text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)]"
                        : isCurrent
                          ? "border-accent/40 bg-[#0b273866] text-fg"
                          : "border-white/10 bg-white/5 text-fg"
                    } ${far && !isFocused ? "opacity-60" : ""} [.tv-root.tv-pointer_&]:cursor-pointer`}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => pick(entry)}
                  >
                    <Artwork
                      src={art}
                      sources={art ? cardSources(art, "96px") : undefined}
                      name={entry.projectName}
                      className="size-[calc(var(--u)*48)] shrink-0 overflow-hidden rounded-lg bg-[#1a2130]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="truncate text-[calc(var(--u)*15.5)] font-bold text-strong">{entry.projectName}</strong>
                        {isCurrent && (
                          <span className="rounded-full border border-[#38bdf866] bg-[#0b2738cc] px-2 py-0.5 text-[calc(var(--u)*11)] font-bold text-[#e0f2fe]">
                            <Trans>Viewing</Trans>
                          </span>
                        )}
                        {isInst && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#8ac3a255] bg-[#8ac3a224] px-2 py-0.5 text-[calc(var(--u)*11)] font-bold text-[#bbf7d0]">
                            <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                            {t({ message: "Installed", context: "badge", comment: "On an app this computer has installed, in a list of a game's apps" })}
                          </span>
                        )}
                        {isLib && (
                          <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[calc(var(--u)*11)] font-semibold text-text-2">
                            <Trans>In library</Trans>
                          </span>
                        )}
                        {isTop && !isCurrent && (
                          <span className="rounded-full border border-[#38bdf855] bg-[#38bdf820] px-2 py-0.5 text-[calc(var(--u)*11)] font-bold text-[#bae6fd]">
                            <Trans>Top rated</Trans>
                          </span>
                        )}
                        {!compat && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[calc(var(--u)*11)] font-medium text-muted">
                            {config.os === "android" ? <Trans>Other platform</Trans> : <Trans>Other OS</Trans>}
                          </span>
                        )}
                      </div>
                      <p className="m-0 mt-0.5 truncate text-[calc(var(--u)*12.5)] text-muted">
                        {[entry.developer?.name, entry.description].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-none items-center gap-4">
                      {share !== undefined && tone ? (
                        <span className={`grid w-[calc(var(--u)*88)] shrink-0 rounded-lg border px-2.5 py-1 leading-tight ${TONE_STYLE[tone]}`}>
                          <strong className="text-[calc(var(--u)*13.5)] font-bold">{share}%</strong>
                          <small className="text-[calc(var(--u)*11)] font-semibold opacity-90">
                            {t({ message: "Runs well", comment: "Under the share of players who said an app runs well, on a list of a game's apps" })}
                          </small>
                        </span>
                      ) : (
                        <span className="grid w-[calc(var(--u)*88)] shrink-0 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 leading-tight text-muted">
                          <strong className="text-[calc(var(--u)*12.5)] font-bold">
                            {total
                              ? t({ message: "Too few", comment: "First line of Too few reports, on two lines on a list of a game's apps" })
                              : t({ message: "Not rated", comment: "First line of Not rated yet, on two lines on a list of a game's apps" })}
                          </strong>
                          <small className="text-[calc(var(--u)*11)] font-semibold opacity-85">
                            {total
                              ? t({ message: "reports", comment: "Second line of Too few reports, on two lines on a list of a game's apps" })
                              : t({ message: "yet", comment: "Second line of Not rated yet, on two lines on a list of a game's apps" })}
                          </small>
                        </span>
                      )}
                      <span className="w-[calc(var(--u)*84)] shrink-0 text-[calc(var(--u)*12)] text-muted">
                        {total ? plural(total, { one: "# report", other: "# reports" }) : t`No reports yet`}
                      </span>
                      <Platforms os={entry.supportedOS} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
