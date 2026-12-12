/**
 * Property-based tests for library sync (`sync.ts`) and concurrent download slot
 * scheduling (`download-slots.ts`).
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { downloadSlots } from "./download-slots";
import { applyServer, changesFrom, joinAccount, type ServerItem } from "./sync";
import type { LibraryItem } from "./store";

const ACCOUNT = "acct-1";

const keyArb = fc.constantFrom("app-a", "app-b", "app-c", "app-d", "app-e");
const optStr = fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined });
const optTags = fc.option(fc.array(fc.constantFrom("rpg", "co-op", "indie"), { maxLength: 3 }), { nil: undefined });

const localItemArb: fc.Arbitrary<LibraryItem> = fc.record({
  id: keyArb,
  slug: fc.constantFrom("slug-a", "slug-b"),
  addedAt: fc.integer({ min: 1, max: 1000 }),
  local: fc.option(fc.constant({ kind: "program" as const, path: "/bin/game", name: "Game" }), { nil: undefined }),
  account: fc.option(fc.constantFrom(ACCOUNT, "other-acct"), { nil: undefined }),
  removed: fc.option(fc.constant(true as const), { nil: undefined }),
  overrides: fc.record({
    name: optStr,
    cover: optStr,
    tags: optTags,
    consoles: optTags,
  }),
  pending: fc.option(
    fc.record({
      added: fc.option(fc.constant(true as const), { nil: undefined }),
      name: fc.option(fc.constant(true as const), { nil: undefined }),
      cover: fc.option(fc.constant(true as const), { nil: undefined }),
      tags: fc.option(fc.constant(true as const), { nil: undefined }),
      consoles: fc.option(fc.constant(true as const), { nil: undefined }),
    }),
    { nil: undefined },
  ),
});

const serverItemArb: fc.Arbitrary<ServerItem> = fc.record({
  key: keyArb,
  entryId: keyArb,
  slug: fc.constantFrom("slug-a", "slug-b"),
  name: optStr,
  artUrl: optStr,
  tags: optTags,
  consoles: optTags,
  removed: fc.boolean(),
  updatedAt: fc.integer({ min: 1, max: 1000 }),
});

function dedupeLocal(items: LibraryItem[]): LibraryItem[] {
  return [...new Map(items.map((i) => [i.id, i])).values()];
}

function dedupeServer(items: ServerItem[]): ServerItem[] {
  return [...new Map(items.map((i) => [i.key, i])).values()];
}

describe("sync.ts property invariants", () => {
  it("joinAccount keeps local-only apps untouched, drops foreign accounts, and marks guest apps pending.added", () => {
    fc.assert(
      fc.property(fc.array(localItemArb, { maxLength: 8 }), (raw) => {
        const local = dedupeLocal(raw);
        const joined = joinAccount(local, ACCOUNT);

        // Local-only items are preserved verbatim and never assigned an account.
        for (const item of local.filter((i) => i.local)) {
          const found = joined.find((j) => j.id === item.id);
          expect(found).toEqual(item);
        }
        // Foreign non-local items are removed.
        for (const item of joined) {
          if (!item.local) expect(item.account).toBe(ACCOUNT);
        }
        // Guest (account-less, non-local) items join the account with pending.added.
        for (const item of local.filter((i) => !i.local && !i.account)) {
          const found = joined.find((j) => j.id === item.id);
          expect(found?.account).toBe(ACCOUNT);
          expect(found?.pending?.added).toBe(true);
        }
        // Local-only items never produce outbound account changes.
        const changes = changesFrom(joined, ACCOUNT);
        const localIds = new Set(local.filter((i) => i.local).map((i) => i.id));
        expect(changes.some((c) => localIds.has(c.key))).toBe(false);
      }),
    );
  });

  it("applyServer is idempotent, preserves local tombstones and pending edits, and never deletes pending-added items", () => {
    fc.assert(
      fc.property(
        fc.array(localItemArb, { maxLength: 6 }),
        fc.array(serverItemArb, { maxLength: 6 }),
        (rawLocal, rawServer) => {
          const local = dedupeLocal(rawLocal).map((i) => (i.local ? i : { ...i, account: ACCOUNT }));
          const server = dedupeServer(rawServer);

          const once = applyServer(local, server, ACCOUNT);
          const twice = applyServer(once, server, ACCOUNT);
          expect(twice).toEqual(once);

          const after = new Map(once.map((i) => [i.id, i]));
          for (const mine of local) {
            // Local tombstones must never be resurrected by server items.
            if (mine.removed) {
              expect(after.get(mine.id)?.removed).toBe(true);
            }
            // Pending local additions survive server tombstones.
            if (mine.pending?.added) {
              expect(after.has(mine.id)).toBe(true);
            }
            // Pending local field edits are never overwritten by server values.
            const merged = after.get(mine.id);
            if (merged && !mine.removed) {
              if (mine.pending?.name) expect(merged.overrides?.name).toBe(mine.overrides?.name);
              if (mine.pending?.cover) expect(merged.overrides?.cover).toBe(mine.overrides?.cover);
              if (mine.pending?.tags) expect(merged.overrides?.tags).toEqual(mine.overrides?.tags);
              if (mine.pending?.consoles) expect(merged.overrides?.consoles).toEqual(mine.overrides?.consoles);
            }
          }
        },
      ),
    );
  });
});

describe("downloadSlots property invariants", () => {
  it("never exceeds the active concurrency limit and resolves or cancels every job without deadlocking", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 14 }),
        async (initialLimit, nextLimit, shouldCancel) => {
          let limit = initialLimit;
          let active = 0;
          let maxObservedExceed = false;
          const slots = downloadSlots(() => limit);

          const runs = shouldCancel.map((cancelMe, idx) => {
            const id = `job-${idx}`;
            const p = slots.run(id, async () => {
              active++;
              if (active > Math.max(1, limit)) maxObservedExceed = true;
              await Promise.resolve();
              if (idx === Math.floor(shouldCancel.length / 2)) {
                limit = nextLimit;
                slots.changed();
              }
              await Promise.resolve();
              active--;
              return id;
            });
            if (cancelMe) slots.cancel(id);
            return p.then(
              (v) => ({ status: "ok" as const, v }),
              (err) => ({ status: "err" as const, err }),
            );
          });

          const results = await Promise.all(runs);
          expect(active).toBe(0);
          expect(maxObservedExceed).toBe(false);
          for (let i = 0; i < results.length; i++) {
            const r = results[i];
            if (r.status === "err") {
              expect(r.err).toBe("cancelled");
            } else {
              expect(r.v).toBe(`job-${i}`);
            }
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
