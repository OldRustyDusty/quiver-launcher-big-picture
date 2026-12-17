/**
 * Controller-first Launch options drawer for TV mode:
 * - When you press Play (own launcher vs go straight in, when supported)
 * - Run with (Linux + Windows program: Automatic / Direct / Wine / Proton list)
 * - Start program (pick from programs in folder, Let Quiver choose, or file picker)
 * - Play with menu (toggle multiple programs to prompt when pressing Play)
 * - Launch arguments (edited via TV mode's on-screen keyboard, with quote check)
 */
import { useEffect, useState } from "react";
import { Check, FolderSearch, Play, RotateCcw, SquareMenu, SquareTerminal, Terminal } from "lucide-react";
import { FaWindows } from "react-icons/fa6";
import { t } from "@lingui/core/macro";
import { useLauncher } from "../../store";
import { native, type LaunchOptions, type Proton } from "../../native";
import { outsideFolder, useAutomaticRunner, useOwnLauncher, windowsProgram } from "../../launch-options";
import type { TvApp } from "../bridge";
import { LAYER } from "../input/router";
import { TvDrawer, type DrawerRow } from "./TvDrawer";
import { TV_ERROR } from "./TvPrimitives";
import { Osk } from "./Osk";

type Runner = LaunchOptions["runner"];
const runnerValue = (runner: Runner) => (!runner ? "" : runner.kind === "proton" ? `proton:${runner.path}` : runner.kind);
const runnerFrom = (value: string): Runner =>
  value === "direct" || value === "wine" ? { kind: value } : value.startsWith("proton:") ? { kind: "proton", path: value.slice(7) } : undefined;
const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
const folderName = (path: string) => path.replace(/[/\\]+$/, "").split(/[/\\]/).pop() || path;

type SubScreen = "program" | "play-with" | "args" | null;

export function TvLaunchOptions({
  app,
  onClose,
  onNotice,
}: {
  app: TvApp;
  onClose: () => void;
  onNotice: (text: string) => void;
}) {
  const { installs, config, settings, setLaunch } = useLauncher();
  const install = installs[app.id];
  const linux = config.os === "linux";
  const hasOwnLauncher = useOwnLauncher(app.slug, install);
  const autoRunner = useAutomaticRunner();

  const [found, setFound] = useState<string | null | undefined>(install?.program);
  const [programs, setPrograms] = useState<string[] | null>(null);
  const [protons, setProtons] = useState<Proton[]>([]);
  const [sub, setSub] = useState<SubScreen>(null);
  const [argsDraft, setArgsDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!install) return;
    let live = true;
    if (!install.program) {
      void native
        .foundProgram(install.folder, install.dir, install.executables, Boolean(install.wine))
        .then((p) => live && setFound(p ?? null), () => live && setFound(null));
    }
    if (!install.program && !install.installer) {
      void native
        .listPrograms(install.folder, install.dir)
        .then((list) => live && setPrograms(list), () => live && setPrograms([]));
    } else {
      setPrograms([]);
    }
    if (linux) {
      void native.listProtons().then((list) => live && setProtons(list), () => live && setProtons([]));
    }
    return () => void (live = false);
  }, [install, linux]);

  if (!install) return null;

  const launch = install.launch ?? {};
  const saveLaunch = (patch: Partial<LaunchOptions>) => {
    setError(null);
    const next: LaunchOptions = { ...launch, ...patch };
    setLaunch(app.id, next);
  };

  const runsWindows = linux && windowsProgram(launch.executable ?? found ?? undefined, install.wine);
  const currentProton = launch.runner?.kind === "proton" ? launch.runner.path : undefined;
  const listedProtons =
    currentProton && !protons.some((p) => p.path === currentProton)
      ? [...protons, { name: folderName(currentProton), path: currentProton }]
      : protons;

  const defaultRunnerLabel = settings.windowsRunner
    ? settings.windowsRunner.kind === "proton"
      ? t`As in Settings (${folderName(settings.windowsRunner.path)})`
      : t`As in Settings (Wine)`
    : autoRunner
      ? t`Automatic (${autoRunner})`
      : t`Automatic`;

  const pickedPrograms = launch.programs ?? [];
  const togglePlayWith = (path: string) => {
    const next = pickedPrograms.includes(path) ? pickedPrograms.filter((p) => p !== path) : [...pickedPrograms, path];
    saveLaunch({ programs: next.length ? next : undefined });
  };

  const pickExecutable = () => {
    setError(null);
    void native.pickExecutable(install.folder, install.dir, install.program, launch.executable).then(
      (path) => {
        if (!path) return;
        saveLaunch({ executable: path });
        onNotice(t`Play will start ${fileName(path)}.`);
      },
      (e) => setError(String(e)),
    );
  };

  const rows: DrawerRow[] = [];

  // 1. Own launcher toggle
  if (hasOwnLauncher) {
    rows.push({
      kind: "choice",
      id: "own-launcher",
      icon: <SquareMenu aria-hidden="true" />,
      label: t`When you press Play`,
      detail: t`Skip the game's own launcher window or open it first`,
      options: [
        { value: "default", label: settings.openOwnLauncher !== false ? t`Default (Own launcher)` : t`Default (Straight in)` },
        { value: "own", label: t`Open app's launcher` },
        { value: "straight", label: t`Go straight in` },
      ],
      value: launch.ownLauncher === true ? "own" : launch.ownLauncher === false ? "straight" : "default",
      set: (v) => saveLaunch({ ownLauncher: v === "own" ? true : v === "straight" ? false : undefined }),
    });
  }

  // 2. Linux runner
  if (runsWindows) {
    rows.push({
      kind: "choice",
      id: "runner",
      icon: <FaWindows aria-hidden="true" />,
      label: t`Run with`,
      detail: t`Choose Proton, Wine, or run directly on Linux`,
      options: [
        { value: "", label: defaultRunnerLabel },
        { value: "direct", label: t`Run directly` },
        { value: "wine", label: "Wine" },
        ...listedProtons.map((p) => ({ value: `proton:${p.path}`, label: p.name })),
      ],
      value: runnerValue(launch.runner),
      set: (v) => saveLaunch({ runner: runnerFrom(String(v)) }),
    });
  }

  // 3. Start executable
  const currentExe = launch.executable
    ? fileName(launch.executable)
    : found
      ? t`Auto (${fileName(found)})`
      : t`Automatic`;
  rows.push({
    kind: "action",
    id: "start-program",
    icon: <SquareTerminal aria-hidden="true" />,
    label: t`Start program`,
    detail: outsideFolder(launch.executable, install.program)
      ? t`Outside the game's folder (left untouched on updates)`
      : launch.executable
        ? launch.executable
        : t`Choose which program Play starts`,
    value: currentExe,
    chevron: true,
    run: () => setSub("program"),
  });

  // 4. Play with multi-program list (when app has a folder)
  if (!install.program && !install.installer) {
    rows.push({
      kind: "action",
      id: "play-with",
      icon: <Play aria-hidden="true" />,
      label: t`Play with menu`,
      detail: t`Pick multiple programs to choose from each time you press Play`,
      value: pickedPrograms.length ? String(pickedPrograms.length) : t`Off`,
      chevron: true,
      run: () => setSub("play-with"),
    });
  }

  // 5. Launch arguments (OSK)
  rows.push({
    kind: "action",
    id: "launch-args",
    icon: <Terminal aria-hidden="true" />,
    label: t`Launch arguments`,
    detail: launch.command ? launch.command : t`Extra command-line options (e.g. --fullscreen or %command%)`,
    value: launch.command ? t`Set` : t`None`,
    chevron: true,
    run: () => {
      setArgsDraft(launch.command ?? "");
      setSub("args");
    },
  });

  // 6. Reset all launch options (when customized)
  if (install.launch) {
    rows.push({
      kind: "action",
      id: "reset-launch",
      divider: true,
      icon: <RotateCcw aria-hidden="true" />,
      label: t`Reset launch options`,
      detail: t`Go back to Quiver's automatic launch settings`,
      run: () => {
        setLaunch(app.id, {});
        onNotice(t`Launch options reset.`);
      },
    });
  }

  // Sub-drawer: Start program picker
  const programRows: DrawerRow[] = [
    {
      kind: "action",
      id: "exe-auto",
      icon: !launch.executable ? <Check aria-hidden="true" /> : <RotateCcw aria-hidden="true" />,
      label: t`Let Quiver choose`,
      detail: found ? t`Currently picks ${fileName(found)}` : t`Automatic`,
      value: !launch.executable ? "✓" : "",
      run: () => {
        saveLaunch({ executable: undefined });
        onNotice(t`Play will pick the program automatically.`);
        setSub(null);
      },
    },
    ...(programs ?? []).map((path): DrawerRow => ({
      kind: "action",
      id: `exe:${path}`,
      icon: launch.executable === path ? <Check aria-hidden="true" /> : <Play aria-hidden="true" />,
      label: fileName(path),
      detail: path !== fileName(path) ? path : undefined,
      value: launch.executable === path ? "✓" : "",
      run: () => {
        saveLaunch({ executable: path });
        onNotice(t`Play will start ${fileName(path)}.`);
        setSub(null);
      },
    })),
    {
      kind: "action",
      id: "exe-browse",
      divider: true,
      icon: <FolderSearch aria-hidden="true" />,
      label: t`Choose executable…`,
      detail: t`Pick any executable file on this computer`,
      run: () => {
        setSub(null);
        pickExecutable();
      },
    },
  ];

  // Sub-drawer: Play with multi-select
  const playWithRows: DrawerRow[] = (programs ?? []).map((path): DrawerRow => {
    const active = pickedPrograms.includes(path);
    return {
      kind: "action",
      id: `pw:${path}`,
      icon: active ? <Check aria-hidden="true" /> : <Play aria-hidden="true" />,
      label: fileName(path),
      detail: path !== fileName(path) ? path : undefined,
      value: active ? "✓" : "",
      acceptLabel: active ? t`Remove` : t`Add`,
      run: () => togglePlayWith(path),
    };
  });

  return (
    <>
      <TvDrawer
        title={t`Launch options`}
        subtitle={app.title}
        banner={error ? <p className={TV_ERROR}>{error}</p> : undefined}
        rows={rows}
        onClose={onClose}
        active={sub === null}
        wide
        className="tv-launch-options"
      />
      {sub === "program" && (
        <TvDrawer
          title={t`Start program`}
          subtitle={app.title}
          rows={programRows}
          onClose={() => setSub(null)}
          layer={LAYER.dialog}
        />
      )}
      {sub === "play-with" && (
        <TvDrawer
          title={t`Play with menu`}
          subtitle={t`Tick programs to choose between when pressing Play`}
          rows={playWithRows}
          onClose={() => setSub(null)}
          layer={LAYER.dialog}
          emptyText={programs === null ? t`Looking in the game's folder…` : t`No programs found in this folder.`}
        />
      )}
      {sub === "args" && (
        <Osk
          title={t`Launch arguments`}
          value={argsDraft}
          onChange={setArgsDraft}
          onDone={(value) => {
            const trimmed = value.trim();
            const unclosed = (trimmed.match(/"/g)?.length ?? 0) % 2 === 1 || (trimmed.match(/'/g)?.length ?? 0) % 2 === 1;
            if (unclosed) {
              setError(t`Check your quotes — there's an unclosed quote in the launch arguments.`);
              setSub(null);
              return;
            }
            saveLaunch({ command: trimmed || undefined });
            onNotice(trimmed ? t`Launch arguments saved.` : t`Launch arguments cleared.`);
            setSub(null);
          }}
          onCancel={() => setSub(null)}
        />
      )}
    </>
  );
}
