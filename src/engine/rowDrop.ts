// Where a dragged Budget row will land, and where the bar that says so
// goes. Web only (the phone reorders with its own gesture).
//
// ONE ANSWER FOR BOTH, on the owner's report of 2026-11-22: the bar and
// the drop were worked out separately and disagreed. The bar was the top
// border of whichever row the pointer was over; the drop split that row
// at its middle, so the lower half of a row showed the bar ABOVE it and
// dropped the item BELOW it. Neither could reach past the group's ends,
// because only rows were drop targets.
//
// Now there are n + 1 SLOTS for a group of n rows: slot 0 is above the
// first row, slot n below the last, slot i the gap above row i. The
// pointer picks a slot (clamped, so anywhere above the group means the
// top and anywhere below it means the bottom), the bar is drawn at that
// slot, and the drop moves the item into that slot. A slot either side
// of the dragged row would leave it where it is, so it has no bar and
// no move.

export type RowBounds = { top: number; bottom: number };

/** The slot (0..n) the pointer at `y` points at: how many row middles it is below. */
export function slotAt(rows: RowBounds[], y: number): number {
  let slot = 0;
  for (const r of rows) if (y > (r.top + r.bottom) / 2) slot++;
  return slot;
}

/**
 * What dropping `from` into `slot` does: `{ beforeId }` for reorderList
 * (null = the end), or null when it would leave the order unchanged.
 */
export function moveForSlot(keys: string[], from: string, slot: number): { beforeId: string | null } | null {
  const at = keys.indexOf(from);
  if (at < 0 || slot < 0 || slot > keys.length) return null;
  if (slot === at || slot === at + 1) return null;
  return { beforeId: keys[slot] ?? null };
}

/** Where the bar for `slot` sits, in the same coordinates as `rows`. */
export function slotLine(rows: RowBounds[], slot: number): number {
  if (!rows.length) return 0;
  if (slot >= rows.length) return rows[rows.length - 1]!.bottom;
  return rows[Math.max(0, slot)]!.top;
}
