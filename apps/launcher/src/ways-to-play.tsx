/**
 * Ways to play, on an app's page: a pill beside "Based on" saying how many apps
 * play its game, with a list of them, best first by player feedback, so a
 * player sees at once whether there's a better one for them.
 */
import { useEffect, useState } from "react";
import { Check, Disc3, Layers, SquareArrowOutUpRight } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { Entry, GameDetail } from "@quiverlauncher/api";
import { OS_ICONS, OS_NAMES } from "@quiverlauncher/ui";
import { CardArt } from "./library-view";
import { Popover } from "./library";
import { availableOn, useLauncher } from "./store";
import { byPlayerFeedback, feedbackScore, reportCount } from "./catalog";
import { answer, appKey, keptAnswer } from "./app-memory";

/** Fewer reports than this, and an app's share of "runs well" says too little to show, or to rank it top. */
export const ENOUGH_REPORTS = 5;

/** The share of players who said an app runs well (runs great, or runs well with minor issues), in whole percent; none without enough reports. */
export function runsWellShare(entry: Pick<Entry, "recommended" | "reportIssues" | "reportMinor" | "reportBroken">) {
  const total = reportCount(entry);
  return total >= ENOUGH_REPORTS ? Math.round((100 * (entry.recommended + (entry.reportMinor ?? 0))) / total) : undefined;
}

/**
 * The apps that play a game, best first, those this computer can run before
 * those it can't; and the one players rate top, when it has enough reports and
 * is ahead of the next (not tied with it).
 */
export function waysToPlay(entries: Entry[], os: string) {
  const best = [...entries].sort(byPlayerFeedback);
  const [first, second] = best;
  const top = first && reportCount(first) >= ENOUGH_REPORTS && (!second || feedbackScore(first) > feedbackScore(second)) ? first.id : undefined;
  return {
    here: best.filter((e) => availableOn(e, os)),
    elsewhere: best.filter((e) => !availableOn(e, os)),
    top,
  };
}

/** A game's apps, kept for the session: the pill shows at once on an app's page opened again. */
const seen = new Map<string, GameDetail | null>();

type Launcher = Pick<ReturnType<typeof useLauncher>, "client" | "remember">;

/** `slug`'s game's apps: those kept, else asked once for everyone waiting, the game's page among them (app-memory.ts). */
function gameApps({ client, remember }: Launcher, slug: string): Promise<GameDetail | null> {
  if (seen.has(slug)) return Promise.resolve(seen.get(slug) ?? null);
  return answer(appKey.game(slug), () => client.game(slug)).then((d) => {
    seen.set(slug, d);
    if (d) remember(d.entries);
    return d;
  });
}

/**
 * The apps that play an app's game, asked ahead as the pointer or the focus rests on its card (App.tsx), so its page
 * shows how many ways there are to play with the rest, rather than a moment after.
 */
export function prefetchWaysToPlay(launcher: Launcher, entry: Pick<Entry, "games">) {
  if (entry.games.length === 1) gameApps(launcher, entry.games[0].slug).catch(() => {});
}

/** Asks for a game's page, with all its ways to play, from anywhere (App.tsx opens it): a library card's list of ports. */
export const OPEN_GAME = "quiver-open-game";
export const openGamePage = (game: { slug: string; title: string }) => window.dispatchEvent(new CustomEvent(OPEN_GAME, { detail: game }));

/** The apps that play `slug`'s game, once they've come. */
export function useGameApps(slug: string | undefined) {
  const launcher = useLauncher();
  const { client } = launcher;
  const [data, setData] = useState(() => (slug ? (seen.get(slug) ?? keptAnswer<GameDetail | null>(appKey.game(slug))) : undefined));
  useEffect(() => {
    if (!slug) return setData(undefined);
    if (seen.has(slug)) return setData(seen.get(slug));
    setData(undefined);
    let live = true;
    gameApps(launcher, slug).then(
      (d) => {
        if (live) setData(d);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return data;
}

/** Every platform in its place (app.css), the ones it doesn't run on see-through: a phone's (iOS where it has that and not Android), macOS, Linux, Windows. */
function WayPlatforms({ os }: { os: readonly string[] }) {
  const phone = os.includes("ios") && !os.includes("android") ? "ios" : "android";
  const on = [phone, "macos", "linux", "windows"].filter((id) => os.includes(id));
  const label = on.map((id) => OS_NAMES[id]).join(", ");
  return (
    <span className="platform-icons grid shrink-0 grid-cols-[repeat(4,14px)] justify-end gap-1.5 pr-1 text-muted" role="img" aria-label={label} title={label}>
      {[phone, "macos", "linux", "windows"].map((id) => {
        const Icon = OS_ICONS[id];
        const col = id === "windows" ? "col-start-4" : id === "linux" ? "col-start-3" : id === "macos" ? "col-start-2" : "col-start-1";
        return <Icon key={id} className={`row-start-1 size-3.5 ${col}${os.includes(id) ? "" : " opacity-20"}`} data-os={id} data-off={os.includes(id) ? undefined : ""} aria-hidden />;
      })}
    </span>
  );
}

/** How a share of "runs well" looks: the colours the feedback summary uses. */
const tone = (share: number) => (share >= 80 ? "positive" : share >= 50 ? "caution" : "negative");
const TONE_CLASS: Record<"positive" | "caution" | "negative", string> = {
  positive: "bg-[color-mix(in_srgb,var(--green)_16%,transparent)] text-green",
  caution: "bg-[color-mix(in_srgb,var(--caution)_16%,transparent)] text-caution",
  negative: "bg-[color-mix(in_srgb,var(--danger)_16%,transparent)] text-danger",
};

/** `far`: not for this computer, fainter till pointed at (app.css). */
function Way({ entry, current, top, installed, far, onOpen }: { entry: Entry; current: boolean; top: boolean; installed: boolean; far?: boolean; onOpen: () => void }) {
  const total = reportCount(entry);
  const share = runsWellShare(entry);
  const scoreTone = share !== undefined ? tone(share) : undefined;
  return (
    <div
      className={`port-row way-row flex items-center gap-2 rounded-lg p-1 ${
        current ? "bg-[color-mix(in_srgb,var(--muted)_24%,transparent)]" : "hover:bg-field-hover focus-within:bg-field-hover"
      }${far ? " opacity-50 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100" : ""}`}
      data-slug={entry.slug}
      data-current={current || undefined}
      data-top={top || undefined}
      data-far={far || undefined}
    >
      <button type="button" className="port-open flex min-w-0 flex-1 items-center gap-3 rounded-lg p-0.5 text-left" aria-current={current ? "page" : undefined} onClick={onOpen}>
        <CardArt entry={entry} image="icon" sizes="44px" className="size-11 shrink-0 rounded-lg" />
        <span className="port-names grid min-w-0 leading-[1.3]">
          <span className="way-title flex min-w-0 items-center gap-1.5">
            <strong className="min-w-0 truncate text-sm font-semibold text-strong">{entry.projectName}</strong>
            {installed && (
              <span className="way-tag installed inline-flex shrink-0 items-center gap-[3px] rounded-full border border-transparent bg-[color-mix(in_srgb,var(--green)_16%,transparent)] px-[7px] py-px text-[11px] leading-[1.4] font-semibold text-green">
                <Check size={11} strokeWidth={3} className="shrink-0 text-green" aria-hidden="true" />
                {t({ message: "Installed", context: "badge", comment: "On an app this computer has installed, in a list of a game's apps" })}
              </span>
            )}
          </span>
          {entry.developer?.name && <small className="truncate text-xs text-muted">{entry.developer.name}</small>}
        </span>
        {/* Its feedback on two lines, on the right at a set distance from the edge (app.css). */}
        {share !== undefined && scoreTone ? (
          <span className={`way-feedback ${scoreTone} ml-auto grid w-[76px] shrink-0 rounded-lg px-2 py-[3px] leading-tight ${TONE_CLASS[scoreTone]}`}>
            <strong className="text-[13px] font-bold">{share}%</strong>
            <small className="text-[11px] font-semibold opacity-85">{t({ message: "Runs well", comment: "Under the share of players who said an app runs well, on a list of a game's apps" })}</small>
          </span>
        ) : total ? (
          <span className="way-feedback muted ml-auto grid w-[76px] shrink-0 rounded-lg bg-field px-2 py-[3px] leading-tight text-muted">
            <strong className="text-[13px] font-bold">{t({ message: "Too few", comment: "First line of Too few reports, on two lines on a list of a game's apps" })}</strong>
            <small className="text-[11px] font-semibold opacity-85">{t({ message: "reports", comment: "Second line of Too few reports, on two lines on a list of a game's apps" })}</small>
          </span>
        ) : (
          <span className="way-feedback muted ml-auto grid w-[76px] shrink-0 rounded-lg bg-field px-2 py-[3px] leading-tight text-muted">
            <strong className="text-[13px] font-bold">{t({ message: "Not rated", comment: "First line of Not rated yet, on two lines on a list of a game's apps" })}</strong>
            <small className="text-[11px] font-semibold opacity-85">{t({ message: "yet", comment: "Second line of Not rated yet, on two lines on a list of a game's apps" })}</small>
          </span>
        )}
        {/* How many reports, right of its feedback. */}
        <span className="way-reports w-[74px] shrink-0 text-xs leading-[1.3] text-muted">{total ? plural(total, { one: "# report", other: "# reports" }) : t`No reports yet`}</span>
        <WayPlatforms os={entry.supportedOS} />
      </button>
    </div>
  );
}

/**
 * The game's name, for an app based on one game: with other apps playing it too, one button with how many there are,
 * whose list starts with the game's page (all its ports); else just the game's name, which opens its page.
 */
export function WaysToPlay({ entry, onOpenApp, onOpenGame }: { entry: Entry; onOpenApp: (entry: Entry) => void; onOpenGame: (game: { slug: string; title: string }) => void }) {
  const { config, installs } = useLauncher();
  const game = entry.games.length === 1 ? entry.games[0] : undefined;
  const data = useGameApps(game?.slug);
  const entries = data?.entries ?? [];
  if (!game) return null;
  if (entries.length < 2)
    return (
      <button
        type="button"
        className='game-chip [.app-backdrop.has-art_&]:bg-[rgb(90_90_90/0.6)] [.app-backdrop.has-art_&]:text-white [.app-backdrop.has-art_&]:shadow-[0_2px_10px_rgb(0_0_0/0.28)] [.app-backdrop.has-art_&]:backdrop-blur-[8px] [.app-backdrop.has-art_&]:hover:bg-[rgb(110_110_110/0.75)] [.app-backdrop.has-art_&]:focus-visible:bg-[rgb(110_110_110/0.75)] [[data-theme="light"]_.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.62)] [[data-theme="light"]_.app-backdrop.has-art_&]:hover:bg-[rgb(12_17_25/0.84)]'
        data-game={game.slug}
        onClick={() => onOpenGame(game)}
      >
        {/* A disc: one game, where a stack would say there are more ways to play it. In the name's colour, with it under the pointer. */}
        <Disc3 size={13} className="game-chip-disc mr-1.5 align-[-2px]" aria-hidden="true" />
        {game.title}
      </button>
    );
  const { here, elsewhere, top } = waysToPlay(entries, config.os);
  const apps = entries.length;
  const title = game.title;
  const way = (close: () => void) => (e: Entry) => (
    <Way key={e.id} entry={e} current={e.id === entry.id} top={e.id === top} installed={Boolean(installs[e.id])} far={!availableOn(e, config.os)} onOpen={() => (close(), e.id !== entry.id && onOpenApp(e))} />
  );
  return (
    <Popover
      label={plural(apps, { one: "# way to play", other: "# ways to play" })}
      panelLabel={t`Ways to play ${title}`}
      role="group"
      className="group game-chip ways-chip inline-flex items-center gap-2 [.app-backdrop.has-art_&]:bg-[rgb(12_17_25/0.62)] [.app-backdrop.has-art_&]:text-white [.app-backdrop.has-art_&]:shadow-[0_2px_10px_rgb(0_0_0/0.28)] [.app-backdrop.has-art_&]:backdrop-blur-[8px] [.app-backdrop.has-art_&]:hover:bg-[rgb(12_17_25/0.84)] [.app-backdrop.has-art_&]:focus-visible:bg-[rgb(12_17_25/0.84)] [.app-backdrop.has-art_&]:aria-expanded:bg-[rgb(12_17_25/0.84)]"
      panel="port-panel ways-panel w-[min(640px,calc(100vw-32px))] max-w-[calc(100vw-16px)] p-2"
      // The game's name, then the stack's icon and how many ways there are.
      icon={
        <>
          <span className="ways-game max-[520px]:truncate">{title}</span>
          <span
            className="ways-count inline-flex shrink-0 items-center gap-1 font-bold text-muted transition-colors duration-150 motion-reduce:transition-none group-hover:text-inherit group-focus-visible:text-inherit group-aria-expanded:text-inherit [.app-backdrop.has-art_&]:text-white/82 [.app-backdrop.has-art_&]:group-hover:text-inherit [.app-backdrop.has-art_&]:group-focus-visible:text-inherit [.app-backdrop.has-art_&]:group-aria-expanded:text-inherit"
            aria-hidden="true"
          >
            <Layers size={13} />
            {apps}
          </span>
        </>
      }
    >
      {(close) => (
        <div className="port-list grid gap-0.5">
          <div className="ways-heading flex items-center gap-1.5 px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
            <Layers size={13} className="shrink-0" aria-hidden="true" />
            {plural(apps, { one: "# result for this game", other: "# results for this game" })}
            {/* On the right of the same line: the game's page, with all its ports. */}
            <button
              type="button"
              className="ways-all-button ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border-0 bg-accent px-2.5 py-1 text-xs font-semibold tracking-normal text-white normal-case transition-[background-color,transform,box-shadow] duration-150 hover:-translate-y-px hover:bg-[color-mix(in_srgb,var(--accent)_85%,white)] hover:shadow-[0_4px_10px_-4px_color-mix(in_srgb,var(--accent)_70%,transparent)] focus-visible:-translate-y-px focus-visible:bg-[color-mix(in_srgb,var(--accent)_85%,white)] focus-visible:shadow-[0_4px_10px_-4px_color-mix(in_srgb,var(--accent)_70%,transparent)] active:translate-y-0 active:shadow-none"
              data-game={game.slug}
              onClick={() => (close(), onOpenGame(game))}
            >
              {t({ message: "Show all ports", comment: "First line of an app page's list of the apps that play its game: opens the game's page, with all of them" })}
              <SquareArrowOutUpRight size={14} aria-hidden="true" />
            </button>
          </div>
          {/* The open app in its place, on a highlight (app.css). */}
          {here.map(way(close))}
          {elsewhere.length > 0 && (
            <div className="ways-group px-2 pt-4 pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase" role="presentation">
              {config.os === "android" ? <Trans>Not for this device</Trans> : <Trans>Not for this computer</Trans>}
            </div>
          )}
          {elsewhere.map(way(close))}
          <div className="ways-foot mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1.5 border-t border-line px-2 pt-2.5 pb-1 text-xs">
            <span className="muted text-xs text-muted">{t`"Runs well" is the share of players who said it runs great, or runs well with minor issues, for them.`}</span>
          </div>
        </div>
      )}
    </Popover>
  );
}
