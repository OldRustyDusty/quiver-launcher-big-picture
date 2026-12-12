/**
 * Property-based tests for cloud-save conflict detection & version safety (`cloud-saves.ts`):
 * - `fromNewer` is irreflexive, antisymmetric, prefix-insensitive (`v`/`V`), and false for non-numeric versions.
 * - `decide` never returns "fetch" when both local and cloud saves diverged from `synced`.
 * - `inLine` never auto-restores a cloud save from a newer app version without asking the player first.
 */
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { decide, fromNewer, inLine, type CloudCopy, type Conflict, type Elsewhere } from "./cloud-saves";

const semverArb = fc
  .tuple(fc.integer({ min: 0, max: 20 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }))
  .map(([a, b, c]) => `${a}.${b}.${c}`);

describe("cloud-saves.ts property invariants", () => {
  it("fromNewer is irreflexive, antisymmetric, and ignores leading v/V prefixes", () => {
    fc.assert(
      fc.property(semverArb, semverArb, (a, b) => {
        expect(fromNewer(a, a)).toBe(false);
        expect(fromNewer(`v${a}`, `V${a}`)).toBe(false);
        if (fromNewer(a, b)) {
          expect(fromNewer(b, a)).toBe(false);
          expect(fromNewer(`v${a}`, b)).toBe(true);
        }
      }),
    );

    fc.assert(
      fc.property(
        fc.constantFrom(undefined, "", "nightly", "main", "dev-build"),
        semverArb,
        (nonNumeric, ver) => {
          expect(fromNewer(nonNumeric, ver)).toBe(false);
          expect(fromNewer(ver, nonNumeric)).toBe(false);
        },
      ),
    );
  });

  it("decide satisfies 3-way merge safety invariants across all hash/synced combinations", () => {
    const hashArb = fc.option(fc.constantFrom("h1", "h2", "h3", "h4"), { nil: null });
    const cloudArb = fc.option(fc.constantFrom("h1", "h2", "h3", "h4"), { nil: undefined });

    fc.assert(
      fc.property(hashArb, hashArb, cloudArb, (hereHash, synced, cloudHash) => {
        const res = decide({ hash: hereHash, synced }, cloudHash ? { hash: cloudHash } : undefined);

        if (!cloudHash) {
          expect(res).toBe("send");
          return;
        }
        if (hereHash === cloudHash) {
          expect(res).toBe("same");
          return;
        }
        // Both sides have non-empty, differing hashes that both differ from `synced`: must ask.
        if (hereHash && hereHash !== synced && cloudHash !== synced) {
          expect(res).toBe("ask");
          return;
        }
        // Only local changed since last sync: never overwrite local by fetching.
        if (hereHash && cloudHash === synced) {
          expect(res).toBe("send");
          return;
        }
        // Local missing or unchanged since last sync while cloud changed: safe to fetch.
        expect(res).toBe("fetch");
      }),
    );
  });

  it("inLine never silently fetches saves from a newer app version without asking the player", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 1, max: 10 }),
        async (installedMajor, delta) => {
          const installed = `${installedMajor}.0.0`;
          const cloudVersion = `${installedMajor + delta}.0.0`;
          const copy: CloudCopy = {
            id: "c1",
            size: 128,
            hash: "cloud-new",
            os: "linux",
            device: "Deck",
            files: 2,
            version: cloudVersion,
            reason: "after-play",
            madeAt: 1000,
            createdAt: 1000,
          };

          const ask = vi.fn<(_conflict: Conflict) => Promise<"cloud" | "here" | null>>(async () => null);
          const take = vi.fn();
          const elsewhere: Elsewhere = {
            look: async () => ({ hash: "old", synced: "old", os: "linux", copies: [copy] }),
            take,
            synced: async () => {},
            sendCurrent: async () => {},
          };

          const result = await inLine(
            { id: "app1", folder: "app1", wine: false, locations: [], names: [], version: installed },
            { id: "app1", projectName: "App 1", launcher: { folderName: "app1", filesToAdd: [] } },
            elsewhere,
            {
              native: {
                savesInfo: async () => null,
                savesRestorePlan: async () => [],
                savesRestore: async () => 0,
                savesBackup: async () => null,
              },
              ask,
              changed: () => {},
            },
          );

          expect(ask).toHaveBeenCalledTimes(1);
          expect(ask.mock.calls[0]?.[0].newer).toEqual({ cloud: cloudVersion, here: installed });
          expect(take).not.toHaveBeenCalled();
          expect(result).toEqual({ go: false });
        },
      ),
      { numRuns: 20 },
    );
  });
});
