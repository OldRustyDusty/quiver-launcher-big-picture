/** The bridge over the live store, for TV mode's views. */
import { useMemo, useRef, useSyncExternalStore } from "react";
import type { AppQuery, Entry, Release } from "@quiverlauncher/api";
import { useLauncher } from "../store";
import { InstallQueue, libraryApps, toTvApp, type BridgeInput } from "./bridge";

/** One queue for the one store. */
const queue = new InstallQueue();

/** A turn of the event loop, so React has applied the last install's changes before the next one reads them. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function useBridge() {
  const launcher = useLauncher();
  // Queued installs run later: they must use the store as it is then, not as it was when they were queued.
  const latest = useRef(launcher);
  latest.current = launcher;
  const queued = useSyncExternalStore(queue.subscribe, () => queue.queued);
  const { library, installs, jobs, catalog } = launcher;
  const input: BridgeInput = useMemo(() => ({ library, installs, jobs, catalog, queued }), [library, installs, jobs, catalog, queued]);
  const apps = useMemo(() => libraryApps(input), [input]);

  const { config, consoles, consoleNames, choice, oldLibrary, client } = launcher;
  const activeInstall = queue.active;
  const oldApps = useMemo(() => oldLibrary?.apps ?? [], [oldLibrary]);

  return useMemo(
    () => ({
      apps,
      input,
      config,
      consoles,
      consoleNames,
      /** The release file the player must pick, when several fit. */
      choice,
      activeInstall,
      /** An app from the catalog (Discover) as TV mode shows it. */
      view: (entry: Entry) => toTvApp(entry, input, input.library.find((i) => i.id === entry.id && !i.removed)),
      /** Plays it; an error it had (a launch that failed, an update that didn't install) is put away, as the desktop's Dismiss does. */
      play: (id: string) => {
        const job = latest.current.jobs[id];
        if (job && "error" in job) latest.current.dismiss(id);
        return latest.current.play(id);
      },
      /** Adds the app to the library and installs it (or the given release). */
      install: (entry: Entry, release?: Release) => {
        // In the library at once, so it shows there (and in its console's tab) while it waits its turn.
        latest.current.cache([entry]);
        latest.current.add(entry);
        return queue.enqueue(entry.id, async () => {
          await settle();
          await latest.current.get(entry, release);
        });
      },
      /** Installs the newest verified release over the installed one. */
      update: (id: string) =>
        queue.enqueue(id, async () => {
          await settle();
          const entry = latest.current.catalog[id];
          if (entry) await latest.current.get(entry);
        }),
      /** Updates and waits for it; resolves to why it failed, or null when it worked. */
      updateAndWait: async (id: string): Promise<string | null> => {
        await queue.enqueue(id, async () => {
          await settle();
          const entry = latest.current.catalog[id];
          if (entry) await latest.current.get(entry);
        });
        await settle();
        const job = latest.current.jobs[id];
        return job && "error" in job ? job.error : null;
      },
      /** Takes it out of the queue, or stops its download (as the desktop's Cancel download). */
      cancel: (id: string) => void (queue.cancel(id) || latest.current.cancel(id)),
      /** The apps of a Quiver Launcher 3 library on this computer, to bring over (the launcher finds it). */
      oldApps,
      /** Brings it over: installed apps stay where they are. Resolves to the names that couldn't come. */
      importOld: () => (latest.current.oldLibrary ? latest.current.importOld(latest.current.oldLibrary) : Promise.resolve([])),
      /** Uninstalls: its files go, and it stays in the library to install again, as the desktop's Uninstall does. */
      uninstall: (id: string) => latest.current.uninstall(id),
      /** Uninstalls it, if it's installed, and takes it out of the library (and the account's), as the desktop's Remove does. */
      remove: (id: string) => latest.current.remove(id),
      releases: (slug: string, limit?: number) => client.releases(slug, limit),
      discover: (query: AppQuery) => client.apps({ os: config.os, ...query }),
    }),
    [apps, input, config, consoles, consoleNames, choice, activeInstall, oldApps, client],
  );
}

export type Bridge = ReturnType<typeof useBridge>;
