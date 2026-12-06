/**
 * The account's saved catalog filters ("Save as my default" on the website, account.tsx's CatalogDefaults) as the
 * catalog's query: Browse starts from them, and TV mode's Discover asks with them. What an older or newer site saves
 * that the launcher doesn't know is left out.
 */
import type { AppQuery, ProjectType, Sort } from "@quiverlauncher/api";
import type { CatalogDefaults } from "./account";

/** The kinds of project the catalog has (App.tsx's PROJECT_TYPES names them). */
export const PROJECT_TYPE_IDS: readonly ProjectType[] = ["port", "tool", "emulator", "game"];
/** The catalog's own orders. */
export const CATALOG_SORTS = ["added", "updated", "rating", "name"] as const satisfies readonly Sort[];

/** What narrows the catalog: kinds of project (at most four), AI, Easy setup. Not its order or console. */
export const savedNarrowing = (d?: CatalogDefaults): Pick<AppQuery, "projectTypes" | "ai" | "setup"> => {
  const projectTypes = d?.projectTypes?.filter((t): t is ProjectType => (PROJECT_TYPE_IDS as readonly string[]).includes(t)).slice(0, 4);
  return {
    ...(projectTypes?.length ? { projectTypes } : {}),
    ...(d?.ai === "no-generated" || d?.ai === "no-ai" ? { ai: d.ai } : {}),
    ...(d?.setup === "easy" ? { setup: "easy" as const } : {}),
  };
};

/** The saved order, when it's one of the catalog's. */
export const savedSort = (d?: CatalogDefaults): (typeof CATALOG_SORTS)[number] | undefined => CATALOG_SORTS.find((s) => s === d?.sort);
