/**
 * Controller-first Mods overlay for TV mode, backed by Thunderstore and
 * GameBanana via `native.modPackages`, `native.installedMods`, `native.modFiles`,
 * `native.installMod`, and `native.uninstallMod`.
 * - LB / RB switch between Browse and Installed tabs
 * - Select (/) opens the on-screen keyboard to search mods
 * - X cycles sort order (or hold X to uninstall an installed mod)
 * - A installs or updates the focused mod (prompting for dependencies or file choice)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpCircle, CheckCircle2, Download, Loader2, Puzzle, RefreshCw, Search } from "lucide-react";
import { i18n } from "@quiverlauncher/i18n";
import { msg, plural, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { ModSettings } from "@quiverlauncher/api";
import { native, type InstalledMod, type ModFile, type ModPackage } from "../../native";
import { failureKind, reasonOf, track, trackScreen } from "../../telemetry";
import { useInputHandler, useTv } from "../context";
import { LAYER, type ButtonHint } from "../input/router";
import type { TvApp } from "../bridge";
import { Osk } from "./Osk";
import {
  TV_ASSET_LIST,
  TV_DIALOG,
  TV_DIALOG_BACKDROP,
  TV_DIALOG_BODY,
  TV_DIALOG_BUTTON,
  TV_DIALOG_BUTTONS,
  TV_DIALOG_BUTTON_PRIMARY,
  TV_DIALOG_LEAD,
  TV_DIALOG_TITLE,
  TV_ERROR,
  tvAssetItemClass,
} from "./TvPrimitives";
import { Glyph } from "./Glyph";
import { HOLD_MS } from "./TvDrawer";

const SORTS = [
  { id: "installed", label: msg({ message: "Installed first", comment: "Sort order for mods" }) },
  { id: "updates", label: msg({ message: "Updates first", comment: "Sort order for mods" }) },
  { id: "downloads", label: msg({ message: "Most downloaded", comment: "Sort order for mods" }) },
  { id: "rating", label: msg({ message: "Top rated", comment: "Sort order for mods" }) },
  { id: "updated", label: msg({ message: "Last updated", comment: "Sort order for mods" }) },
  { id: "name", label: msg({ message: "Name", comment: "Sort order for mods" }) },
] as const;
type Sort = (typeof SORTS)[number]["id"];
const PROVIDERS: Record<string, string> = { thunderstore: "Thunderstore", gamebanana: "GameBanana" };

const compactCount = (n: number) => new Intl.NumberFormat(i18n.locale, { notation: "compact" }).format(n);
const sizeText = (bytes: number) => {
  if (bytes < 1_048_576) return t`${Math.max(1, Math.round(bytes / 1024)).toLocaleString(i18n.locale)} KB`;
  return t`${(bytes / 1_048_576).toLocaleString(i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
};
const versionText = (p: { version: string; updated?: number }) => {
  if (!/^\d{10,}$/.test(p.version)) return `v${p.version.replace(/^v/i, "")}`;
  return new Date(Number(p.version)).toLocaleDateString(i18n.locale, { dateStyle: "medium" });
};

type ListItem =
  | { kind: "updateAll"; count: number }
  | { kind: "mod"; key: string; pkg?: ModPackage; record?: InstalledMod };

/** Dialog asking to install missing dependency mods alongside the chosen mod. */
function DepsConfirmDialog({
  pkg,
  missing,
  onConfirm,
  onCancel,
}: {
  pkg: ModPackage;
  missing: ModPackage[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const hints: ButtonHint[] = [
    { action: "accept", label: t`Install all` },
    { action: "back", label: t`Cancel` },
  ];
  useInputHandler(
    {
      onAction(action) {
        if (action === "accept") onConfirm();
        else if (action === "back") onCancel();
      },
      hints: () => hints,
    },
    LAYER.dialog,
  );
  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-modal="true" aria-label={t`Required mods`}>
      <section className={TV_DIALOG}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>
            <Puzzle aria-hidden="true" /> <Trans>Install required mods too?</Trans>
          </h2>
          <p className={TV_DIALOG_LEAD}>
            <Trans>{pkg.name} also needs these mods to run:</Trans>
          </p>
          <ul className={TV_ASSET_LIST}>
            {missing.map((d) => (
              <li key={d.key} className={tvAssetItemClass(false)}>
                <span>{d.name}</span>
                <small className="text-muted">{versionText(d)}</small>
              </li>
            ))}
          </ul>
          <div className={TV_DIALOG_BUTTONS}>
            <button type="button" className={TV_DIALOG_BUTTON_PRIMARY} onClick={onConfirm}>
              <Glyph action="accept" size={22} /> {t`Install all`}
            </button>
            <button type="button" className={TV_DIALOG_BUTTON} onClick={onCancel}>
              <Glyph action="back" size={22} /> {t`Cancel`}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Dialog picking which file of a multi-file mod to install. */
function ModFilePickerDialog({
  pkg,
  files,
  onPick,
  onCancel,
}: {
  pkg: ModPackage;
  files: ModFile[];
  onPick: (file: ModFile) => void;
  onCancel: () => void;
}) {
  const [index, setIndex] = useState(0);
  useInputHandler(
    {
      onAction(action) {
        if (action === "up") setIndex((i) => Math.max(0, i - 1));
        else if (action === "down") setIndex((i) => Math.min(files.length - 1, i + 1));
        else if (action === "accept" && files[index]) onPick(files[index]);
        else if (action === "back") onCancel();
      },
      hints: () => [
        { action: "accept", label: t`Install this file` },
        { action: "back", label: t`Cancel` },
      ],
    },
    LAYER.dialog,
  );
  return (
    <div className={TV_DIALOG_BACKDROP} role="dialog" aria-modal="true" aria-label={t`Choose a mod file`}>
      <section className={TV_DIALOG}>
        <div className={TV_DIALOG_BODY}>
          <h2 className={TV_DIALOG_TITLE}>
            <Download aria-hidden="true" /> {t`Which file of ${pkg.name}?`}
          </h2>
          <ul className={TV_ASSET_LIST}>
            {files.map((f, i) => (
              <li
                key={f.name}
                className={`${tvAssetItemClass(i === index)} [&>span]:flex-1 [&>span]:truncate`}
                onMouseMove={() => setIndex(i)}
                onClick={() => onPick(f)}
              >
                <span>{f.name}</span>
                {f.size ? <small className="text-muted">{sizeText(f.size)}</small> : null}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

export function TvMods({
  app,
  folder,
  dir,
  mods,
  onClose,
}: {
  app: TvApp;
  folder: string;
  dir?: string;
  mods: ModSettings;
  onClose: () => void;
}) {
  const { pointer } = useTv();
  useEffect(() => trackScreen({ screen: "mods", slug: app.slug }), [app.slug]);

  const [packages, setPackages] = useState<ModPackage[] | null>(null);
  const [installed, setInstalled] = useState<InstalledMod[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [tab, setTab] = useState<"browse" | "installed">("browse");
  const [sort, setSort] = useState<Sort>("installed");
  const [search, setSearch] = useState("");
  const [typing, setTyping] = useState(false);
  const [searchBefore, setSearchBefore] = useState("");
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [askingDeps, setAskingDeps] = useState<{ pkg: ModPackage; missing: ModPackage[] } | null>(null);
  const [pickingFile, setPickingFile] = useState<{ pkg: ModPackage; files: ModFile[] } | null>(null);
  const [index, setIndex] = useState(0);
  const atRef = useRef(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let live = true;
    setPackages(null);
    void Promise.allSettled(mods.sources.map((s) => native.modPackages(s))).then((results) => {
      if (!live) return;
      setPackages(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
      setFailed(
        results.flatMap((r, i) =>
          r.status === "rejected"
            ? [`${PROVIDERS[mods.sources[i].provider] ?? mods.sources[i].provider}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`]
            : [],
        ),
      );
    });
    void native.installedMods(folder, dir).then((list) => live && setInstalled(list), () => live && setInstalled([]));
    return () => void (live = false);
  }, [folder, dir, mods.sources]);

  const byKey = useMemo(() => new Map((packages ?? []).map((p) => [p.key, p])), [packages]);
  const mine = useMemo(() => new Map(installed.map((m) => [m.key, m])), [installed]);
  const outdated = (p: ModPackage) => {
    const m = mine.get(p.key);
    return Boolean(m && m.version !== p.version);
  };
  const updates = useMemo(() => (packages ?? []).filter((p) => mine.has(p.key) && mine.get(p.key)!.version !== p.version), [packages, mine]);

  const missingFor = (pkg: ModPackage) => {
    const out: ModPackage[] = [];
    const seen = new Set([pkg.key]);
    const visit = (p: ModPackage) => {
      for (const key of p.dependencies) {
        if (seen.has(key)) continue;
        seen.add(key);
        const needed = byKey.get(key);
        if (!needed) continue;
        visit(needed);
        if (!mine.has(key)) out.push(needed);
      }
    };
    visit(pkg);
    return out;
  };

  const act = async (key: string, label: string, work: () => Promise<unknown>) => {
    setBusy((b) => ({ ...b, [key]: label }));
    setErrors(({ [key]: _, ...rest }) => rest);
    try {
      await work();
    } catch (e) {
      setErrors((es) => ({ ...es, [key]: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(({ [key]: _, ...rest }) => rest);
    }
  };

  const put = async (pkg: ModPackage, file?: ModFile) => {
    const before = mine.get(pkg.key);
    const named = { slug: app.slug, mod: pkg.key, provider: pkg.provider };
    try {
      const files = file ? [file] : await native.modFiles(pkg);
      const chosen = file ?? (files.length === 1 ? files[0] : files.find((f) => f.name === before?.file));
      if (!chosen) {
        if (!files.length) throw new Error(t`This mod has no files to download.`);
        setPickingFile({ pkg, files });
        return;
      }
      const done = await native.installMod(folder, dir, mods, pkg, chosen);
      setInstalled((list) => [...list.filter((m) => m.key !== done.key), done]);
      track(before ? "mod_updated" : "mod_installed", named);
    } catch (e) {
      track("mod_install_failed", { ...named, update: Boolean(before), reason: reasonOf(e), error: failureKind(e) });
      throw e;
    }
  };

  const installPkg = (pkg: ModPackage, needed: ModPackage[] = []) =>
    act(pkg.key, t`Installing…`, async () => {
      for (const d of needed) await put(d);
      await put(pkg);
    });

  const askOrInstall = (pkg: ModPackage) => {
    const missing = missingFor(pkg);
    if (missing.length) setAskingDeps({ pkg, missing });
    else void installPkg(pkg);
  };

  const updatePkg = (pkg: ModPackage) => act(pkg.key, t`Updating…`, () => put(pkg));
  const updateAllMods = async () => {
    for (const pkg of updates) await updatePkg(pkg);
  };
  const removeMod = (key: string) =>
    act(key, t`Removing…`, async () => {
      await native.uninstallMod(folder, dir, mods, key);
      setInstalled((list) => list.filter((m) => m.key !== key));
      track("mod_uninstalled", { slug: app.slug, mod: key });
    });

  const items: ListItem[] = useMemo(() => {
    const out: ListItem[] = [];
    if (updates.length > 0) out.push({ kind: "updateAll", count: updates.length });
    const q = search.trim().toLowerCase();
    if (tab === "installed") {
      const rows = installed
        .filter((m) => {
          const pkg = byKey.get(m.key);
          return !q || [m.name, pkg?.author ?? "", pkg?.description ?? ""].some((s) => s.toLowerCase().includes(q));
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const record of rows) out.push({ kind: "mod", key: record.key, pkg: byKey.get(record.key), record });
      return out;
    }
    const filtered = (packages ?? [])
      .filter((p) => !p.nsfw)
      .filter((p) => !q || [p.name, p.author, p.description].some((s) => s.toLowerCase().includes(q)));
    const rank = (p: ModPackage) =>
      sort === "updates" ? (outdated(p) ? 2 : mine.has(p.key) ? 1 : 0) : sort === "installed" ? (mine.has(p.key) ? 1 : 0) : 0;
    const sorted = [...filtered].sort(
      (a, b) =>
        rank(b) - rank(a) ||
        (sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "rating"
            ? b.rating - a.rating
            : sort === "updated"
              ? b.updated - a.updated
              : b.downloads - a.downloads),
    );
    for (const pkg of sorted.slice(0, 80)) out.push({ kind: "mod", key: pkg.key, pkg, record: mine.get(pkg.key) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, packages, installed, updates.length, search, sort, byKey, mine]);

  const at = items.length ? Math.min(index, items.length - 1) : -1;
  atRef.current = at;
  const focused = at >= 0 ? items[at] : undefined;

  useEffect(() => {
    listRef.current?.querySelector(".focused")?.scrollIntoView({ block: "nearest" });
  }, [at, tab, items.length]);

  const cycleSort = () => {
    const idx = SORTS.findIndex((s) => s.id === sort);
    setSort(SORTS[(idx + 1) % SORTS.length].id);
  };

  const runPrimary = (item: ListItem | undefined) => {
    if (!item) return;
    if (item.kind === "updateAll") return void updateAllMods();
    if (busy[item.key]) return;
    if (item.record && item.pkg && outdated(item.pkg)) void updatePkg(item.pkg);
    else if (!item.record && item.pkg) askOrInstall(item.pkg);
  };

  const subOpen = Boolean(typing || askingDeps || pickingFile);
  const currentItem = () => (items.length ? items[Math.min(Math.max(0, atRef.current), items.length - 1)] : undefined);

  useInputHandler(
    {
      onAction(action) {
        if (action === "back") {
          if (search) return setSearch("");
          return onClose();
        }
        if (action === "tabPrev" || action === "tabNext") {
          setTab((cur) => (cur === "browse" ? "installed" : "browse"));
          setIndex(0);
          return;
        }
        if (action === "search") {
          setSearchBefore(search);
          setTyping(true);
          return;
        }
        if (action === "up" && items.length) setIndex((i) => Math.max(0, i - 1));
        else if (action === "down" && items.length) setIndex((i) => Math.min(items.length - 1, i + 1));
        else if (action === "accept") runPrimary(currentItem());
        else if (action === "secondary") {
          const item = currentItem();
          // On an installed mod, X is hold-to-remove; otherwise X cycles sort in Browse.
          if (!(item?.kind === "mod" && item.record) && tab === "browse") cycleSort();
        }
      },
      holdFor: (action) => {
        const item = currentItem();
        return action === "secondary" && item?.kind === "mod" && item.record && !busy[item.key] ? HOLD_MS : undefined;
      },
      holdTarget: () => {
        const item = currentItem();
        return item?.kind === "mod" ? item.key : undefined;
      },
      onHold: (action) => {
        const item = currentItem();
        if (action === "secondary" && item?.kind === "mod" && item.record && !busy[item.key]) void removeMod(item.key);
      },
      hints: (): ButtonHint[] => {
        const out: ButtonHint[] = [];
        if (focused?.kind === "updateAll") {
          out.push({ action: "accept", label: t`Update all` });
        } else if (focused?.kind === "mod" && !busy[focused.key]) {
          if (focused.record && focused.pkg && outdated(focused.pkg)) out.push({ action: "accept", label: t`Update` });
          else if (!focused.record && focused.pkg) out.push({ action: "accept", label: t`Install` });
          if (focused.record) out.push({ action: "secondary", label: t`Remove`, hold: true });
          else if (tab === "browse") out.push({ action: "secondary", label: t`Sort` });
        } else if (tab === "browse") {
          out.push({ action: "secondary", label: t`Sort` });
        }
        out.push({ action: "search", label: t`Search` });
        out.push({ action: "back", label: search ? t`Clear search` : t`Back` });
        return out;
      },
    },
    LAYER.dialog,
    !subOpen,
  );

  const sortLabel = i18n._(SORTS.find((s) => s.id === sort)!.label);

  return (
    <>
      <section
        className="tv-overlay tv-mods fixed inset-0 z-12 flex flex-col bg-[linear-gradient(90deg,#070a10f8_0%,#070a10ee_60%,#070a10d9_100%)] px-[calc(var(--u)*88)] pt-8 pb-[calc(var(--u)*72)] backdrop-blur-[min(calc(var(--u)*10),20px)] animate-[tv-fade_180ms_ease]"
        role="dialog"
        aria-modal="true"
        aria-label={t`Mods`}
      >
        <header className="mb-4 flex flex-none flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 flex items-center gap-2.5 text-[calc(var(--u)*26)] font-extrabold text-strong">
              <Puzzle className="size-7 text-accent" aria-hidden="true" /> {t`Mods for ${app.title}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Glyph action="tabPrev" size={20} />
            <button
              type="button"
              role="tab"
              aria-selected={tab === "browse"}
              className={`rounded-full border px-3.5 py-1.5 font-[inherit] text-sm font-bold ${
                tab === "browse" ? "border-transparent bg-white text-[#0b1018]" : "border-white/12 bg-white/6 text-text-2"
              } [.tv-root.tv-pointer_&]:cursor-pointer`}
              onClick={() => (setTab("browse"), setIndex(0))}
            >
              <Trans>Browse</Trans>
              {packages ? ` (${packages.length})` : ""}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "installed"}
              className={`rounded-full border px-3.5 py-1.5 font-[inherit] text-sm font-bold ${
                tab === "installed" ? "border-transparent bg-white text-[#0b1018]" : "border-white/12 bg-white/6 text-text-2"
              } [.tv-root.tv-pointer_&]:cursor-pointer`}
              onClick={() => (setTab("installed"), setIndex(0))}
            >
              <Trans comment="A mod that's installed">Installed</Trans> ({installed.length})
            </button>
            <Glyph action="tabNext" size={20} />
          </div>
          {tab === "browse" && (
            <span className="rounded-full border border-[#38bdf84d] bg-[#38bdf81a] px-3 py-1 text-[calc(var(--u)*12.5)] font-semibold text-[#bae6fd]">
              {sortLabel}
            </span>
          )}
          {search && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38bdf866] bg-[#0b1018cc] px-3 py-1 text-[calc(var(--u)*12.5)] font-semibold text-[#e0f2fe]">
              <Search className="size-3.5 text-accent" aria-hidden="true" /> “{search}”
            </span>
          )}
        </header>

        {failed.length > 0 && (
          <p className={`${TV_ERROR} mb-3 flex-none`}>{failed.join(" · ")}</p>
        )}

        {packages === null && tab === "browse" ? (
          <div className="flex flex-1 items-center justify-center gap-2.5 text-base text-muted">
            <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" /> <Trans>Loading mods…</Trans>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-base text-muted">
            {search
              ? t`No mods match “${search}”.`
              : tab === "installed"
                ? t`No mods installed yet. Switch to Browse to find some.`
                : t`No mods found for this game yet.`}
          </div>
        ) : (
          <ul ref={listRef} className="m-0 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-0 [scrollbar-width:none]">
            {items.map((item, i) => {
              const isFocused = i === at;
              if (item.kind === "updateAll") {
                return (
                  <li
                    key="update-all"
                    className={`flex flex-none items-center gap-3.5 rounded-xl border px-4 py-3 transition-colors ${
                      isFocused ? "focused border-white/80 bg-accent-soft text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)]" : "border-[#38bdf844] bg-[#38bdf814] text-fg"
                    } [.tv-root.tv-pointer_&]:cursor-pointer`}
                    onMouseMove={() => pointer && setIndex(i)}
                    onClick={() => (setIndex(i), void updateAllMods())}
                  >
                    <RefreshCw className="size-6 flex-none text-accent" aria-hidden="true" />
                    <span className="flex-1 text-base font-bold">
                      <Trans>Update all mods</Trans>
                    </span>
                    <span className="text-sm text-[#bae6fd]">{plural(item.count, { one: "# update", other: "# updates" })}</span>
                  </li>
                );
              }
              const { key, pkg, record } = item;
              const doing = busy[key];
              const err = errors[key];
              const hasUpdate = Boolean(record && pkg && outdated(pkg));
              const title = pkg?.name ?? record?.name ?? key;
              const meta = [
                pkg?.author ? t`by ${pkg.author}` : null,
                record ? versionText(record) : pkg ? versionText(pkg) : null,
                hasUpdate && pkg ? `→ ${versionText(pkg)}` : null,
                pkg?.downloads ? compactCount(pkg.downloads) : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={key}
                  className={`flex flex-none items-start gap-3.5 rounded-xl border px-4 py-3 transition-colors ${
                    isFocused ? "focused border-white/80 bg-white/12 text-white shadow-[inset_calc(var(--u)*3)_0_0_var(--accent)]" : "border-white/8 bg-white/4 text-fg"
                  } [.tv-root.tv-pointer_&]:cursor-pointer`}
                  onMouseMove={() => pointer && setIndex(i)}
                  onClick={() => (setIndex(i), runPrimary(item))}
                >
                  {pkg?.icon ? (
                    <img className="size-12 flex-none rounded-lg bg-[#1a2130] object-cover" src={pkg.icon} alt="" loading="lazy" />
                  ) : (
                    <span className="grid size-12 flex-none place-items-center rounded-lg bg-[#1a2130] text-muted">
                      <Puzzle className="size-5" aria-hidden="true" />
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <strong className="truncate text-[calc(var(--u)*15.5)] font-bold">{title}</strong>
                      {hasUpdate ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[calc(var(--u)*11)] font-extrabold text-on-accent">
                          <ArrowUpCircle className="size-3" aria-hidden="true" /> <Trans>Update</Trans>
                        </span>
                      ) : record ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#8ac3a226] px-2 py-0.5 text-[calc(var(--u)*11)] font-bold text-green">
                          <CheckCircle2 className="size-3" aria-hidden="true" /> <Trans comment="A mod that's installed">Installed</Trans>
                        </span>
                      ) : null}
                    </div>
                    {meta && <span className="text-[calc(var(--u)*12.5)] text-muted">{meta}</span>}
                    {isFocused && pkg?.description && (
                      <p className="m-0 mt-1 line-clamp-2 text-[calc(var(--u)*13)] leading-snug text-text-2">{pkg.description}</p>
                    )}
                    {err && <p className={`${TV_ERROR} mt-1`}>{err}</p>}
                  </div>
                  {doing && (
                    <span className="inline-flex flex-none items-center gap-1.5 text-sm font-bold text-accent">
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {doing}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {typing && (
        <Osk
          title={t`Search mods`}
          value={search}
          onChange={setSearch}
          onDone={(v) => {
            setSearch(v.trim());
            setTyping(false);
            setIndex(0);
          }}
          onCancel={() => {
            setSearch(searchBefore);
            setTyping(false);
          }}
        />
      )}
      {askingDeps && (
        <DepsConfirmDialog
          pkg={askingDeps.pkg}
          missing={askingDeps.missing}
          onConfirm={() => {
            const { pkg, missing } = askingDeps;
            setAskingDeps(null);
            void installPkg(pkg, missing);
          }}
          onCancel={() => setAskingDeps(null)}
        />
      )}
      {pickingFile && (
        <ModFilePickerDialog
          pkg={pickingFile.pkg}
          files={pickingFile.files}
          onPick={(file) => {
            const { pkg } = pickingFile;
            setPickingFile(null);
            void act(pkg.key, t`Installing…`, () => put(pkg, file));
          }}
          onCancel={() => setPickingFile(null)}
        />
      )}
    </>
  );
}
