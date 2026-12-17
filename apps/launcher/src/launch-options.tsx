/**
 * Launch options for an installed app, for when the launcher's own choice
 * isn't right: which of its programs starts it, whether it runs directly,
 * through Wine or through a Proton (Linux), and launch options written the
 * way Steam takes them. Play, desktop shortcuts and Steam shortcuts all use them.
 */
import { useEffect, useState } from "react";
import { SlidersHorizontal, SquareMenu } from "lucide-react";
import { FaWindows } from "react-icons/fa6";
import { t } from "@lingui/core/macro";
import { SettingsHeading } from "./settings-heading";
import { Trans } from "@lingui/react/macro";
import { PanelFormHead } from "./detail";
import { native, type LaunchOptions, type Proton, type WindowsRunner } from "./native";
import { setupFileText } from "./port-setup";
import { useLauncher, type Install, type Settings } from "./store";

type Runner = LaunchOptions["runner"];

const runnerValue = (runner: Runner) => (!runner ? "" : runner.kind === "proton" ? `proton:${runner.path}` : runner.kind);
const runnerFrom = (value: string): Runner =>
  value === "direct" || value === "wine" ? { kind: value } : value.startsWith("proton:") ? { kind: "proton", path: value.slice(7) } : undefined;
/**
 * Whether an app's program is a Windows one, which on Linux runs through Wine or a Proton: the program the player
 * chose, by its name as launch reads it, else the release they installed. Only then is there a runner to choose.
 */
export const windowsProgram = (executable: string | undefined, wine: boolean | undefined) => (executable ? /\.(exe|bat)$/i.test(executable) : Boolean(wine));
/**
 * Whether the program the player chose is outside the app's folder, kept by its full path: a game the app's own
 * installer put on another drive, say. Moving, renaming, updating and uninstalling the app leave it where it is. An
 * app the player added (`program`) always keeps a full path, and has no folder of Quiver's.
 */
export const outsideFolder = (executable: string | undefined, program?: string) => Boolean(executable && !program && /^([a-z]:[\\/]|[\\/])/i.test(executable));
/** A file's name, from its path on any system. */
const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
/** A Proton's name from its folder. */
const folderName = (path: string) => path.replace(/[/\\]+$/, "").split(/[/\\]/).pop() || path;

/**
 * What runs a program, as a dropdown: Automatic first, saying what it runs Windows programs with (`automatic`), then
 * Wine, each Proton found, and another Proton the player picks. `direct`: running the program itself, for one app.
 */
export function RunnerSelect({ value, onChange, onError, automatic, direct }: { value: Runner; onChange: (runner: Runner) => void; onError: (error: string) => void; automatic: string; direct?: boolean }) {
  const [protons, setProtons] = useState<Proton[]>([]);
  useEffect(() => {
    native.listProtons().then(setProtons, () => setProtons([]));
  }, []);
  const pick = (choice: string) => {
    if (choice !== "other") return onChange(runnerFrom(choice));
    native.pickProton(value?.kind === "proton" ? value.path : undefined).then(
      (path) => path && onChange({ kind: "proton", path }),
      (e) => onError(String(e)),
    );
  };
  const listed = value?.kind === "proton" && !protons.some((p) => p.path === value.path) ? [...protons, { name: folderName(value.path), path: value.path }] : protons;
  return (
    <select className="min-w-0 max-w-full rounded-lg border border-line bg-panel px-2.5 py-[7px]" aria-label={t`Run with`} value={runnerValue(value)} onChange={(e) => pick(e.target.value)}>
      <option value="">{automatic}</option>
      {direct && <option value="direct">{t`Nothing, run it directly`}</option>}
      <option value="wine">Wine</option>
      {listed.map((p) => (
        <option key={p.path} value={`proton:${p.path}`}>
          {p.name}
        </option>
      ))}
      <option value="other">{t`Another Proton…`}</option>
    </select>
  );
}

/** What Automatic runs Windows programs with here, by name: a Proton Steam has, else Wine; null with neither, undefined until known. */
export function useAutomaticRunner() {
  const { config } = useLauncher();
  const [name, setName] = useState<string | null>();
  // Only Linux runs Windows programs through a runner: elsewhere there's nothing to look for.
  const linux = config.os === "linux";
  useEffect(() => {
    if (linux) native.automaticRunner().then(setName, () => setName(null));
  }, [linux]);
  return name;
}

/** A runner Settings set, by name. */
const runnerName = (runner: NonNullable<Runner>) => (runner.kind === "proton" ? folderName(runner.path) : runner.kind === "wine" ? "Wine" : t`Nothing, run it directly`);

/** Automatic's line in a Run with dropdown, saying what it runs Windows programs with. */
const automaticLine = (name: string | null | undefined) =>
  name === undefined ? t`Automatic` : name === null ? t`Automatic (no Proton or Wine found)` : t`Automatic: ${name}`;

/** One app's Run with: its first line is what Settings runs Windows programs with, which the app keeps to unless it has its own. */
function AppRunner({ value, onChange, onError, defaultRunner }: { value: Runner; onChange: (runner: Runner) => void; onError: (error: string) => void; defaultRunner?: WindowsRunner }) {
  const automatic = useAutomaticRunner();
  const name = defaultRunner && runnerName(defaultRunner);
  const first = name ? t({ message: `As in Settings: ${name}`, comment: "Run with: the runner chosen in Settings for every Windows app" }) : automaticLine(automatic);
  return <RunnerSelect value={value} onChange={onChange} onError={onError} automatic={first} direct />;
}

/** Whether a port with its own setup file was found to have one, by its folder: asked once a session. */
const portSetups = new Map<string, Promise<boolean>>();

/**
 * Whether the app's port has its own setup file, which makes Play start it past its own launcher window: only then is
 * there a launcher window to choose. False until known, and on a phone.
 */
export function useOwnLauncher(slug: string | undefined, install: Pick<Install, "folder" | "dir"> | undefined): boolean {
  const { client, config } = useLauncher();
  const [has, setHas] = useState(false);
  const desktop = config.os !== "android" && config.os !== "ios";
  const folder = install?.folder;
  const dir = install?.dir;
  useEffect(() => {
    setHas(false);
    if (!desktop || !folder) return;
    let current = true;
    const key = `${dir ?? ""}|${folder}`;
    let asked = portSetups.get(key);
    if (!asked) {
      asked = setupFileText(client, slug).then((text) => native.portSetupPresent(folder, dir, text)).catch(() => false);
      portSetups.set(key, asked);
    }
    void asked.then((found) => current && setHas(found));
    return () => void (current = false);
  }, [desktop, folder, dir, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return has;
}

/** Whether Play opens the app's own launcher window first: as the app's Launch options say, else as Settings does. */
export const opensOwnLauncher = (settings: Pick<Settings, "openOwnLauncher">, install: Pick<Install, "launch"> | undefined) =>
  install?.launch?.ownLauncher ?? settings.openOwnLauncher !== false;

/** The other way to start it, beside Play: its own launcher window, or straight in when Play opens that window. */
export function ownLauncherAction(opens: boolean) {
  return opens
    ? { text: t({ message: "Go straight into the app", comment: "Starts an app past its own launcher window, where Play would open that window first" }), own: false }
    : { text: t({ message: "Open app's launcher", comment: "Starts an app with its own launcher window first, where Play would go straight into the app" }), own: true };
}

/** Settings' choice of what Play does for an app with its own launcher window, which Quiver otherwise skips. */
export function OwnLauncherSetting() {
  const { config, settings, setSettings } = useLauncher();
  if (config.os === "android" || config.os === "ios") return null;
  return (
    <section className="settings-section -mx-[min(18px,var(--gutter))] -mt-[7px] grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-strong/[0.046] p-[18px] pt-[25px] transition-[background-color] duration-180 data-[folded=true]:mt-0 data-[folded=true]:pt-[18px] data-[folded=true]:not-data-[side-open]:bg-transparent data-[side-open]:bg-strong/[0.092] in-[.settings-results]:m-0 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden" aria-label={t`When you press Play`}>
      <SettingsHeading
        icon={<SquareMenu size={16} aria-hidden="true" />}
        title={<Trans>When you press Play</Trans>}
        summary={t({ message: "Skip or open an app's own launcher", comment: "Settings: short description under the When you press Play heading" })}
        details={t({ message: "Whether Play skips an app's own launcher window or opens it first. Each app's launch options can choose otherwise.", comment: "Settings: description under the When you press Play heading, while it's open" })}
      />
      <label className="panel-field grid gap-[5px]">
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>When you press Play</Trans>
        </span>
        <select
          className="min-w-0 max-w-full rounded-lg border border-line bg-panel px-2.5 py-[7px]"
          value={settings.openOwnLauncher !== false ? "own" : "straight"}
          onChange={(e) => setSettings({ ...settings, openOwnLauncher: e.target.value === "own" ? undefined : false })}
        >
          <option value="straight">{t`Go straight into the app`}</option>
          <option value="own">{t`Open the app's own launcher first`}</option>
        </select>
      </label>
      <p className="muted">
        <Trans>Some apps have their own launcher window for settings, controllers and mods.</Trans>
      </p>
    </section>
  );
}

/** Settings' Run with for every Windows program on Linux, where an app has none of its own (Launch options). */
export function WindowsRunnerSetting() {
  const { config, settings, setSettings } = useLauncher();
  const automatic = useAutomaticRunner();
  const [error, setError] = useState<string | null>(null);
  if (config.os !== "linux") return null;
  return (
    <section className="settings-section -mx-[min(18px,var(--gutter))] -mt-[7px] grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-strong/[0.046] p-[18px] pt-[25px] transition-[background-color] duration-180 data-[folded=true]:mt-0 data-[folded=true]:pt-[18px] data-[folded=true]:not-data-[side-open]:bg-transparent data-[side-open]:bg-strong/[0.092] in-[.settings-results]:m-0 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden" aria-label={t`Windows apps`}>
      <SettingsHeading
        icon={<FaWindows size={16} aria-hidden="true" />}
        title={<Trans>Windows apps</Trans>}
        summary={t({ message: "Run Windows apps on this computer", comment: "Settings: short description under the Windows apps heading" })}
        details={t({ message: "How apps made for Windows run on this computer: with a Proton that Steam has, with Wine, or with another runner. Each app's own launch options can choose another.", comment: "Settings: description under the Windows apps heading, while it's open" })}
      />
      <label>
        <Trans>Run with</Trans>{" "}
        <RunnerSelect
          value={settings.windowsRunner}
          onChange={(runner) => (setError(null), setSettings({ ...settings, windowsRunner: runner?.kind === "direct" ? undefined : runner }))}
          onError={setError}
          automatic={automaticLine(automatic)}
        />
      </label>
      <p className="muted">
        <Trans>Automatic uses a Proton that Steam has, which comes with what most games need, or Wine where there's no Proton. An app's own launch options can choose another.</Trans>
      </p>
      {error && <p className="job-error">{error}</p>}
    </section>
  );
}

export function LaunchOptionsButton({ id }: { id: string }) {
  const { installs, catalog, config, settings, setLaunch } = useLauncher();
  const install = installs[id];
  const [open, setOpen] = useState(false);
  const [executable, setExecutable] = useState<string | undefined>();
  const [runner, setRunner] = useState<Runner>();
  const [command, setCommand] = useState("");
  const [prefix, setPrefix] = useState("");
  // A prefix Quiver Launcher 3 kept in the app's folder, to offer: where it is, and whether it's Wine's own.
  const [oldPrefix, setOldPrefix] = useState<[string, boolean] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Its own launcher window first, straight in, or as Settings says (unset).
  const [ownLauncher, setOwnLauncher] = useState<boolean | undefined>();
  const hasOwnLauncher = useOwnLauncher(catalog[id]?.slug, install);
  // The executable Quiver starts when the player chooses none, to name it: undefined until known, null when it picks no file.
  const [found, setFound] = useState<string | null>();
  const linux = config.os === "linux";
  useEffect(() => {
    if (!open || !install) return;
    let current = true;
    setFound(install.program);
    if (!install.program)
      native.foundProgram(install.folder, install.dir, install.executables, Boolean(install.wine)).then(
        (path) => current && setFound(path ?? null),
        () => current && setFound(null),
      );
    setOldPrefix(null);
    if (linux) native.oldPrefix(install.folder, install.dir).then((old) => current && setOldPrefix(old), () => {});
    return () => void (current = false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || !install) return;
    setExecutable(install.launch?.executable);
    setRunner(install.launch?.runner);
    setCommand(install.launch?.command ?? "");
    setPrefix(install.launch?.prefix ?? "");
    setOwnLauncher(install.launch?.ownLauncher);
    setError(null);
    // What's saved fills the form as it opens.
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!install) return null;
  const set = Boolean(install.launch);
  if (!open)
    return (
      <button
        className="panel-action opens flex min-h-[38px] w-full items-center gap-2.5 rounded-lg bg-field px-3 py-2 text-left text-sm font-medium whitespace-nowrap hover:bg-field-hover after:mr-[3px] after:ml-auto after:size-1.5 after:flex-none after:-rotate-45 after:border-r-[1.5px] after:border-b-[1.5px] after:border-muted after:content-['']"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" className="flex-none text-text-3" /> <Trans>Launch options</Trans>
        {set && (
          <span className="action-note font-normal text-muted">
            {" "}
            <Trans comment="Beside Launch options: the player changed them">(changed)</Trans>
          </span>
        )}
      </button>
    );
  const choose = () => {
    setError(null);
    native.pickExecutable(install.folder, install.dir, install.program, executable).then(
      (path) => path && setExecutable(path),
      (e) => setError(String(e)),
    );
  };
  const name = found ? fileName(found) : "";
  const unclosed = (command.match(/"/g)?.length ?? 0) % 2 === 1 || (command.match(/'/g)?.length ?? 0) % 2 === 1;
  // A Linux program runs as itself: a runner would only break it, so there's none to choose, and none is kept.
  // The one Quiver finds counts too: an app that came from Quiver Launcher 3 isn't marked as a Windows build.
  const runs = linux && windowsProgram(executable ?? found ?? undefined, install.wine);
  // Run directly, it has no prefix.
  const prefixed = runs && runner?.kind !== "direct";
  const choosePrefix = () => {
    setError(null);
    native.pickFolder(t`Choose a Wine prefix folder`, prefix.startsWith("/") ? prefix : undefined).then(
      (path) => path && setPrefix(path),
      (e) => setError(String(e)),
    );
  };
  return (
    <form
      className="panel-form launch-options grid gap-3 rounded-lg border border-line bg-[color-mix(in_srgb,var(--panel)_55%,var(--bg))] p-3.5 [&>*]:min-w-0 [&_select]:w-full [&_select]:min-w-0"
      aria-label={t`Launch options`}
      onSubmit={(e) => {
        e.preventDefault();
        if (unclosed) return;
        setLaunch(id, { executable, runner: runs ? runner : undefined, prefix: (prefixed && prefix.trim()) || undefined, command: command.trim() || undefined, ownLauncher });
        setOpen(false);
      }}
    >
      <PanelFormHead title={t`Launch options`} onClose={() => setOpen(false)} />
      <div className="launch-program grid gap-1.5">
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>Executable</Trans>
        </span>
        <p className="muted m-0 mb-0.5 text-[13px] text-muted">
          {executable ? (
            <Trans>
              Quiver will launch <code className="[overflow-wrap:anywhere]">{executable}</code> when you press Play.
            </Trans>
          ) : found ? (
            <Trans>
              Quiver will launch <code className="[overflow-wrap:anywhere]" title={found}>{name}</code> when you press Play. You can choose another executable to run instead.
            </Trans>
          ) : found === null ? (
            t`Choose the executable you want Quiver to run. It can be in any folder or drive.`
          ) : (
            "\u00a0"
          )}
        </p>
        {outsideFolder(executable, install.program) && (
          <p className="muted small m-0 mb-0.5 text-xs text-muted">
            <Trans>This file is outside the app&apos;s folder, so Quiver never moves or deletes it.</Trans>
          </p>
        )}
        <div className="row flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
            onClick={choose}
          >
            <Trans>Choose executable…</Trans>
          </button>
          {executable && (
            <button
              type="button"
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              onClick={() => setExecutable(undefined)}
            >
              <Trans>Let Quiver choose</Trans>
            </button>
          )}
        </div>
      </div>
      {runs && (
        <label className="grid gap-1">
          <span className="field-label text-[13px] font-medium text-text-3">
            <Trans>Run with</Trans>
          </span>
          <AppRunner value={runner} onChange={(r) => (setError(null), setRunner(r))} onError={setError} defaultRunner={settings.windowsRunner} />
        </label>
      )}
      {prefixed && (
        <div className="launch-prefix grid gap-1.5">
          <label className="grid gap-1">
            <span className="field-label text-[13px] font-medium text-text-3">
              <Trans>Wine prefix</Trans>
            </span>
            <input
              className="min-h-[38px] w-full min-w-0 rounded-lg border border-line-strong bg-[var(--input-bg)] px-[11px] py-[7px] text-sm outline-none focus:border-accent"
              aria-label={t`Wine prefix`}
              placeholder={t`Quiver's own folder for this app`}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
            />
          </label>
          <span className="muted small text-xs text-muted">
            <Trans>The folder where Wine or Proton keeps this app&apos;s Windows files and settings. Leave it empty to use Quiver&apos;s own.</Trans>
          </span>
          <div className="row flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
              onClick={choosePrefix}
            >
              <Trans>Choose folder…</Trans>
            </button>
            {oldPrefix && oldPrefix[0] !== prefix.trim() && (
              <button
                type="button"
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
                onClick={() => {
                  setPrefix(oldPrefix[0]);
                  // Wine's own prefix runs with Wine; a Proton's with the Proton chosen, as long as it's one.
                  if (oldPrefix[1]) setRunner({ kind: "wine" });
                  else if (runner?.kind === "wine") setRunner(undefined);
                }}
              >
                <Trans comment="Launch options: fills in the Wine prefix folder that Quiver Launcher 3 made for this app">Use the one from Quiver Launcher 3</Trans>
              </button>
            )}
          </div>
        </div>
      )}
      {hasOwnLauncher && (
        <label className="grid gap-1">
          <span className="field-label text-[13px] font-medium text-text-3">
            <Trans>When you press Play</Trans>
          </span>
          <select
            className="w-full min-w-0 rounded-lg border border-line bg-panel px-2.5 py-[7px]"
            value={ownLauncher === undefined ? "" : ownLauncher ? "own" : "straight"}
            onChange={(e) => setOwnLauncher(e.target.value === "" ? undefined : e.target.value === "own")}
          >
            <option value="">
              {settings.openOwnLauncher !== false
                ? t({ message: "Use my default (open the app's own launcher first)", comment: "Launch options: Play does as Settings says" })
                : t({ message: "Use my default (go straight into the app)", comment: "Launch options: Play does as Settings says" })}
            </option>
            <option value="straight">{t`Go straight into the app`}</option>
            <option value="own">{t`Open the app's own launcher first`}</option>
          </select>
          <span className="muted small text-xs text-muted">
            <Trans>If this app has its own launcher window, Quiver skips it unless you choose it here.</Trans>
          </span>
        </label>
      )}
      <label className="grid gap-1">
        <span className="field-label text-[13px] font-medium text-text-3">
          <Trans>Launch flags</Trans>
        </span>
        <input
          className="min-h-[38px] w-full min-w-0 rounded-lg border border-line-strong bg-[var(--input-bg)] px-[11px] py-[7px] text-sm outline-none focus:border-accent"
          aria-label={t`Launch flags`}
          placeholder={linux ? t`e.g. gamemoderun %command% --fullscreen` : t`e.g. --fullscreen`}
          value={command}
          onChange={(e) => setCommand(e.target.value)}
        />
        <span className="muted small text-xs text-muted">
          <Trans>These go after the executable. To put the executable somewhere else, write %command% there. NAME=value at the start sets an environment variable.</Trans>
        </span>
      </label>
      {unclosed && (
        <p className="job-error m-0 text-[13px] text-danger">
          <Trans>A quote isn&apos;t closed.</Trans>
        </p>
      )}
      {error && (
        <p className="job-error m-0 text-[13px] text-danger" role="status">
          {error}
        </p>
      )}
      <div className="row flex flex-wrap items-center gap-2">
        <button className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent hover:bg-accent-hover">
          <Trans>Save</Trans>
        </button>
        <button
          type="button"
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
          onClick={() => setOpen(false)}
        >
          <Trans>Cancel</Trans>
        </button>
        {set && (
          <button
            type="button"
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold hover:bg-field-hover hover:text-strong"
            onClick={() => (setLaunch(id, {}), setOpen(false))}
          >
            <Trans comment="Puts the launch options back as Quiver chose them">Reset</Trans>
          </button>
        )}
      </div>
    </form>
  );
}
