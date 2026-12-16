/**
 * Settings → Game copies: the folders the player keeps their ROMs and disc images in, for each console or for all of
 * them. When a game needs the player's own copy (own-copy-setup.tsx), its setup looks for it in its consoles' folders,
 * and only there.
 */
import { useState } from "react";
import { Disc3, FolderPlus, X } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useLauncher } from "./store";
import { native } from "./native";
import { EVERY_CONSOLE, withCopyFolder } from "./own-copy";
import { foldersOn } from "./detail";

/**
 * Once, for a player who finished the setup before it asked where their games are (or skipped it): a banner to say
 * where. Answered by adding a folder, by Not now, or by the setup's step.
 */
export function GameCopiesNotice({ onOpen }: { onOpen: () => void }) {
  const { settings, setSettings, config } = useLauncher();
  const set = Object.keys(settings.copyFolders ?? {}).length > 0;
  if (!foldersOn(config.os) || !settings.setupDone || settings.copyFoldersAsked || set) return null;
  const answer = () => setSettings((s) => ({ ...s, copyFoldersAsked: true }));
  return (
    <div
      className="banner game-copies-notice mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-accent/33 bg-accent/[0.08] px-4 py-3.5 text-sm"
      role="status"
      aria-label={t`Game copies`}
    >
      <Disc3 size={18} className="shrink-0 text-accent" aria-hidden="true" />
      <p className="m-0 flex-[1_1_220px]">
        <Trans>Some apps need your own copy of a game, like a ROM or a disc image. Tell Quiver where you keep them for each console, and it finds them for you.</Trans>
      </p>
      <button
        className="primary inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-[7px] text-[13px] font-medium whitespace-nowrap text-on-accent shadow-none transition-colors hover:bg-accent-hover"
        onClick={() => (answer(), onOpen())}
      >
        <FolderPlus size={15} aria-hidden="true" /> <Trans>Add folders…</Trans>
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

/** `inSetup`: in the first start's setup, which says what it's for itself. */
export function GameCopySettings({ inSetup: _inSetup = false }: { inSetup?: boolean }) {
  const { settings, setSettings, consoles } = useLauncher();
  const folders = settings.copyFolders ?? {};
  const [adding, setAdding] = useState("");
  const nameOf = (id: string) => (id === EVERY_CONSOLE ? t`Every console` : (consoles.find((c) => c.id === id)?.name ?? id));
  // Every console's first, then the consoles with folders, by name.
  const set = [EVERY_CONSOLE, ...Object.keys(folders).filter((id) => id !== EVERY_CONSOLE).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))];
  const unset = consoles.filter((c) => !folders[c.id]).sort((a, b) => a.name.localeCompare(b.name));

  const add = async (id: string) => {
    const console = nameOf(id);
    const folder = await native.pickFolder(id === EVERY_CONSOLE ? t`Choose a folder you keep game copies in` : t`Choose where you keep your ${console} games`, folders[id]?.[0]);
    if (folder) setSettings((s) => ({ ...s, copyFolders: withCopyFolder(s.copyFolders, id, folder, true) }));
  };
  const remove = (id: string, folder: string) => setSettings((s) => ({ ...s, copyFolders: withCopyFolder(s.copyFolders, id, folder, false) }));

  return (
    <section className="settings-section game-copies grid grid-cols-[minmax(0,1fr)] gap-3 pt-0" aria-label={t`Game copies`}>
      {/* In Settings, its heading says what it's for (settings-page.tsx's GameCopiesPart). */}
      {/* Above the consoles, so it isn't pushed further down with every one added. */}
      {unset.length > 0 && (
        <label className="game-copy-add grid max-w-[360px] grid-cols-[minmax(0,1fr)] gap-1.5 text-[13px] text-fg">
          <span className="font-medium text-text-2">
            <Trans>Add folders for a console</Trans>
          </span>
          <select
            className="min-w-0 max-w-full rounded-lg border border-line bg-panel px-2.5 py-[7px] text-[13px] text-fg focus:border-accent"
            value={adding}
            onChange={(e) => {
              const id = e.target.value;
              setAdding("");
              if (id) void add(id);
            }}
          >
            <option value="">{t`Choose a console…`}</option>
            {unset.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className="game-copy-consoles my-3 grid list-none gap-3 p-0">
        {set.map((id) => {
          const console = nameOf(id);
          return (
            <li key={id} className="rounded-lg border border-line bg-panel/60 px-3 py-2.5">
              <div className="game-copy-console flex items-center justify-between gap-2.5">
                <strong className="text-[14px] font-semibold text-strong">{console}</strong>
                <button
                  className="inline-flex min-h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-field px-3 py-1.5 text-[12.5px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
                  onClick={() => void add(id)}
                  aria-label={t`Add a folder for ${console}`}
                >
                  <FolderPlus size={15} aria-hidden="true" /> <Trans>Add folder…</Trans>
                </button>
              </div>
              {(folders[id] ?? []).map((folder) => (
                <div key={folder} className="game-copy-folder mt-1.5 flex items-center gap-1.5 text-[13px]">
                  <span className="min-w-0 flex-1 truncate text-muted" title={folder}>
                    {folder}
                  </span>
                  <button
                    className="icon grid min-h-0 flex-none place-items-center rounded-md border-0 bg-transparent p-1 text-muted transition-colors hover:bg-field hover:text-strong focus-visible:text-strong"
                    onClick={() => remove(id, folder)}
                    aria-label={t`Stop looking in ${folder} for ${console}`}
                    title={t`Remove`}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
              ))}
              {id === EVERY_CONSOLE && !folders[id]?.length && (
                <p className="muted small m-0 mt-1 text-[12px] text-muted">
                  <Trans>For a folder with games for many consoles in it.</Trans>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
