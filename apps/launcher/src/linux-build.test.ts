import { describe, expect, test } from "vitest";
import type { Asset } from "@quiverlauncher/api";
import { linuxBuildFound, linuxBuildNow, linuxBuildOffer, linuxBuildUnknown } from "./linux-build";
import type { Install } from "./store";

const asset = (filename: string, os: Asset["os"]): Asset => ({ id: filename, url: `https://example.com/${filename}`, filename, os, architecture: "x64", format: "" });
const win = asset("Game-win64.zip", "windows");
const linux = asset("Game-linux.tar.gz", "linux");
const release = (version: string, releasedAt: number, assets: Asset[], prerelease = false) => ({ version, releasedAt, prerelease, assets });
const entry = { id: "game", supportedOS: ["windows", "linux"] as Asset["os"][], launcher: {} as never, verified: undefined, lastReleaseVersion: "v2.0" };
const install = (more: Partial<Install> = {}): Install => ({ version: "1.0", releasedAt: 10, folder: "Game", executables: [], wine: true, ...more });
const offer = (i: Install | undefined, releases: ReturnType<typeof release>[] | undefined, more: { os?: string; hidden?: string[] } = {}) =>
  linuxBuildOffer({ entry, install: i, os: more.os ?? "linux", arch: "x64", hidden: more.hidden, releases });

describe("linuxBuildOffer", () => {
  const came = [release("2.0", 20, [win, linux]), release("1.0", 10, [win])];

  test("tells of a Linux build that came out after the Windows one they installed", () => {
    expect(offer(install({ linuxBuild: false }), came)).toEqual({ state: "offer", version: "2.0" });
    // From before Quiver kept it: the installed release says.
    expect(offer(install(), came)).toEqual({ state: "offer", version: "2.0" });
  });

  test("still tells of it once an update has taken Windows' build of that release", () => {
    expect(offer(install({ version: "2.0", releasedAt: 20, linuxBuild: false }), came)).toEqual({ state: "offer", version: "2.0" });
  });

  test("says nothing to a player who chose Windows' build over a Linux one", () => {
    const both = [release("2.0", 20, [win, linux]), release("1.0", 10, [win, linux])];
    expect(offer(install({ linuxBuild: true }), undefined)).toEqual({ state: "none" });
    expect(offer(install(), both)).toEqual({ state: "none" });
  });

  test("asks for the releases only when they'd tell", () => {
    expect(offer(install({ linuxBuild: false }), undefined)).toEqual({ state: "ask" });
    expect(offer(install({ wine: undefined }), undefined)).toEqual({ state: "none" });
    expect(offer(install(), undefined, { os: "windows" })).toEqual({ state: "none" });
    expect(offer(install(), undefined, { hidden: ["game"] })).toEqual({ state: "none" });
    expect(offer(undefined, undefined)).toEqual({ state: "none" });
  });

  test("needs a newer, main release with a file marked for Linux", () => {
    expect(offer(install({ linuxBuild: false }), [release("2.0", 20, [win, linux], true), release("1.0", 10, [win])])).toEqual({ state: "none" });
    expect(offer(install({ linuxBuild: false }), [release("2.0", 20, [win, asset("Game.zip", "unknown")]), release("1.0", 10, [win])])).toEqual({ state: "none" });
    expect(offer(install({ linuxBuild: false }), [release("1.0", 10, [win])])).toEqual({ state: "none" });
    // An old install whose release isn't among these: nothing, as it can't say.
    expect(offer(install({ version: "0.5", releasedAt: 5 }), came)).toEqual({ state: "none" });
  });
});

describe("what's kept with the install", () => {
  const came = [release("2.0", 20, [win, linux]), release("1.0", 10, [win])];
  const asked = (i: Install, hidden?: string[]) => ({ entry, install: i, os: "linux", arch: "x64", hidden });

  test("is looked up once for each newest release, and tells until Not now", () => {
    const old = install();
    expect(linuxBuildUnknown(asked(old))).toBe(true);
    const found = { ...old, ...linuxBuildFound(asked(old), came) };
    expect(found).toMatchObject({ linuxBuild: false, linuxNow: { of: "2.0", version: "2.0" } });
    expect(linuxBuildUnknown(asked(found))).toBe(false);
    expect(linuxBuildNow(asked(found))).toBe("2.0");
    expect(linuxBuildNow(asked(found, ["game"]))).toBeUndefined();
  });

  test("an install from before it was kept that chose Windows' build is never asked again", () => {
    const old = install();
    const found = { ...old, ...linuxBuildFound(asked(old), [release("2.0", 20, [win, linux]), release("1.0", 10, [win, linux])]) };
    expect(found).toMatchObject({ linuxBuild: true, linuxNow: { of: "2.0" } });
    expect(linuxBuildUnknown(asked(found))).toBe(false);
    expect(linuxBuildNow(asked(found))).toBeUndefined();
  });

  test("no Linux build yet: asked again only for a newer release", () => {
    const none = { ...install({ linuxBuild: false }), ...linuxBuildFound(asked(install({ linuxBuild: false })), [release("1.0", 10, [win])]) };
    expect(none.linuxNow).toEqual({ of: "2.0" });
    expect(linuxBuildUnknown(asked(none))).toBe(false);
    expect(linuxBuildUnknown({ ...asked(none), entry: { ...entry, lastReleaseVersion: "3.0" } })).toBe(true);
  });
});
