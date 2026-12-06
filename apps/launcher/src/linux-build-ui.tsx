import { useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import type { Entry } from "@quiverlauncher/api";
import { Dialog } from "./library";
import { linuxBuildNow } from "./linux-build";
import { useLauncher } from "./store";

/** The library's apps on Windows' build through Wine that a Linux build has come out for since, and what to do about them. */
function useLinuxBuilds() {
  const { config, settings, setSettings, catalog, library, installs, jobs, get } = useLauncher();
  const offered = library
    .map((item) => catalog[item.id])
    .filter((entry): entry is NonNullable<typeof entry> =>
      Boolean(entry && !jobs[entry.id] && linuxBuildNow({ entry, install: installs[entry.id], os: config.os, arch: config.arch, hidden: settings.linuxBuildHidden })),
    );
  return {
    offered,
    /** Installs the Linux build, as the menu's Switch to the Linux version does; updates then keep to it. */
    switchTo: (entry: Entry) => void get(catalog[entry.id] ?? entry, undefined, { platform: "linux" }),
    /** Not now: these apps are no longer told of. */
    hide: (ids: string[]) => setSettings((s) => ({ ...s, linuxBuildHidden: [...new Set([...(s.linuxBuildHidden ?? []), ...ids])] })),
  };
}

/**
 * On an app's page, on Linux: a Linux build has come out since the player installed Windows' build through Wine, which
 * had none then. Switching installs it; Not now stops telling of it for this app. None for a player who chose Windows'
 * build over a Linux one.
 */
export function LinuxBuildNotice({ entry }: { entry: Entry }) {
  const { offered, switchTo, hide } = useLinuxBuilds();
  if (!offered.some((e) => e.id === entry.id)) return null;
  const name = entry.projectName;
  return (
    <section className="panel content-panel share-setup-panel share-setup-prompt linux-build-prompt" aria-label={t`Linux version`}>
      <p>
        <Trans>{name} has a Linux version now. Yours is the Windows version.</Trans>
      </p>
      <div className="row">
        <button type="button" className="button small" onClick={() => switchTo(entry)}>
          <Trans>Switch to the Linux version</Trans>
        </button>
        <button type="button" className="link-button" onClick={() => hide([entry.id])}>
          <Trans comment="Button: stop telling the player this app has a Linux version now">Not now</Trans>
        </button>
      </div>
    </section>
  );
}

/**
 * Over the library, one of its banners: the same, for every app it's so of, as an update taken by itself or with
 * Update all never brings the player to the app's page. One app is switched from here; several are listed to choose.
 */
export function LinuxBuildStrip() {
  const { offered, switchTo, hide } = useLinuxBuilds();
  const [listed, setListed] = useState(false);
  if (!offered.length) return null;
  const [first] = offered;
  const name = first.projectName;
  const count = offered.length;
  return (
    <div className="banner downloads-strip linux-build-strip" role="status" aria-label={t`Linux version`}>
      <p>
        {count === 1 ? (
          <Trans>{name} has a Linux version now. Yours is the Windows version.</Trans>
        ) : (
          <Plural value={count} one="# app in your library has a Linux version now." other="# apps in your library have a Linux version now." />
        )}
      </p>
      {count === 1 ? (
        <button className="primary" onClick={() => switchTo(first)}>
          <Trans>Switch to the Linux version</Trans>
        </button>
      ) : (
        <button className="primary" onClick={() => setListed(true)}>
          <Trans comment="Button: list the apps that have a Linux version now, to switch them">Review</Trans>
        </button>
      )}
      <button onClick={() => hide(offered.map((e) => e.id))}>
        <X size={15} className="strip-icon" aria-hidden="true" />
        <span className="strip-label">
          <Trans>Not now</Trans>
        </span>
      </button>
      {listed &&
        createPortal(
          <Dialog label={t`Linux versions`} onClose={() => setListed(false)}>
            <div className="detail-body program-prompt linux-build-dialog">
              <h2>
                <Trans>Linux versions</Trans>
              </h2>
              <p className="muted">
                <Trans>These apps have a Linux version now. You have their Windows versions.</Trans>
              </p>
              <ul className="linux-build-list">
                {offered.map((entry, i) => (
                  <li key={entry.id}>
                    <strong>{entry.projectName}</strong>
                    <button className="primary" autoFocus={i === 0} onClick={() => switchTo(entry)}>
                      <Trans>Switch to the Linux version</Trans>
                    </button>
                    <button onClick={() => hide([entry.id])}>
                      <Trans comment="Button: stop telling the player this app has a Linux version now; they stay on its Windows version">Keep the Windows version</Trans>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="row">
                <button onClick={() => setListed(false)}>
                  <Trans>Close</Trans>
                </button>
              </div>
            </div>
          </Dialog>,
          document.body,
        )}
    </div>
  );
}
