/**
 * Settings: the player's GitLab token. GitLab allows a network fewer requests
 * without one, which every app added from GitLab shares; a token raises that.
 * Saving checks the token with GitLab first: one GitLab refuses isn't saved,
 * one that couldn't be checked (offline) is.
 */
import { useEffect, useState } from "react";
import { FaGitlab } from "react-icons/fa6";
import { t } from "@lingui/core/macro";
import { SettingsHeading } from "./settings-heading";
import { Trans } from "@lingui/react/macro";
import { i18n } from "@quiverlauncher/i18n";
import { ApiError, createGitlab, type RateLimit } from "@quiverlauncher/api";
import { native } from "./native";
import { useLauncher } from "./store";

/** GitLab's page for a new token, with its name and the scope it needs filled in, on the GitLab the launcher asks. */
export function createTokenUrl(api: string) {
  let origin = "https://gitlab.com";
  try {
    origin = new URL(api).origin;
  } catch {
    // Not an address: gitlab.com's page, then.
  }
  return `${origin}/-/user_settings/personal_access_tokens?name=Quiver+Launcher&scopes=read_api`;
}

export function GitlabTokenSetting() {
  const { config, gitlabToken, saveGitlabToken, gitlab } = useLauncher();
  const saved = gitlabToken ?? "";
  const [draft, setDraft] = useState(saved);
  const [limit, setLimit] = useState<RateLimit | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [guide, setGuide] = useState(false);
  // Asking GitLab how many requests are left uses one up, so only when this shows or the token changes.
  useEffect(() => {
    let live = true;
    gitlab.rateLimit().then(
      (l) => live && setLimit(l),
      () => live && setLimit(null),
    );
    return () => void (live = false);
  }, [gitlab]);
  async function save(token: string) {
    setMessage(null);
    if (token) {
      setChecking(true);
      const refused = await createGitlab(config.gitlabApi, token, native.gitlabLimit)
        .rateLimit()
        .then(
          () => false,
          (e: unknown) => e instanceof ApiError && e.status === 401,
        );
      setChecking(false);
      if (refused) return setMessage({ text: t`GitLab didn't accept that token, so it wasn't saved. Check that you copied all of it.`, error: true });
    }
    try {
      await saveGitlabToken(token || undefined);
    } catch {
      return setMessage({ text: t`Couldn't save the token. Try again.`, error: true });
    }
    setDraft(token);
    setMessage({ text: token ? t`Saved. Requests to GitLab use your token now.` : t({ message: "Removed.", comment: "The GitLab token was removed" }) });
  }
  const left = limit?.remaining.toLocaleString(i18n.locale);
  const most = limit?.limit.toLocaleString(i18n.locale);
  return (
    <section
      className="settings-section gitlab-token grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-strong/[0.046] p-[18px] transition-[background-color] duration-180 in-[.settings-results]:rounded-none in-[.settings-results]:bg-transparent in-[.settings-results]:p-0 data-[folded=true]:bg-transparent data-[side-open]:bg-strong/[0.092] [&[data-folded='true']:not([data-side-open])>*:not(h3)]:hidden"
      aria-label={t`GitLab token`}
    >
      <SettingsHeading
        icon={<FaGitlab size={17} aria-hidden="true" />}
        title={<Trans>GitLab token</Trans>}
        summary={t({ message: "Add a GitLab token", comment: "Settings: short description under the GitLab token heading" })}
        details={t({ message: "Apps you add from GitLab get their releases from GitLab itself, which allows fewer requests from this network without a token. Apps from the catalog don't need one.", comment: "Settings: description under the GitLab token heading, while it's open" })}
      />
      {limit && (
        <p className="muted m-0 text-[13px] text-muted" role="status">
          <Trans>
            {left} of {most} requests left this minute.
          </Trans>
        </p>
      )}
      <input
        className="min-h-[38px] w-full max-w-[380px] min-w-0 rounded-lg border border-line-strong bg-[var(--input-bg)] px-[11px] py-[7px] text-sm text-fg outline-none placeholder:text-muted focus:border-accent"
        type="password"
        aria-label={t`GitLab token`}
        placeholder="glpat-…"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="row flex flex-wrap items-center gap-2">
        <button
          className="primary inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-[7px] text-[13px] font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover"
          disabled={checking || !draft.trim() || draft.trim() === saved}
          onClick={() => void save(draft.trim())}
        >
          {checking ? t`Checking…` : t`Save token`}
        </button>
        {saved && (
          <button
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:enabled:bg-field-hover hover:enabled:text-strong"
            disabled={checking}
            onClick={() => void save("")}
          >
            <Trans>Remove token</Trans>
          </button>
        )}
      </div>
      <div className="row flex flex-wrap items-center gap-2">
        <button
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
          onClick={() => void native.openUrl(createTokenUrl(config.gitlabApi))}
        >
          <Trans>Create a token on GitLab</Trans>
        </button>
        <button
          className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-field px-4 py-[7px] text-[13px] font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
          aria-expanded={guide}
          onClick={() => setGuide(!guide)}
        >
          {guide ? t`Hide the steps` : t`How to make one`}
        </button>
      </div>
      {guide && (
        <ol className="muted m-0 grid list-decimal gap-1 pl-5 text-[13px] text-muted">
          <li>
            <Trans>Choose Create a token on GitLab, and sign in to GitLab.</Trans>
          </li>
          <li>
            <Trans>Choose when it expires.</Trans>
          </li>
          <li>
            <Trans>Leave the read_api scope ticked: public releases need nothing more.</Trans>
          </li>
          <li>
            <Trans comment="Generate token is the name of GitLab's button, as GitLab shows it in English">
              Choose Generate token, copy it, paste it above and choose Save token.
            </Trans>
          </li>
        </ol>
      )}
      {guide && (
        <p className="muted m-0 text-[13px] text-muted">
          <Trans>Keep the token private. When it expires, make a new one and save it here.</Trans>
        </p>
      )}
      {message && (
        <p className={message.error ? "job-error m-0 text-[13px] text-danger" : "muted m-0 text-[13px] text-muted"} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
