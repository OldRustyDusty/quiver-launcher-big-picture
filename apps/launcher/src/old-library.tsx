/**
 * Importing a Quiver Launcher 3 library, installs and all: a banner for one
 * the launcher found by itself, Settings for one the player points at, and
 * the first start's setup. Installed apps aren't moved or copied: they're
 * played from where 3.x put them.
 */
import { useEffect, useRef, useState } from "react";
import { ArchiveRestore, Check, FolderInput, History, LoaderCircle, SettingsIcon, X } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { SettingsHeading } from "./settings-heading";
import { Trans } from "@lingui/react/macro";
import { bringsAlong, useLauncher } from "./store";
import { native, type V3Library } from "./native";
import { DEFAULT_OLD_PICTURE_SLOTS, OldPictures, hasOldPictures } from "./old-pictures";
import type { ArtSlot } from "./custom-art";

type Progress = { done: number; total: number };
/** Importing a library's apps: idle, under way (how many are done), or done with the names of the apps that couldn't come. */
type Import = "idle" | Progress | string[];

const importing = (state: Import): state is Progress => typeof state === "object" && !Array.isArray(state);

/** `onDone` hears the names of the apps that couldn't come, once it's done. */
function useImport(onDone?: (missing: string[]) => void) {
  const { importOld, setSettings } = useLauncher();
  const [state, setState] = useState<Import>("idle");
  // Where its pictures go (old-pictures.tsx).
  const [slots, setSlots] = useState<readonly ArtSlot[]>(DEFAULT_OLD_PICTURE_SLOTS);
  const start = (library: V3Library) => {
    const total = library.apps.length;
    setState({ done: 0, total });
    // A library came over: the first run's banner has nothing more to ask.
    setSettings((s) => ({ ...s, oldLibraryNoticeSeen: true }));
    importOld(library, (done) => setState({ done, total }), slots).then(
      (missing) => {
        setState(missing);
        onDone?.(missing);
      },
      () => setState("idle"),
    );
  };
  /** The choice of where its pictures go, for a library that has any. */
  const pictures = (library: V3Library, compact?: boolean) =>
    hasOldPictures(library) && !importing(state) ? <OldPictures library={library} value={slots} onChange={setSlots} compact={compact} /> : null;
  return { state, start, reset: () => setState("idle"), pictures };
}

export const notImported = (missing: string[]) => {
  const names = missing.join(", ");
  return t`Done. Your apps are in your library, except these, as Quiver Launcher 3 doesn't know where they come from: ${names}.`;
};

const importLabel = (count: number) => t`${plural(count, { one: "Add # app", other: "Add # apps" })}`;

const installedIn = (library: V3Library) => library.apps.filter((a) => a.dir).length;

/**
 * Whether some of a library's installs look to have moved: none were found, or a folder 3.x names is gone. Just some
 * not being found isn't a sign of it, as most of those were never installed; an app's own page can locate one that was.
 */
const looksMoved = (library: V3Library) => library.apps.some((a) => !a.dir) && (Boolean(library.moved) || !installedIn(library));

/**
 * What comes over from a library, a line each, before it's imported: its apps and how many are installed, then each
 * other thing it brings that it has, and the apps that can't come.
 */
function Brings({ library }: { library: V3Library }) {
  const count = library.apps.length;
  const installed = installedIn(library);
  const { tagged, filters, hidden, pictures, left } = bringsAlong(library);
  const lines = [
    !installed
      ? t`${plural(count, { one: "# app, not installed yet", other: "# apps, none installed yet" })}`
      : installed === count
        ? t`${plural(count, { one: "# app, already installed", other: "# apps, all already installed" })}`
        : t`${plural(count, { one: "# app", other: "# apps" })}, ${plural(installed, { one: "# already installed", other: "# already installed" })}`,
    tagged > 0 && t`${plural(tagged, { one: "The tags you gave # app", other: "The tags you gave # apps" })}`,
    hidden > 0 && t`${plural(hidden, { one: "# app you hid, kept hidden", other: "# apps you hid, kept hidden" })}`,
    pictures > 0 && t`${plural(pictures, { one: "# picture you chose for an app", other: "# pictures you chose for your apps" })}`,
    filters > 0 && t`${plural(filters, { one: "# tag filter, as a playlist", other: "# tag filters, as playlists" })}`,
  ].filter((l): l is string => Boolean(l));
  return (
    <ul className="old-library-brings m-0 grid list-none gap-1 p-0" aria-label={t`What comes over`}>
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-1.5 [&>svg]:mt-0.5 [&>svg]:flex-none [&>svg]:text-accent">
          <Check size={15} aria-hidden="true" /> {line}
        </li>
      ))}
      {left > 0 && (
        <li className="muted flex items-start gap-1.5 text-muted [&>svg]:mt-0.5 [&>svg]:flex-none [&>svg]:text-muted">
          <X size={15} aria-hidden="true" />{" "}
          {t`${plural(left, { one: "# app can't come over, as Quiver Launcher 3 doesn't know where it comes from", other: "# apps can't come over, as Quiver Launcher 3 doesn't know where they come from" })}`}
        </li>
      )}
    </ul>
  );
}

/** Where some installs may be, when they look to have moved or none were found: the folder button finds them. */
function movedHint(library: V3Library) {
  const installed = installedIn(library);
  const missing = library.apps.length - installed;
  if (!installed) return t`${plural(library.apps.length, { one: "If you already installed it somewhere else, show Quiver the folder.", other: "If you already installed them somewhere else, show Quiver the folder." })}`;
  return looksMoved(library) && t`${plural(missing, { one: "If you moved the other one, show Quiver the folder.", other: "If you moved the others, show Quiver the folder." })}`;
}

/**
 * What happens to the files: nothing moves, so the Quiver Launcher 3 folder is kept until the player moves its apps
 * into Quiver's own apps folder, in Settings once they've tried Quiver (AppsFolder's Move into default).
 */
function KeepNote({ library, inSetup }: { library: V3Library; inSetup?: boolean }) {
  return (
    <p className="muted old-library-keep m-0 text-[13px] text-muted">
      {installedIn(library) && inSetup
        ? t`Adding them moves nothing: your installed apps stay where Quiver Launcher 3 put them, and play from there. Next, you choose whether to move them into Quiver Launcher 4's folder now or later.`
        : installedIn(library)
        ? t`Nothing is moved or copied: your installed apps stay where Quiver Launcher 3 put them, and play from there. Keep your Quiver Launcher 3 folder for now, as deleting it would delete them. Once you've tried Quiver Launcher 4, you can move them into Quiver's apps folder in Settings › Apps.`
        : t`Nothing is moved, copied or deleted, and your Quiver Launcher 3 folder stays as it is.`}
    </p>
  );
}

/** How far an import has got, as a download's bar shows it. */
function Importing({ done, total }: Progress) {
  return (
    <div className="progress old-library-progress relative h-8 overflow-hidden rounded-lg bg-field" role="status" aria-label={t`Adding apps`}>
      <div
        className="bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200"
        style={{ width: `${total ? Math.max(4, Math.floor((done / total) * 100)) : 4}%` }}
      />
      <span className="relative inline-flex h-full w-full items-center justify-center gap-1.5 truncate px-2 text-center text-xs leading-8">
        <LoaderCircle size={14} className="spinning flex-none animate-spin motion-reduce:animate-none" aria-hidden="true" /> {t`Adding ${done} of ${total}…`}
      </span>
    </div>
  );
}

const notThere = () => t`That folder doesn't have Quiver Launcher 3 in it. Choose the folder its program is in.`;

/**
 * One choice of folder, whichever the player means: where more of a library's installs are, each adding to those found
 * so far (moved by hand, or on a drive with a different letter now), else another Quiver Launcher 3 to bring over
 * instead. `onFound` hears the library. Opens in the library so far, or `from`, so the player sees where it is.
 */
function useFolderChoice(library: V3Library | null | undefined, onFound: (found: V3Library) => void, from?: string) {
  const { findOld } = useLauncher();
  const [chosen, setChosen] = useState<{ library: string; folders: string[] }>();
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async () => {
    const path = await native.pickFolder(library ? t`Choose a folder to look in` : t`Choose your Quiver Launcher 3 folder`, library?.folder ?? from);
    if (!path) return;
    if (library) {
      const folders = [...(chosen?.library === library.folder ? chosen.folders : []), path];
      const more = await findOld(library.folder, folders).catch(() => null);
      if (more && installedIn(more) > installedIn(library)) {
        setChosen({ library: library.folder, folders });
        setProblem(null);
        return onFound(more);
      }
    }
    const other = await findOld(path).catch(() => null);
    if (other && other.folder !== library?.folder) {
      setProblem(null);
      return onFound(other);
    }
    setProblem(library ? t`That folder doesn't have Quiver Launcher 3 or any of these apps in it.` : notThere());
  };
  return { choose, problem };
}

/** The choice of folder once there's a library: for its installs when they look to have moved, otherwise just in case. */
function ChooseFolder({ library, onClick }: { library: V3Library; onClick: () => void }) {
  return (
    <button
      className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
      onClick={onClick}
    >
      <FolderInput size={15} aria-hidden="true" /> {looksMoved(library) ? <Trans>Choose a folder…</Trans> : <Trans>Look in another folder…</Trans>}
    </button>
  );
}

/**
 * Offers, once, the Quiver Launcher 3 library the launcher found by itself, in a line: `onOpen` opens Settings where
 * it's brought over (FindOldLibrary), with what comes and the choices it takes. Not now leaves it to Settings too.
 * Until it's answered, a first run that found none asks whether there's one to find, such as a portable copy's.
 */
export function OldLibrary({ onOpen }: { onOpen: () => void }) {
  const { oldLibrary, oldInstalls, answerOldInstalls, config, settings, setSettings } = useLauncher();
  const answer = () => setSettings((s) => ({ ...s, oldLibraryNoticeSeen: true }));
  if (!oldLibrary && oldInstalls) {
    const count = Object.keys(oldInstalls).length;
    return (
      <div
        className="banner old-library-notice mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-accent/33 bg-accent/[0.08] px-4 py-3.5 text-sm"
        role="status"
        aria-label="Quiver Launcher 3"
      >
        <ArchiveRestore size={18} className="shrink-0 text-accent" aria-hidden="true" />
        <p className="m-0 flex-[1_1_220px]">{t`${plural(count, { one: "Quiver Launcher 3 already installed # app in your library. Use that copy where it is, instead of downloading it again?", other: "Quiver Launcher 3 already installed # apps in your library. Use those copies where they are, instead of downloading them again?" })}`}</p>
        <button
          className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover"
          onClick={() => answerOldInstalls(true)}
        >
          {t`${plural(count, { one: "Use it", other: "Use them" })}`}
        </button>
        <button
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover"
          onClick={() => answerOldInstalls(false)}
        >
          <Trans>Not now</Trans>
        </button>
      </div>
    );
  }
  // Quiver Launcher 3 was only ever on computers.
  if (oldLibrary === undefined || settings.oldLibraryNoticeSeen || config.os === "android" || config.os === "ios") return null;
  const count = oldLibrary?.apps.length ?? 0;
  return (
    <div
      className="banner old-library-notice mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-accent/33 bg-accent/[0.08] px-4 py-3.5 text-sm"
      role="status"
      aria-label="Quiver Launcher 3"
    >
      <ArchiveRestore size={18} className="shrink-0 text-accent" aria-hidden="true" />
      <p className="m-0 flex-[1_1_220px]">
        {oldLibrary
          ? t`${plural(count, { one: "Bring your app over from Quiver Launcher 3?", other: "Bring your # apps over from Quiver Launcher 3?" })}`
          : t`Coming from Quiver Launcher 3? Show Quiver where its folder is, and your apps will appear here.`}
      </p>
      <button
        className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover"
        onClick={() => (answer(), onOpen())}
      >
        <SettingsIcon size={15} aria-hidden="true" /> <Trans comment="Banner button that opens Settings where a Quiver Launcher 3 library is brought over">Open Settings</Trans>
      </button>
      <button
        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-button px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-strong shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors hover:bg-button-hover"
        onClick={answer}
      >
        <Trans>Not now</Trans>
      </button>
    </div>
  );
}

/**
 * A Quiver Launcher 3 library the launcher didn't find by itself, such as a
 * portable copy's, or one the player said Not now to: the player points at its
 * folder, sees what's in it and imports it, all in Settings.
 */
export function FindOldLibrary({ shown }: { shown?: boolean }) {
  const { oldLibrary } = useLauncher();
  const { state, start, reset, pictures } = useImport();
  // One the player pointed at, else the one the launcher found by itself (until it's brought over).
  const [picked, setPicked] = useState<V3Library | null>(null);
  const library = picked ?? oldLibrary ?? null;
  const { choose, problem } = useFolderChoice(
    library,
    (found) => {
      reset();
      setPicked(found);
    },
    oldLibrary?.folder,
  );
  const done = Array.isArray(state);
  // From the library's banner: this section, in view, its main button focused.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!shown) return;
    section.current?.scrollIntoView({ block: "start" });
    section.current?.querySelector<HTMLElement>("button.primary, button")?.focus({ preventScroll: true });
  }, [shown]);
  return (
    <section
      ref={section}
      className="settings-section grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-strong/[0.046] p-[18px] transition-[background-color] duration-180 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 data-[folded=true]:bg-transparent data-[side-open]:bg-strong/[0.092] [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden"
      aria-label={t`Quiver Launcher 3`}
    >
      <SettingsHeading
        icon={<History size={17} aria-hidden="true" />}
        title={<Trans>Coming from Quiver Launcher 3?</Trans>}
        summary={t({ message: "Import your old library", comment: "Settings: short description under the Coming from Quiver Launcher 3? heading" })}
        details={t({ message: "Your Quiver Launcher 3 apps come over with their tags, hidden apps, pictures and tag filters. Nothing downloads again, and nothing is moved or deleted.", comment: "Settings: description under the Coming from Quiver Launcher 3? heading, while it's open" })}
      />
      {(!library || done) && (
        // What it brings over is in its heading's description (SettingsHeading); here, just the way to start.
        <button
          className="inline-flex items-center gap-2 justify-self-start rounded-lg bg-field px-4 py-2 text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
          onClick={choose}
        >
          <FolderInput size={15} aria-hidden="true" /> <Trans>Choose my Quiver Launcher 3 folder…</Trans>
        </button>
      )}
      {problem && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          {problem}
        </p>
      )}
      {library && !done && (
        <>
          <p className="m-0 text-[13.5px] text-fg" role="status">{t`Found in ${library.folder}. This comes over:`}</p>
          <Brings library={library} />
          {movedHint(library) && <p className="muted m-0 text-[13px] text-muted">{movedHint(library)}</p>}
          <KeepNote library={library} />
          {pictures(library)}
          {importing(state) ? (
            <Importing {...state} />
          ) : (
            <div className="row flex flex-wrap items-center gap-2">
              <button
                className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
                onClick={() => start(library)}
              >
                {importLabel(library.apps.length)}
              </button>
              <ChooseFolder library={library} onClick={choose} />
            </div>
          )}
        </>
      )}
      {done && (
        <p className="muted m-0 text-[13px] text-muted" role="status">
          {state.length ? notImported(state) : t`Your apps are in your library.`}{" "}
          {t`Any that were installed play from where Quiver Launcher 3 put them: keep that folder until you move them, in Settings › Apps.`}
        </p>
      )}
    </section>
  );
}

/**
 * The first start's Quiver Launcher 3 step (setup.tsx): the library the
 * launcher found, with a choice of another folder, or the question whether
 * there's one to find; which of its apps come over installed and where it
 * found them, if the player asks; then importing it. `onOffer` says whether a
 * library waits to be imported, so the setup's own Next reads Not now,
 * `onBusy` whether it's being imported, which the setup's buttons wait for,
 * and `onImported` the names of the apps that couldn't come, once it's done:
 * the setup then shows what came and offers to move its installs (MoveOldApps).
 */
export function OldLibraryStep({
  onOffer,
  onBusy,
  onImported,
}: {
  onOffer: (offering: boolean) => void;
  onBusy: (busy: boolean) => void;
  /** With the folders of the installs that came, which the setup offers to move. */
  onImported: (missing: string[], dirs: string[]) => void;
}) {
  const { oldLibrary } = useLauncher();
  // The library being imported, for what it had installed once it's in.
  const importing_ = useRef<V3Library | null>(null);
  const { state, start: startImport, pictures } = useImport((missing) => onImported(missing, (importing_.current?.apps ?? []).flatMap((a) => (a.dir && a.inApps ? [a.dir] : []))));
  const start = (library: V3Library) => {
    importing_.current = library;
    startImport(library);
  };
  // One the player pointed at from here.
  const [picked, setPicked] = useState<V3Library | null>(null);
  const [listed, setListed] = useState(false);
  const library = picked ?? oldLibrary;
  const { choose, problem } = useFolderChoice(library, setPicked);
  const offering = Boolean(library) && !Array.isArray(state);
  const busy = importing(state);
  useEffect(() => onOffer(offering), [offering]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onBusy(busy), [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  if (Array.isArray(state)) {
    return <p role="status">{state.length ? notImported(state) : t`Your apps are in your library.`}</p>;
  }
  if (library === undefined) {
    return (
      <p className="muted m-0 text-[13px] text-muted" role="status">
        <Trans>Looking for Quiver Launcher 3…</Trans>
      </p>
    );
  }
  if (!library) {
    return (
      <>
        <p>
          <Trans>Show Quiver where your Quiver Launcher 3 folder is, and your apps come over with the tags you gave them, your hidden apps, the pictures you chose and your tag filters. Anything already installed plays from where it is, so nothing downloads again, and nothing is moved or deleted.</Trans>
        </p>
        <button
          className="add-choice flex w-full items-center justify-start gap-3.5 rounded-lg border border-line bg-panel px-4 py-3.5 text-left transition-colors hover:border-accent focus-visible:border-accent [&>svg]:shrink-0 [&>svg]:text-accent"
          onClick={choose}
        >
          <FolderInput size={22} aria-hidden="true" />
          <span className="grid gap-0.5">
            <strong className="text-[14px] font-semibold text-strong">
              <Trans>Choose my Quiver Launcher 3 folder…</Trans>
            </strong>
            <small className="text-[12px] text-muted">
              <Trans>The folder with Quiver Launcher 3's program in it. For a portable copy, that's the folder you unzipped it to.</Trans>
            </small>
          </span>
        </button>
        {problem && (
          <p className="job-error m-0 text-[13px] text-danger" role="status">
            {problem}
          </p>
        )}
      </>
    );
  }
  const { folder, apps } = library;
  const hint = movedHint(library);
  return (
    <>
      <p>{t`Quiver found your Quiver Launcher 3 library. This comes over:`}</p>
      <Brings library={library} />
      {hint && <p className="muted m-0 text-[13px] text-muted">{hint}</p>}
      <KeepNote library={library} inSetup />
      {pictures(library)}
      <button
        className="link-button old-library-list self-start rounded-none bg-transparent p-0 text-[13px] font-normal text-link underline underline-offset-2 hover:bg-transparent hover:text-strong"
        aria-expanded={listed}
        onClick={() => setListed(!listed)}
      >
        <Trans>See which apps</Trans>
      </button>
      {listed && (
        <>
          <p className="old-library-folder mt-1 block text-xs text-muted [overflow-wrap:anywhere]">{t`Found in ${folder}`}</p>
          <ul className="old-library-apps m-0 grid max-h-[220px] list-none gap-1.5 overflow-auto p-0" aria-label={t`Apps in that folder`}>
            {apps.map(({ name, dir, repository }, i) => (
              <li key={i} className="grid gap-px rounded-lg border border-line bg-panel px-2.5 py-2 text-[13px]">
                <strong className="text-strong">{name}</strong>
                <small className="break-words text-[12px] text-muted">
                  {dir
                    ? t`Installed in ${dir}`
                    : repository
                      ? t`Not installed yet`
                      : t`Can't be added: Quiver Launcher 3 doesn't know where it comes from`}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
      {problem && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          {problem}
        </p>
      )}
      {busy ? (
        <Importing {...state} />
      ) : (
        <div className="row flex flex-wrap items-center gap-2">
          <button
            className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            onClick={() => start(library)}
          >
            {importLabel(apps.length)}
          </button>
          <ChooseFolder library={library} onClick={choose} />
        </div>
      )}
    </>
  );
}
