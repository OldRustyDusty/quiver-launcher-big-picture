/**
 * Settings: tokens for the repository hosts other than github.com and
 * gitlab.com, which have their own sections. A token is kept in the
 * keychain and sent only to the host it belongs to.
 */
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { t } from "@lingui/core/macro";
import { SettingsHeading } from "./settings-heading";
import { Trans } from "@lingui/react/macro";
import { defaultHost, providerById, providerForHost } from "@quiverlauncher/api";
import { native } from "./native";
import { useLauncher } from "./store";

export function RepositoryTokens() {
  const { tokens, saveToken } = useLauncher();
  const hosts = Object.keys(tokens)
    .filter((host) => host !== "github.com" && host !== "gitlab.com")
    .sort();
  const [host, setHost] = useState("");
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function add() {
    const clean = host
      .trim()
      .toLowerCase()
      .replace(/^(?:https?:\/\/)?(?:www\.)?/i, "")
      .split("/")[0];
    if (!clean || !draft.trim()) return;
    setSaving(true);
    setMessage(null);
    try {
      await saveToken(clean, draft.trim());
      setHost("");
      setDraft("");
      setMessage(t`Saved. Requests to ${clean} use your token now.`);
    } catch {
      setMessage(t`Couldn't save the token. Try again.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="settings-section grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-strong/[0.046] p-[18px] transition-[background-color] duration-180 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 data-[folded=true]:bg-transparent data-[side-open]:bg-strong/[0.092] [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden"
      aria-label={t`Other repository tokens`}
    >
      <SettingsHeading
        icon={<KeyRound size={17} aria-hidden="true" />}
        title={<Trans>Other repository tokens</Trans>}
        summary={t({ message: "Add tokens for other hosts", comment: "Settings: short description under the Other repository tokens heading" })}
        details={t({ message: "Apps you add from a self-hosted forge, Codeberg, Bitbucket or a release feed use the token you save for that host. A token is kept in this computer's keychain and sent only to the host it belongs to.", comment: "Settings: description under the Other repository tokens heading, while it's open" })}
      />
      {hosts.map((h) => (
        <HostToken key={h} host={h} />
      ))}
      <div className="row flex flex-wrap items-center gap-2">
        <input
          className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-fg outline-none placeholder:text-muted focus:border-accent"
          aria-label={t`Host`}
          placeholder={t`git.example.com`}
          value={host}
          onChange={(e) => setHost(e.target.value)}
          spellCheck={false}
        />
        <input
          className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-fg outline-none placeholder:text-muted focus:border-accent"
          type="password"
          aria-label={t`Token`}
          placeholder={t`Token`}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          className="primary inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover"
          disabled={saving || !host.trim() || !draft.trim()}
          onClick={() => void add()}
        >
          {saving ? t`Saving…` : t`Save token`}
        </button>
      </div>
      {message && (
        <p className="muted m-0 text-[13px] text-muted" role="status">
          {message}
        </p>
      )}
    </section>
  );
}

function HostToken({ host }: { host: string }) {
  const { tokens, saveToken, library } = useLauncher();
  const saved = tokens[host] ?? "";
  const [draft, setDraft] = useState(saved);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A host the player already added an app from knows its provider; otherwise, a known host does.
  const added = library.find((i) => i.custom && (i.custom.host ?? defaultHost(i.custom.provider)) === host)?.custom?.provider;
  const provider = providerForHost(host) ?? (added ? providerById(added) : undefined);
  const help = provider?.token;

  async function save(token: string) {
    setSaving(true);
    setMessage(null);
    try {
      await saveToken(host, token || undefined);
      setDraft(token);
      setMessage(token ? t`Saved.` : t`Removed.`);
    } catch {
      setMessage(t`Couldn't save the token. Try again.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="row flex flex-wrap items-center gap-2">
      <strong className="text-[14px] font-semibold text-strong">{host}</strong>
      {provider && <span className="muted text-[13px] text-muted">{provider.name}</span>}
      <input
        className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-fg outline-none placeholder:text-muted focus:border-accent"
        type="password"
        aria-label={t`Token for ${host}`}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button
        className="primary inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover"
        disabled={saving || draft.trim() === saved}
        onClick={() => void save(draft.trim())}
      >
        {saving ? t`Checking…` : t`Save token`}
      </button>
      {saved && (
        <button
          className="inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-semibold text-fg transition-colors hover:enabled:bg-field-hover hover:enabled:text-strong"
          disabled={saving}
          onClick={() => void save("")}
        >
          <Trans>Remove token</Trans>
        </button>
      )}
      {help && provider && (
        <button
          className="inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-lg bg-field px-3.5 py-2 text-[13px] font-semibold text-fg transition-colors hover:enabled:bg-field-hover hover:enabled:text-strong"
          onClick={() => void native.openUrl(help.createUrl({ provider: provider.id, host, repository: "" }))}
        >
          <Trans>Create a token</Trans>
        </button>
      )}
      {message && (
        <span className="muted text-[13px] text-muted" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
