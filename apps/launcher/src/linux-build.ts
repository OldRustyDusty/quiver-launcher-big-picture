import type { Entry, Release } from "@quiverlauncher/api";
import { hasLinuxBuild } from "./assets";
import type { Install } from "./store";
import { bare } from "./versions";

/**
 * What an app's page says of a Linux build, for a player on Linux who installed Windows' build through Wine:
 * - `none`: nothing to tell, as when the release they installed had a Linux build too, so they chose Windows'.
 * - `ask`: the app's releases are needed to tell.
 * - `offer`: a Linux build came out after they installed Windows' build, which had none then.
 */
export type LinuxBuildOffer = { state: "none" } | { state: "ask" } | { state: "offer"; version: string };

const NONE: LinuxBuildOffer = { state: "none" };

export function linuxBuildOffer({
  entry,
  install,
  os,
  arch,
  hidden,
  releases,
}: {
  entry: Pick<Entry, "id" | "supportedOS" | "launcher" | "verified" | "lastReleaseVersion">;
  install: Install | undefined;
  os: string;
  arch: string;
  /** Apps the player said Not now to. */
  hidden: string[] | undefined;
  /** The app's approved releases, newest first, once asked for. */
  releases: Pick<Release, "version" | "releasedAt" | "prerelease" | "assets" | "installationOverride">[] | undefined;
}): LinuxBuildOffer {
  if (os !== "linux" || !install?.wine || install.local || install.installer || install.setup) return NONE;
  if (!entry.supportedOS.includes("linux") || hidden?.includes(entry.id) || install.linuxBuild) return NONE;
  if (!releases) return { state: "ask" };
  const linux = (r: (typeof releases)[number]) => hasLinuxBuild(r.assets, arch, (r.installationOverride ?? entry.launcher).releaseAssetFilter);
  const at = releases.findIndex((r) => bare(r.version) === bare(install.version));
  // Installed before Quiver kept whether there was a Linux build: its release says, when it's among these.
  if (install.linuxBuild === undefined && (at < 0 || linux(releases[at]))) return NONE;
  // The one installed counts too: an update keeps Windows' build, and what they were on before it had no Linux one.
  const since = at < 0 ? releases.filter((r) => install.releasedAt === undefined || r.releasedAt >= install.releasedAt) : releases.slice(0, at + 1);
  const newer = since.find((r) => (!r.prerelease || Boolean(entry.verified?.prerelease)) && linux(r));
  return newer ? { state: "offer", version: newer.version } : NONE;
}

/** What `Install.linuxNow` was looked up for: the app's newest release, as only a new one can bring a Linux build. */
export const linuxBuildKey = (entry: Pick<Entry, "verified" | "lastReleaseVersion">) => bare(entry.verified?.version ?? entry.lastReleaseVersion ?? "");

type Asked = Parameters<typeof linuxBuildOffer>[0];

/** Whether an install's releases are still to look up: it could be told of a Linux build, and the newest release hasn't said. */
export const linuxBuildUnknown = (asked: Omit<Asked, "releases">) =>
  linuxBuildOffer({ ...asked, releases: undefined }).state === "ask" && asked.install?.linuxNow?.of !== linuxBuildKey(asked.entry as Entry);

/**
 * What the app's releases say, to keep with the install: the Linux build to tell of, if any, and for an install from
 * before it was kept, whether its own release had one.
 */
export function linuxBuildFound(asked: Omit<Asked, "releases"> & { install: Install }, releases: NonNullable<Asked["releases"]>): Pick<Install, "linuxNow" | "linuxBuild"> {
  const { entry, install, arch } = asked;
  const offer = linuxBuildOffer({ ...asked, releases });
  const had = releases.find((r) => bare(r.version) === bare(install.version));
  const linuxBuild = install.linuxBuild ?? (had && hasLinuxBuild(had.assets, arch, (had.installationOverride ?? entry.launcher).releaseAssetFilter));
  return {
    linuxNow: { of: linuxBuildKey(entry as Entry), ...(offer.state === "offer" ? { version: offer.version } : {}) },
    ...(linuxBuild !== undefined ? { linuxBuild } : {}),
  };
}

/** The version with the Linux build to tell an install's player of, once looked up; none for one they said Not now to. */
export const linuxBuildNow = (asked: Omit<Asked, "releases">) =>
  linuxBuildOffer({ ...asked, releases: undefined }).state === "ask" ? asked.install?.linuxNow?.version : undefined;
