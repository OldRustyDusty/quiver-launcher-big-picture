/**
 * Discover's rows as the player arranged them (settings.discoverRows): the featured apps and each shelf, in an order
 * of their own, some hidden. Only what differs from the usual order is kept, by the rows' keys ("featured", a shelf's
 * key), so a row the catalog gains later comes where it usually would, and one it lost is passed over.
 */

/** The featured apps' row: the slides over the shelves. */
export const FEATURED = "featured";

export type DiscoverRows = {
  /** The rows the player placed, in their order; one not among them keeps its usual place. */
  order?: string[];
  /** The rows not shown. */
  hidden?: string[];
};

export type ArrangedRow = { key: string; hidden: boolean };

/**
 * Every row there is (`usual`, in the usual order), as the player has them: those they placed in their order, and each
 * other after the row it usually follows.
 */
export function arrangedRows(usual: readonly string[], saved?: DiscoverRows): ArrangedRow[] {
  const known = new Set(usual);
  const placed = [...new Set(saved?.order?.filter((key) => known.has(key)))];
  const order = [...placed];
  usual.forEach((key, i) => {
    if (order.includes(key)) return;
    // After the nearest row before it in the usual order; first where there's none.
    const before = usual.slice(0, i).reverse().find((k) => order.includes(k));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, key);
  });
  const hidden = new Set(saved?.hidden);
  return order.map((key) => ({ key, hidden: hidden.has(key) }));
}

/** The rows Discover shows, in the player's order. */
export const shownRows = (usual: readonly string[], saved?: DiscoverRows): string[] =>
  arrangedRows(usual, saved).flatMap((row) => (row.hidden ? [] : [row.key]));

/** What's kept of an arrangement: nothing where it's the usual one. */
function kept(usual: readonly string[], rows: readonly ArrangedRow[], before?: DiscoverRows): DiscoverRows | undefined {
  const order = rows.map((row) => row.key);
  // Hidden rows the catalog doesn't have now stay hidden for when it has them again.
  const hidden = [...rows.filter((row) => row.hidden).map((row) => row.key), ...(before?.hidden ?? []).filter((key) => !usual.includes(key))];
  const moved = order.some((key, i) => key !== usual[i]);
  if (!moved && !hidden.length) return undefined;
  return { ...(moved && { order }), ...(hidden.length > 0 && { hidden }) };
}

/** A row moved one place up (`by` -1) or down (1), past hidden rows too; as it was where it can't go further. */
export function movedRow(usual: readonly string[], saved: DiscoverRows | undefined, key: string, by: -1 | 1): DiscoverRows | undefined {
  const rows = arrangedRows(usual, saved);
  const from = rows.findIndex((row) => row.key === key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= rows.length) return saved;
  [rows[from], rows[to]] = [rows[to], rows[from]];
  return kept(usual, rows, saved);
}

/** A row hidden, or shown again. */
export function hiddenRow(usual: readonly string[], saved: DiscoverRows | undefined, key: string, hide: boolean): DiscoverRows | undefined {
  const rows = arrangedRows(usual, saved).map((row) => (row.key === key ? { ...row, hidden: hide } : row));
  return kept(usual, rows, saved);
}
