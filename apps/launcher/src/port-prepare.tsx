/**
 * The port's own setup step, which Play runs before the game when its setup file has one (port_prepare.rs): how far
 * it has got, with Stop; or, when it failed, why, with the last lines it printed, Copy, the full log, Try again, and
 * Play anyway, which starts the game as opening it from its folder would, so its own window can take over.
 * While it runs the player can put it aside and go on using the launcher: a strip in the corner shows how far it has
 * got and brings it back, and the game still starts once it's done.
 */
import { useState } from "react";
import { Check, Copy, FileText, Minimize2, Play, RotateCcw, Square, TriangleAlert, Wrench } from "lucide-react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { OS_NAMES } from "@quiverlauncher/ui";
import { Dialog } from "./library";
import { native } from "./native";
import { useLauncher, usePrepareProgress, type Preparing } from "./store";

export function PortPreparePrompt() {
  const { preparing } = useLauncher();
  if (!preparing) return null;
  if (preparing.failed) return <Failed preparing={preparing} />;
  return preparing.hidden ? <Aside preparing={preparing} /> : <Running preparing={preparing} />;
}

const percentOf = (fraction: number | null | undefined) => (fraction == null ? null : Math.round(fraction * 100));

function Running({ preparing }: { preparing: Preparing }) {
  const { id, name, label } = preparing;
  const progress = usePrepareProgress(id);
  const percent = percentOf(progress?.fraction);
  const title = t`Setting up ${name}`;
  return (
    // It goes on until it ends or is stopped: Escape and a click outside put it aside, still running.
    <Dialog label={title} className="port-prepare" onClose={preparing.hide}>
      <div className="detail-body port-prepare-body grid gap-3 px-6 pt-5 pb-6">
        <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-strong [&>svg]:flex-none">
          <Wrench size={18} aria-hidden="true" /> {title}
        </h2>
        <p className="muted m-0 text-[13px] text-muted">
          {label ? (
            <Trans>Its own setup step is making what it needs before it can start: {label}. It runs again after each update, and the game starts once it&apos;s done.</Trans>
          ) : (
            <Trans>Its own setup step is making what it needs before it can start. It runs again after each update, and the game starts once it&apos;s done.</Trans>
          )}
        </p>
        <div
          className={`${percent === null ? "progress waiting" : "progress"} relative h-8 overflow-hidden rounded-lg bg-field`}
          role="status"
          aria-label={t`Setting up`}
        >
          <div
            className={`bar absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--accent)_33%,transparent)] transition-[width] duration-200 ${percent === null ? "w-[30%] animate-[progress-sweep_1.4s_ease-in-out_infinite] motion-reduce:left-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" : ""}`}
            style={percent === null ? undefined : { width: `${percent}%` }}
          />
          <span className="relative block h-full w-full truncate px-2 text-center text-xs leading-8">
            {percent === null ? t`Working…` : `${percent}%`}
          </span>
        </div>
        {progress?.text && <p className="port-prepare-step m-0 text-[13px] text-muted [overflow-wrap:anywhere]">{progress.text}</p>}
        <div className="row flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="primary inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent transition-colors hover:bg-accent-hover"
            autoFocus
            onClick={preparing.hide}
          >
            <Minimize2 size={14} aria-hidden="true" /> <Trans>Keep using Quiver</Trans>
          </button>
          <button
            type="button"
            className="inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg transition-colors hover:bg-field-hover hover:text-strong"
            onClick={preparing.stop}
          >
            <Square size={14} aria-hidden="true" /> <Trans>Stop</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Put aside: how far it has got, in the corner, out of the player's way. Opens it again. */
function Aside({ preparing }: { preparing: Preparing }) {
  const { id, name } = preparing;
  const progress = usePrepareProgress(id);
  const percent = percentOf(progress?.fraction);
  return (
    <button
      type="button"
      className="port-prepare-aside fixed right-6 bottom-[calc(24px+var(--pad-hints,env(safe-area-inset-bottom,0px)))] z-[24] flex w-[min(320px,calc(100vw-48px))] items-center gap-2.5 rounded-lg border border-line-strong bg-raised px-3.5 py-2.5 text-left text-[13px] text-strong shadow-[0_10px_28px_rgb(0_0_0/0.45)] transition-colors hover:bg-button-hover [body:has(.tick-bar)_&]:bottom-[calc(92px+var(--pad-hints,env(safe-area-inset-bottom,0px)))] [&>svg]:flex-none [&>svg]:text-accent"
      onClick={preparing.show}
      title={progress?.text || undefined}
    >
      <Wrench size={15} aria-hidden="true" />
      <span className="port-prepare-aside-text grid min-w-0 flex-1 gap-1.5">
        <span className="port-prepare-aside-name truncate">
          <Trans>Setting up {name}</Trans>
        </span>
        <span
          className={`${percent === null ? "port-prepare-aside-bar waiting" : "port-prepare-aside-bar"} relative h-1 overflow-hidden rounded-[2px] bg-line`}
        >
          <span
            className={`absolute inset-y-0 left-0 bg-accent transition-[width] duration-200 ${percent === null ? "w-[30%] animate-[progress-sweep_1.4s_ease-in-out_infinite] motion-reduce:left-0 motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50" : ""}`}
            style={percent === null ? undefined : { width: `${percent}%` }}
          />
        </span>
      </span>
      <span className="port-prepare-aside-percent flex-none text-muted tabular-nums">{percent === null ? t`Working…` : `${percent}%`}</span>
    </button>
  );
}

function Failed({ preparing }: { preparing: Preparing }) {
  const { config, installs } = useLauncher();
  const [copied, setCopied] = useState(false);
  const [noLog, setNoLog] = useState(false);
  const failed = preparing.failed!;
  const { name } = preparing;
  const code = failed.code;
  const title = t`${name} couldn't be set up`;
  const why = failed.problem
    ? failed.problem
    : failed.stuck
      ? t`Its setup step printed nothing for an hour, so Quiver stopped it.`
      : code !== null
        ? t`Its setup step stopped with code ${code}.`
        : t`Its setup step stopped before it finished.`;
  const copy = () => {
    const install = installs[preparing.id];
    const os = config.steamDeck ? "Steam Deck" : ((OS_NAMES as Record<string, string>)[config.os] ?? config.os);
    const text = [`${name} ${install?.version ?? ""}`.trim(), `${os} ${config.osVersion ?? ""} (${config.arch})`.replace(/\s+/g, " "), `Quiver Launcher ${config.version}`, why, "", ...failed.lines].join("\n");
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      // The system refused: the lines are on screen to select.
      () => {},
    );
  };
  return (
    <Dialog label={title} className="port-prepare" onClose={preparing.close}>
      <div className="detail-body port-prepare-body grid gap-3 px-6 pt-5 pb-6">
        <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-strong [&>svg]:flex-none">
          <TriangleAlert size={18} aria-hidden="true" /> {title}
        </h2>
        <p className="m-0">{why}</p>
        {failed.lines.length > 0 && (
          <pre
            className="port-prepare-lines m-0 max-h-[220px] overflow-auto rounded-lg border border-line bg-field p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere] select-text"
            tabIndex={0}
          >
            {failed.lines.join("\n")}
          </pre>
        )}
        {failed.hint && <p className="m-0">{failed.hint}</p>}
        {!failed.problem && (
          <p className="muted m-0 text-[13px] text-muted">
            <Trans>The game&apos;s developer can tell what went wrong from these lines. Copy them to send with your question.</Trans>
          </p>
        )}
        <p className="muted m-0 text-[13px] text-muted">
          <Trans>Play anyway starts {name} as opening it from its folder would, so its own window can take you through setting it up.</Trans>
        </p>
        {noLog && (
          <p className="job-error m-0 text-[13px] text-danger" role="status">
            <Trans>There&apos;s no log of its setup step.</Trans>
          </p>
        )}
        <div className="row flex flex-wrap items-center gap-2">
          <button
            className="primary inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-on-accent transition-colors hover:bg-accent-hover"
            autoFocus
            onClick={preparing.playAnyway}
          >
            <Play size={15} aria-hidden="true" /> <Trans>Play anyway</Trans>
          </button>
          <button
            type="button"
            className="inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg transition-colors hover:bg-field-hover hover:text-strong"
            onClick={preparing.retry}
          >
            <RotateCcw size={15} aria-hidden="true" /> <Trans>Try again</Trans>
          </button>
          {!failed.problem && (
            <>
              <button
                type="button"
                className="inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg transition-colors hover:bg-field-hover hover:text-strong"
                onClick={copy}
              >
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
              </button>
              <button
                type="button"
                className="inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg transition-colors hover:bg-field-hover hover:text-strong"
                onClick={() => void native.openSetupLog(preparing.id).catch(() => setNoLog(true))}
              >
                <FileText size={15} aria-hidden="true" /> <Trans>Open full log</Trans>
              </button>
            </>
          )}
          <button
            type="button"
            className="inline-flex min-h-9 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold whitespace-nowrap text-fg transition-colors hover:bg-field-hover hover:text-strong"
            onClick={preparing.close}
          >
            <Trans>Close</Trans>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
