// The web Budget's row drag: the bar and the drop are one answer.
//
//   node tests/budget-drop.test.mjs     (runs in `npm test`, so in CI)
//
// THE OWNER'S REPORT, 2026-11-22: a row could not be dropped above the
// top row or below the bottom row, the bar did not always show where
// the row landed, and the drag was not smooth. The bar was the top
// border of the row under the pointer while the drop split that row at
// its middle, so the lower half of any row showed one place and landed
// in another; and that thicker border nudged every row below it.
//
// Two halves. The slot math is pure, so it is checked exhaustively: for
// every group size, every dragged row and every pointer height, the row
// ends up exactly between the two rows the bar was drawn between. Then
// the component is rendered, to check it is wired to that math and the
// old border bar is gone.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { slotAt, moveForSlot, slotLine } from "../src/engine/rowDrop.ts";
import { reorderList } from "../src/engine/mutate.ts";

let failures = 0, checks = 0;
const show = (v) => JSON.stringify(v);
function eq(label, got, want) {
  checks++;
  const ok = show(got) === show(want);
  if (!ok) failures++;
  if (!ok || !label.startsWith("·")) {
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got  ${show(got)}\n        want ${show(want)}`}`);
  }
}

// Rows 20px tall from y=100, with a 1px gap, like table rows with borders.
const rowsOf = (n) => Array.from({ length: n }, (_, i) => ({ top: 100 + i * 21, bottom: 120 + i * 21 }));

console.log("\n== the pointer picks a slot, clamped to the group ==");
{
  const rows = rowsOf(3);
  eq("far above the group is the top slot", slotAt(rows, -500), 0);
  eq("upper half of the first row is the top slot", slotAt(rows, 105), 0);
  eq("lower half of the first row is the gap below it", slotAt(rows, 115), 1);
  eq("lower half of the last row is the bottom slot", slotAt(rows, 160), 3);
  eq("far below the group is the bottom slot", slotAt(rows, 5000), 3);
  eq("the bar for the top slot is the first row's top", slotLine(rows, 0), 100);
  eq("the bar for the bottom slot is the last row's bottom", slotLine(rows, 3), 162);
  eq("the bar for a middle slot is that row's top", slotLine(rows, 1), 121);
}

console.log("\n== a slot either side of the dragged row is no move, and no bar ==");
{
  const keys = ["a", "b", "c"];
  eq("b above itself", moveForSlot(keys, "b", 1), null);
  eq("b below itself", moveForSlot(keys, "b", 2), null);
  eq("b to the very top", moveForSlot(keys, "b", 0), { beforeId: "a" });
  eq("b to the very bottom", moveForSlot(keys, "b", 3), { beforeId: null });
  eq("a row outside the group never moves", moveForSlot(keys, "z", 0), null);
}

console.log("\n== every drag lands exactly where the bar was (exhaustive, groups of 1–6) ==");
{
  let combos = 0, bad = 0;
  for (let n = 1; n <= 6; n++) {
    const keys = Array.from({ length: n }, (_, i) => `k${i}`);
    const rows = rowsOf(n);
    const state = {
      recurring: keys.map((id, i) => ({ id, order: i })),
      oneoffs: [],
    };
    for (const from of keys) {
      for (let y = 50; y <= 100 + n * 21 + 50; y += 1) {
        combos++;
        const slot = slotAt(rows, y);
        const move = moveForSlot(keys, from, slot);
        const order = move
          ? reorderList(state, keys, from, move.beforeId).recurring.slice().sort((a, b) => a.order - b.order).map((x) => x.id)
          : keys;
        // The rows the bar sat between, before the drop.
        const above = keys.slice(0, slot).filter((k) => k !== from);
        const below = keys.slice(slot).filter((k) => k !== from);
        const want = [...above, from, ...below];
        if (show(order) !== show(want)) bad++;
        // A bar is shown exactly when the order changes.
        if (!!move !== (show(order) !== show(keys))) bad++;
      }
    }
  }
  eq(`all ${combos} drags land between the rows the bar showed`, bad, 0);
}

console.log("\n== the first and last positions are reachable from anywhere ==");
{
  const keys = ["a", "b", "c", "d"];
  const rows = rowsOf(4);
  const state = { recurring: keys.map((id, i) => ({ id, order: i })), oneoffs: [] };
  const land = (from, y) => {
    const m = moveForSlot(keys, from, slotAt(rows, y));
    const s = m ? reorderList(state, keys, from, m.beforeId) : state;
    return s.recurring.slice().sort((a, b) => a.order - b.order).map((x) => x.id);
  };
  eq("d dragged above the group goes first", land("d", 0), ["d", "a", "b", "c"]);
  eq("a dragged below the group goes last", land("a", 9999), ["b", "c", "d", "a"]);
  eq("c dropped on the lower half of the last row goes last", land("c", 100 + 3 * 21 + 15), ["a", "b", "d", "c"]);
  eq("b dropped on the upper half of the first row goes first", land("b", 101), ["b", "a", "c", "d"]);
}

// ---- Render it ------------------------------------------------------
const out = await build({
  stdin: {
    contents: `
      import { renderToString } from "react-dom/server";
      import { createElement } from "react";
      import BudgetView from "./src/components/BudgetView.jsx";
      export const render = (props) => renderToString(createElement(BudgetView, props));
    `,
    resolveDir: new URL("..", import.meta.url).pathname,
    loader: "jsx",
  },
  bundle: true, write: false, format: "esm", platform: "node",
  external: ["react", "react-dom", "react/*", "react-dom/*", "recharts"],
  jsx: "automatic", logLevel: "silent",
});
const cache = new URL("../node_modules/.cache/budget-drop-test/", import.meta.url);
mkdirSync(cache, { recursive: true });
const file = new URL("bundle.mjs", cache);
writeFileSync(file, out.outputFiles[0].text);
const mod = await import(file.href);

console.log("\n== the grid is wired to one bar, not a border per row ==");
{
  const item = (name, order) => ({ name, category: "bill", order, val: 10, day: 1 });
  const col = {
    key: "2026-12", label: "Dec", startingPoint: 0, takeHome: 0, tdChecking: 0,
    totalIn: 100, totalOut: 30, net: 70, cumulative: 70,
    expenseItems: { r1: item("Rent", 0), r2: item("Phone", 1), r3: item("Gym", 2) },
    otherInItems: {},
  };
  const props = {
    budget: [col], settings: { budgetBillSort: "manual", budgetHorizon: "2027-06-30" }, setSettings: () => {},
    trackerCategories: [], onEditRow: () => {}, onReorder: () => {}, onReorderDrop: () => {},
  };
  const html = mod.render(props);
  eq("each draggable row carries its key", ["r1", "r2", "r3"].map((k) => html.includes(`data-row-key="${k}"`)), [true, true, true]);
  eq("there is exactly one drop bar", (html.match(/data-drop-bar/g) || []).length, 1);
  eq("it starts hidden", /data-drop-bar[^>]*opacity-0/.test(html) || /opacity-0[^>]*data-drop-bar/.test(html), true);
  eq("no row draws the old border bar", html.includes("border-t-2 border-t-gray-900"), false);
  const still = mod.render({ ...props, onReorderDrop: undefined });
  eq("without drag-and-drop there is no bar and no draggable row", [still.includes("data-drop-bar"), still.includes('draggable="true"')], [false, false]);
}

if (checks < 10) { console.log(`only ${checks} checks ran`); process.exit(1); }
console.log(`\n${failures ? `FAILED ${failures} of ${checks}` : `ALL PASS (${checks} checks)`}`);
process.exit(failures ? 1 : 0);
