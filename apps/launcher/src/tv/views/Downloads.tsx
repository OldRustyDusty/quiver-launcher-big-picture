/**
 * Downloads: Update all (when there are updates), then what's
 * downloading, waiting, failed, and finished this session. A plays a finished
 * game or retries a failed one; X updates all, or (held) takes a waiting
 * download out of the queue or stops one downloading.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Download, RefreshCw } from "lucide-react";
import { plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useTv, useInputHandler } from "../context";
import { SourcedImage, cardSources } from "@quiverlauncher/ui";
import type { TvApp } from "../bridge";
import type { InputAction } from "../input/actions";
import type { ButtonHint } from "../input/router";
import { versionLabel } from "../../versions";
import { glideIntoView } from "./glide";
import { CANCEL_HOLD_MS, HINT, cancellable, useTileActions, type Back } from "./tileActions";
import { downloadRows, type DownloadRow } from "./lists";
import { TV_EMPTY, TV_PROGRESS_BAR } from "./TvPrimitives";

/** "Finished this session" counts from when the launcher started. */
const SESSION_START = Date.now();

type Props = {
  onFocus: (app: TvApp | null) => void;
  onGlobal: (action: InputAction) => boolean;
  back?: Back;
  onDetails: (app: TvApp) => void;
};

function statusOf(row: Extract<DownloadRow, { kind: "app" }>) {
  const { app, status } = row;
  if (status === "active") {
    if (app.phase === "installing") return t`Installing…`;
    // Behind others while Settings' Downloads at once is reached.
    if (app.phase === "waiting") return t`Waiting its turn`;
    if (app.progress === null) return t`Downloading…`;
    const percent = Math.round(app.progress * 100);
    return t`Downloading ${percent}%`;
  }
  if (status === "queued") return t`Waiting for the download ahead`;
  if (status === "failed") return app.error ?? t({ message: "Failed", comment: "A download that didn't finish, when there's no message saying why" });
  const version = versionLabel(app.installedVersion);
  return t({ message: `Installed ${version}`, comment: "A finished download: the version now installed, as in Installed v1.2" });
}

function hintsFor(row: DownloadRow | undefined, back?: Back): ButtonHint[] {
  const hints: ButtonHint[] = [];
  if (row?.kind === "updateAll") hints.push({ action: "secondary", label: t`Update all` });
  else if (row?.status === "done") hints.push({ action: "accept", label: HINT.play() });
  else if (row?.status === "failed") {
    hints.push({ action: "accept", label: row.app.installedVersion ? HINT.play() : HINT.retry() });
    // An update that didn't install: X tries it again.
    if (row.app.state === "updateAvailable") hints.push({ action: "secondary", label: HINT.retry() });
  }
  else if (row?.kind === "app" && cancellable(row.app)) hints.push({ action: "secondary", label: HINT.cancel(), hold: true });
  if (row?.kind === "app") hints.push({ action: "details", label: HINT.details() });
  if (back) hints.push({ action: "back", label: back.label });
  return hints;
}

export function Downloads({ onFocus, onGlobal, back, onDetails }: Props) {
  const { bridge, settings } = useTv();
  const actions = useTileActions(() => {});
  const rows = useMemo(() => downloadRows(bridge.apps, SESSION_START), [bridge.apps]);
  // Focus follows the row's app, not its place: rows move as downloads finish.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const keyOf = (r: DownloadRow) => (r.kind === "updateAll" ? "updateAll" : r.app.id);
  const found = rows.findIndex((r) => keyOf(r) === focusKey);
  const index = found >= 0 ? found : 0;
  const row = rows[index];
  const app = row?.kind === "app" ? row.app : null;

  useEffect(() => onFocus(app), [app, onFocus]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) glideIntoView(list.current, list.current.querySelector(".tv-dl-row.focused"), settings.reduceMotion);
  }, [index, settings.reduceMotion]);

  const move = (to: number) => rows[to] && setFocusKey(keyOf(rows[to]));
  const act = (r: DownloadRow | undefined, action: InputAction) => {
    if (!r) return;
    if (r.kind === "updateAll") {
      if (action === "secondary" || action === "accept") actions.updateAll(r.apps);
    } else if (action === "accept" && (r.status === "done" || r.status === "failed")) actions.primary(r.app);
    else if (action === "secondary" && r.status === "failed" && r.app.state === "updateAvailable") actions.update(r.app);
    else if (action === "details") onDetails(r.app);
  };

  useInputHandler({
    onAction(action) {
      if (onGlobal(action)) return;
      if (action === "up") move(index - 1);
      else if (action === "down") move(index + 1);
      else if (action === "back") back?.go();
      else act(row, action);
    },
    holdFor: (action) => (action === "secondary" && row?.kind === "app" && cancellable(row.app) ? CANCEL_HOLD_MS : undefined),
    holdTarget: () => app?.id,
    onHold: (action) => action === "secondary" && actions.cancel(app),
    hints: () => hintsFor(row, back),
  });

  if (!rows.length) {
    return (
      <div className={TV_EMPTY}>
        <h2>
          <Trans>Nothing downloading</Trans>
        </h2>
        <p>
          <Trans>Games you get in Discover, and updates, download here.</Trans>
        </p>
      </div>
    );
  }

  const rowCls = (focused: boolean) =>
    `flex flex-none items-center gap-4 rounded-[calc(var(--u)*10)] border border-white/7 px-4 py-2.5 transition-[background-color,box-shadow] duration-140 [.tv-root.tv-pointer_&]:cursor-pointer ${
      focused ? "focused bg-white/10 shadow-[0_0_0_calc(var(--u)*2)_#fff,0_0_calc(var(--u)*22)_var(--tv-glow)]" : "bg-white/4"
    }`;

  return (
    <div className="tv-downloads flex h-full flex-col gap-2 overflow-y-auto px-[calc(var(--u)*120)] py-6 [scrollbar-width:none]" ref={list}>
      {rows.map((r, i) => {
        const focused = i === index;
        const click = () => {
          move(i);
          act(r, r.kind === "updateAll" ? "secondary" : "accept");
        };
        if (r.kind === "updateAll") {
          const count = r.apps.length;
          return (
            <div key="updateAll" className={`tv-dl-row update-all ${rowCls(focused)}`} onMouseMove={() => move(i)} onClick={click}>
              <span className="tv-dl-icon grid size-11 flex-none place-items-center text-accent [&>svg]:size-7">
                <RefreshCw aria-hidden="true" />
              </span>
              <span className="tv-dl-text flex min-w-0 flex-1 flex-col gap-[calc(var(--u)*5)] [&>strong]:truncate [&>strong]:text-base">
                <strong>
                  <Trans>Update all</Trans>
                </strong>
                <span className="text-[calc(var(--u)*13)] text-muted">{plural(count, { one: "# game has an update", other: "# games have updates" })}</span>
              </span>
            </div>
          );
        }
        const Icon = r.status === "done" ? CheckCircle2 : r.status === "failed" ? AlertTriangle : r.status === "queued" ? Clock : Download;
        return (
          <div key={r.app.id} className={`tv-dl-row ${r.status} ${rowCls(focused)}`} onMouseMove={() => move(i)} onClick={click}>
            {r.app.art.capsule ? (
              <SourcedImage key={r.app.art.capsule} className="tv-dl-art h-[calc(var(--u)*66)] w-11 flex-none rounded-[calc(var(--u)*5)] bg-[#1a2130] object-cover" sources={cardSources(r.app.art.capsule, "96px")} alt="" onFail={() => {}} />
            ) : (
              <span className="tv-dl-art h-[calc(var(--u)*66)] w-11 flex-none rounded-[calc(var(--u)*5)] bg-[#1a2130]" />
            )}
            <span className="tv-dl-text flex min-w-0 flex-1 flex-col gap-[calc(var(--u)*5)] [&>strong]:truncate [&>strong]:text-base">
              <strong>{r.app.title}</strong>
              <span
                className={`tv-dl-status inline-flex items-center gap-1.5 text-[calc(var(--u)*13)] [&>svg]:size-3.5 ${
                  r.status === "done" ? "text-green" : r.status === "failed" ? "text-red-strong" : "text-muted"
                }`}
              >
                <Icon aria-hidden="true" />
                {statusOf(r)}
              </span>
              {r.status === "active" && (
                <span className={`tv-dl-progress h-1.5 overflow-hidden rounded-full bg-white/8${r.app.progress === null ? " indeterminate" : ""}`}>
                  <i
                    className={`${TV_PROGRESS_BAR}${r.app.progress === null ? " animate-[tv-slide_1.2s_ease-in-out_infinite]" : ""}`}
                    style={{ width: `${(r.app.progress ?? 0.3) * 100}%` }}
                  />
                </span>
              )}
            </span>
            {r.app.latestVersion && <span className="tv-dl-version text-[calc(var(--u)*13)] font-semibold text-[#5c6879]">{versionLabel(r.app.latestVersion)}</span>}
          </div>
        );
      })}
    </div>
  );
}
