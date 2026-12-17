/**
 * Which download, when a release has several files for this computer (or none matched / format mismatch):
 * the store waits on its `choice`, and remembers the pick for later releases itself (an install's `pick`).
 * Mirrors desktop `ChooseFileDialog`: surfaces VirusTotal verdicts, unapproved files, format matches, and
 * a "Show all files" expansion when additional or unmatched release files exist.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, FileArchive } from "lucide-react";
import type { Asset } from "@quiverlauncher/api";
import { OS_NAMES } from "@quiverlauncher/ui";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useTv, useInputHandler } from "../context";
import { LAYER } from "../input/router";
import { versionLabel } from "../../versions";
import { sizeLabel } from "../../downloads";
import { linuxFormat, type LinuxFormat } from "../../assets";
import {
  TV_ASSET_LIST,
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_LEAD,
  TV_DIALOG_TITLE,
  tvAssetItemClass,
} from "../views/TvPrimitives";

const size = (bytes?: number) => (bytes ? sizeLabel(bytes) : "");

type PickerRow = { kind: "asset"; asset: Asset; allowMatch: boolean } | { kind: "showAll" };

const formatName = (f: LinuxFormat | undefined) =>
  f === "appimage"
    ? t({ message: "an AppImage", comment: "Linux build format name in a sentence, as 'doesn't offer an AppImage'" })
    : f === "flatpak"
      ? t({ message: "a Flatpak", comment: "Linux build format name in a sentence, as 'doesn't offer a Flatpak'" })
      : t({ message: "an archive", comment: "Linux build format name in a sentence, as 'doesn't offer an archive'" });

export function AssetPicker() {
  const { bridge } = useTv();
  const choice = bridge.choice;
  const [index, setIndex] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setIndex(0);
    setShowAll(Boolean(choice && (choice.expandAll || choice.assets.length === 0)));
  }, [choice]);

  const rows: PickerRow[] = useMemo(() => {
    if (!choice) return [];
    const offeredIds = new Set(choice.assets.map((a) => a.id));
    const rest = (choice.all ?? []).filter((a) => !offeredIds.has(a.id));
    const items: PickerRow[] = choice.assets.map((asset) => ({ kind: "asset", asset, allowMatch: false }));
    if (showAll) {
      for (const asset of rest) items.push({ kind: "asset", asset, allowMatch: true });
    } else if (rest.length > 0) {
      items.push({ kind: "showAll" });
    }
    return items;
  }, [choice, showAll]);

  useEffect(() => {
    listRef.current?.querySelector(".focused")?.scrollIntoView({ block: "nearest" });
  }, [index, showAll]);

  const at = rows.length ? Math.min(index, rows.length - 1) : -1;
  const activate = (i: number) => {
    const row = rows[i];
    if (!choice || !row) return;
    if (row.kind === "showAll") setShowAll(true);
    else choice.resolve(row.asset);
  };

  useInputHandler(
    {
      onAction(action) {
        if (!choice) return;
        if (action === "up" && rows.length) setIndex((i) => Math.max(0, i - 1));
        else if (action === "down" && rows.length) setIndex((i) => Math.min(rows.length - 1, i + 1));
        else if (action === "accept" && at >= 0) activate(at);
        else if (action === "back") choice.resolve(null);
      },
      hints: () => [
        ...(at >= 0
          ? [
              {
                action: "accept" as const,
                label: rows[at]?.kind === "showAll" ? t`Show all files` : t({ message: "Download this", comment: "Controller hint: picks the focused file of a release to download" }),
              },
            ]
          : []),
        { action: "back", label: t`Cancel` },
      ],
    },
    LAYER.dialog,
    Boolean(choice),
  );

  if (!choice) return null;
  const name = choice.entry.projectName;
  const version = versionLabel(choice.version);
  const unapproved = new Set(choice.unapproved ?? []);
  const showLabels = Boolean(choice.unmatched || choice.reason === "pick" || choice.reason === "format_mismatch" || choice.installedFile || showAll);
  const missingFormat = formatName(choice.installedFormat);
  const intro =
    choice.reason === "format_mismatch"
      ? t`${name} ${version} doesn't offer ${missingFormat} (what you currently have installed). You can switch to the offered download, or pick another file below.`
      : choice.reason === "pick"
        ? choice.unmatched
          ? t`None of ${name} ${version}'s offered files are marked for your computer. Pick a file below to install.`
          : t`Choose which file of ${name} ${version} to install.`
        : choice.unmatched
          ? t`None of ${name} ${version}'s files are marked for your computer. If you know which one runs on it, pick it.`
          : t`${name} ${version} has more than one file for your computer.`;

  const metaFor = (a: Asset, allowMatch: boolean) => {
    const verdict = a.scan?.verdict;
    const engines = a.scan?.engines;
    const statusText =
      verdict === "flagged"
        ? engines
          ? t`Flagged by VirusTotal (${engines})`
          : t`Flagged by VirusTotal`
        : verdict === "warning"
          ? engines
            ? t`VirusTotal warning (${engines})`
            : t`VirusTotal warning`
          : verdict === "pending"
            ? t({ message: "Virus scan not finished", comment: "A release file Quiver doesn't offer while its virus scan runs, in Which download?'s Show all files" })
            : unapproved.has(a.id)
              ? t({ message: "Not approved", comment: "A release file a maintainer didn't tick for the app, in Which download?'s Show all files" })
              : "";
    const parts = [
      showLabels ? (a.os === "unknown" ? t`Platform unspecified` : (OS_NAMES[a.os] ?? a.os)) : "",
      a.architecture !== "unknown" ? a.architecture : "",
      size(a.size),
      choice.installedFile && a.filename === choice.installedFile
        ? t({ message: "Currently installed", comment: "Badge on the release file the player currently has installed, in Which download?" })
        : "",
      allowMatch && choice.installedFormat && linuxFormat(a.filename) === choice.installedFormat
        ? t({ message: "Matches installed", comment: "Badge on an unoffered file that matches the format the player currently has installed" })
        : "",
      statusText,
    ].filter(Boolean);
    return { text: parts.join(" · "), flagged: verdict === "flagged" || verdict === "warning" };
  };

  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-modal="true" aria-label={t`Choose a download`}>
      <section className={TV_DIALOG}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>
            <Trans>Which download?</Trans>
          </h2>
          <p className={TV_DIALOG_LEAD}>
            {intro}{" "}
            {!choice.unmatched && choice.reason !== "format_mismatch" && <Trans>Quiver remembers the one you pick.</Trans>}
          </p>
          <ul ref={listRef} className={TV_ASSET_LIST}>
            {rows.map((row, i) => {
              if (row.kind === "showAll") {
                return (
                  <li
                    key="show-all"
                    className={`${tvAssetItemClass(i === at)} [&>span]:flex-1 [&>span]:truncate`}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => activate(i)}
                  >
                    <ChevronDown aria-hidden="true" className="text-muted" />
                    <span>
                      <Trans>Show all files</Trans>
                    </span>
                  </li>
                );
              }
              const a = row.asset;
              const meta = metaFor(a, row.allowMatch);
              return (
                <li
                  key={a.id}
                  className={`${tvAssetItemClass(i === at)} [&>span]:flex-1 [&>span]:truncate [&>small]:text-muted`}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => activate(i)}
                >
                  {meta.flagged ? <AlertTriangle aria-hidden="true" className="text-danger" /> : <FileArchive aria-hidden="true" className="text-muted" />}
                  <span>{a.filename}</span>
                  <small className={meta.flagged ? "text-danger!" : undefined}>{meta.text}</small>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
