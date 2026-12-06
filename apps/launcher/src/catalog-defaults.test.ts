import { describe, expect, it } from "vitest";
import { savedNarrowing, savedSort } from "./catalog-defaults";

describe("the account's saved catalog filters", () => {
  it("narrow by kinds of project (at most four), AI and Easy setup, leaving out what the launcher doesn't know", () => {
    expect(savedNarrowing({ projectTypes: ["tool", "mod", "port"], ai: "no-ai", setup: "easy", console: "n64", sort: "name" })).toEqual({ projectTypes: ["tool", "port"], ai: "no-ai", setup: "easy" });
    expect(savedNarrowing({ projectTypes: ["mod"], ai: "maybe", setup: "hard" })).toEqual({});
    expect(savedNarrowing(undefined)).toEqual({});
  });

  it("give their order when it's one of the catalog's", () => {
    expect(savedSort({ sort: "rating" })).toBe("rating");
    expect(savedSort({ sort: "released" })).toBeUndefined();
    expect(savedSort(undefined)).toBeUndefined();
  });
});
