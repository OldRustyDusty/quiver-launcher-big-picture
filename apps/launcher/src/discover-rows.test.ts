import { describe, expect, it } from "vitest";
import { arrangedRows, hiddenRow, movedRow, shownRows } from "./discover-rows";

const USUAL = ["featured", "added", "rating", "updated", "consoles:maker:Nintendo"];

describe("Discover's rows", () => {
  it("are the usual ones in the usual order until the player arranges them", () => {
    expect(shownRows(USUAL)).toEqual(USUAL);
    expect(shownRows(USUAL, {})).toEqual(USUAL);
  });

  it("move up and down, and keep nothing once they're back where they were", () => {
    const moved = movedRow(USUAL, undefined, "updated", -1);
    expect(shownRows(USUAL, moved)).toEqual(["featured", "added", "updated", "rating", "consoles:maker:Nintendo"]);
    expect(movedRow(USUAL, moved, "updated", 1)).toBeUndefined();
  });

  it("stay put at either end", () => {
    expect(movedRow(USUAL, undefined, "featured", -1)).toBeUndefined();
    expect(movedRow(USUAL, undefined, "consoles:maker:Nintendo", 1)).toBeUndefined();
  });

  it("hide and show again", () => {
    const hidden = hiddenRow(USUAL, undefined, "rating", true);
    expect(hidden).toEqual({ hidden: ["rating"] });
    expect(shownRows(USUAL, hidden)).toEqual(["featured", "added", "updated", "consoles:maker:Nintendo"]);
    expect(arrangedRows(USUAL, hidden)[2]).toEqual({ key: "rating", hidden: true });
    expect(hiddenRow(USUAL, hidden, "rating", false)).toBeUndefined();
  });

  it("can all be hidden", () => {
    const none = USUAL.reduce<ReturnType<typeof hiddenRow>>((saved, key) => hiddenRow(USUAL, saved, key, true), undefined);
    expect(shownRows(USUAL, none)).toEqual([]);
  });

  it("put a row the catalog gained after the one it usually follows", () => {
    const saved = { order: ["updated", "featured", "added", "rating", "consoles:maker:Nintendo"] };
    expect(shownRows([...USUAL, "consoles:maker:Sega"], saved)).toEqual(["updated", "featured", "added", "rating", "consoles:maker:Nintendo", "consoles:maker:Sega"]);
    // One that usually comes first, where none before it is placed.
    expect(shownRows(["new", ...USUAL], { order: ["added", "featured"] })[0]).toBe("new");
  });

  it("pass over a row the catalog lost, and keep it hidden for when it's back", () => {
    const saved = { order: ["consoles:maker:Atari", "added", "featured", "rating", "updated", "consoles:maker:Nintendo"], hidden: ["consoles:maker:Atari"] };
    expect(shownRows(USUAL, saved)).toEqual(["added", "featured", "rating", "updated", "consoles:maker:Nintendo"]);
    expect(hiddenRow(USUAL, saved, "rating", true)?.hidden).toEqual(["rating", "consoles:maker:Atari"]);
  });
});
