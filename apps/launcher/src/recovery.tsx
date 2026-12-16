/**
 * Library snapshots: the launcher keeps earlier copies of the library, so a
 * damaged or emptied one can be put back. When a saved file can't be read,
 * or is gone though snapshots show a library, the launcher opens here
 * instead of starting over it; Settings can restore one any time.
 */
import { useEffect, useState } from "react";
import { ArchiveRestore } from "lucide-react";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import type { MessageDescriptor } from "@lingui/core";
import { native, type Snapshot, type StateProblem } from "./native";

// A whole sentence for each file, put in the language when shown.
const DAMAGED: Record<string, MessageDescriptor> = {
  library: msg`The file with your library is damaged.`,
  installs: msg`The file with your list of installed apps is damaged.`,
  settings: msg`The file with your settings is damaged.`,
  collections: msg`The file with your playlists is damaged.`,
};
const MISSING: Record<string, MessageDescriptor> = {
  library: msg`The file with your library is missing.`,
  installs: msg`The file with your list of installed apps is missing.`,
  settings: msg`The file with your settings is missing.`,
  collections: msg`The file with your playlists is missing.`,
};

const when = (at: number) => new Date(at).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });
const apps = (n: number) => plural(n, { one: "# app", other: "# apps" });

/** Restores a snapshot, then starts the launcher again on it. */
const restore = (id: string) => native.restoreSnapshot(id).then(() => window.location.reload());

function SnapshotList({ snapshots, onRestore }: { snapshots: Snapshot[]; onRestore: (id: string) => void }) {
  return (
    <ul className="snapshots m-0 grid w-full max-w-[420px] list-none gap-2 p-0" aria-label={t`Backups`}>
      {snapshots.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-3.5 py-2.5 text-sm text-fg">
          <span className="min-w-0 text-fg">
            {when(s.at)} · {apps(s.apps)}
          </span>
          <button
            className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-3 py-1.5 text-[13px] font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
            onClick={() => onRestore(s.id)}
          >
            <Trans>Restore</Trans>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Shown instead of the launcher while a saved file can't be used. */
export function Recovery({ problems }: { problems: StateProblem[] }) {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void native.listSnapshots().then(setSnapshots, () => setSnapshots([])), []);
  const fail = (e: unknown) => setError(String(e));
  return (
    <main
      className="empty recovery mx-auto flex min-h-screen w-full max-w-[600px] flex-col items-center justify-center gap-3.5 px-5 py-16 text-center text-muted"
      role="alert"
      aria-label={t`Library problem`}
    >
      <h2 className="m-0 text-xl font-semibold text-strong">
        <Trans>Quiver couldn&apos;t open your library</Trans>
      </h2>
      {problems.map((p) => {
        const sentence = (p.problem === "damaged" ? DAMAGED : MISSING)[p.name];
        return (
          <p key={p.name} className="m-0 max-w-[520px] text-sm text-text-2">
            {sentence ? i18n._(sentence) : p.problem === "damaged" ? t`A file Quiver keeps is damaged.` : t`A file Quiver keeps is missing.`}
          </p>
        );
      })}
      {snapshots?.length ? (
        <>
          <p className="m-0 max-w-[520px] text-sm text-muted">
            <Trans>Restore a backup Quiver kept. The newest is first.</Trans>
          </p>
          <SnapshotList snapshots={snapshots.slice(0, 10)} onRestore={(id) => restore(id).catch(fail)} />
        </>
      ) : (
        snapshots && (
          <p className="m-0 max-w-[520px] text-sm text-muted">
            <Trans>There are no backups to restore.</Trans>
          </p>
        )
      )}
      <button
        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-4 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
        onClick={() => native.startEmptyLibrary().then(() => window.location.reload(), fail)}
      >
        <Trans>Continue without restoring</Trans>
      </button>
      <p className="muted small m-0 max-w-[520px] text-xs text-muted">
        <Trans>Apps installed on this computer stay in your library. A damaged file is kept beside the new one, so nothing is deleted.</Trans>
      </p>
      {error && <p className="job-error m-0 max-w-[520px] text-[13px] text-danger">{error}</p>}
    </main>
  );
}

/** Settings: restore a backup of the library. */
export function Snapshots() {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [asking, setAsking] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!snapshots)
    return (
      <button
        className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-line bg-field px-3.5 py-2 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
        onClick={() => native.listSnapshots().then(setSnapshots, (e) => setError(String(e)))}
      >
        <ArchiveRestore size={15} aria-hidden="true" /> <Trans>Choose a backup…</Trans>
      </button>
    );
  const taken = asking ? when(asking.at) : "";
  const count = asking?.apps ?? 0;
  return (
    <div className="snapshot-picker flex flex-col gap-2.5">
      {asking ? (
        <div className="confirm flex max-w-[480px] flex-col gap-2.5 rounded-xl border border-accent bg-panel p-3.5" role="group" aria-label={t`Restore backup`}>
          <p className="m-0 text-sm text-fg">
            {t`Replace your library with the one from ${taken} (${plural(count, { one: "# app", other: "# apps" })})? Your library as it is now is kept as a backup too.`}
          </p>
          <div className="row flex flex-wrap items-center gap-2">
            <button
              className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
              onClick={() => restore(asking.id).catch((e) => setError(String(e)))}
            >
              <Trans>Restore</Trans>
            </button>
            <button
              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-field px-3.5 py-1.5 text-sm font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
              onClick={() => setAsking(null)}
            >
              <Trans>Cancel</Trans>
            </button>
          </div>
        </div>
      ) : snapshots.length ? (
        <SnapshotList snapshots={snapshots.slice(0, 10)} onRestore={(id) => setAsking(snapshots.find((s) => s.id === id) ?? null)} />
      ) : (
        <p className="muted m-0 text-sm text-muted">
          <Trans>There are no backups yet.</Trans>
        </p>
      )}
      {error && <p className="job-error m-0 text-[13px] text-danger">{error}</p>}
    </div>
  );
}
