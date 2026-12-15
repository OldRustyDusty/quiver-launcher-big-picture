import { expect, test, vi } from "vitest";

/** What the site answers for discussions:count, and what it was asked. */
const site = vi.hoisted(() => ({ count: 0, asked: [] as unknown[] }));
vi.mock("convex/react", async (actual) => ({
  ...(await actual<typeof import("convex/react")>()),
  useQuery: (_query: unknown, args: unknown) => {
    site.asked.push(args);
    return args === "skip" ? undefined : site.count;
  },
}));
vi.mock("./account", async (actual) => ({ ...(await actual<typeof import("./account")>()), useLive: () => true }));

const { useDiscussionCount } = await import("./discussions");

test("an app's discussion count is asked for only while its tab is open, and keeps the last answer once it's left", () => {
  expect(useDiscussionCount("app-a", false)).toBeUndefined();
  expect(site.asked).toEqual(["skip"]);

  site.count = 5;
  expect(useDiscussionCount("app-a", true)).toBe(5);
  // A discussion started on the tab, then the tab left: still counted, without asking.
  site.count = 6;
  expect(useDiscussionCount("app-a", true)).toBe(6);
  expect(useDiscussionCount("app-a", false)).toBe(6);
  expect(site.asked.at(-1)).toBe("skip");

  // Another app's page has nothing of it.
  expect(useDiscussionCount("app-b", false)).toBeUndefined();
});
