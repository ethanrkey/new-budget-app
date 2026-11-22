import { Fragment, useRef, useState } from "react";
import HorizonSlider from "./HorizonSlider.jsx";
import { BUDGET_SECTIONS, computeBudgetLayout } from "../engine/budgetLayout.ts";
import { todayISO } from "../engine/model.ts";
import { moveForSlot, slotAt, slotLine } from "../engine/rowDrop.ts";

// Every cell of the pinned first column wears this. Three things matter and
// each was separately broken: it must be OPAQUE (a tinted row used
// `bg-*-950/30`, so numbers showed straight through it in dark mode), it must
// sit ABOVE the cells scrolling under it, and it needs a soft right edge so
// it reads as pinned rather than as a rendering fault.
//
// The edge is a pseudo-element, not a box-shadow: Chrome does not paint
// box-shadow on a cell inside a `border-collapse: collapse` table, which it
// silently dropped when tried. `position: sticky` makes the cell a
// containing block, so the strip can hang just outside its right edge
// without any extra wrapper.
const STICKY_COL =
  "sticky left-0 z-10 pl-3 sm:pl-4 " +
  "after:content-[''] after:pointer-events-none after:absolute after:inset-y-0 " +
  "after:right-0 after:w-2 after:translate-x-full " +
  "after:bg-gradient-to-r after:from-gray-900/15 after:to-transparent " +
  "dark:after:from-black/50";

const money = (n) =>
  (n < 0 ? "-" : "") +
  Math.abs(n).toLocaleString("en-US", { style: "currency", currency: "USD" });

export default function BudgetView({ budget, settings, setSettings, trackerCategories = [], accountName = "Checking", onEditRow, onReorder, onReorderDrop, onOpenOnboarding }) {
  // The ROW being dragged, by key — the item's id. It was a name, which
  // is why a drag could not tell two items with the same name apart.
  // State only for the faded row; everything that changes WHILE the
  // pointer moves lives in refs and is drawn straight onto the bar, so a
  // drag never re-renders the grid (2026-11-22, "it isn't smooth").
  const [dragKey, setDragKey] = useState(null);
  // { key, keys, slot }: the dragged row, its group's keys in screen
  // order, and the slot the bar is showing (null = no bar, no move).
  const drag = useRef(null);
  const cardRef = useRef(null);
  const barRef = useRef(null);
  const frame = useRef(0);

  // THE BAR AND THE DROP ARE ONE ANSWER. See src/engine/rowDrop.ts. The
  // pointer picks a slot among the group's rows, clamped to the group,
  // so it can always reach the top and the bottom; the bar is drawn at
  // that slot only when dropping there would move something.
  function placeBar(y) {
    const d = drag.current, card = cardRef.current, bar = barRef.current;
    if (!d || !card || !bar) return;
    const rows = d.keys
      .map((k) => card.querySelector(`tr[data-row-key="${CSS.escape(k)}"]`))
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect());
    if (rows.length !== d.keys.length) { hideBar(); return; }
    const slot = slotAt(rows, y);
    if (!moveForSlot(d.keys, d.key, slot)) { hideBar(); return; }
    d.slot = slot;
    const at = slotLine(rows, slot) - card.getBoundingClientRect().top - 1;
    bar.style.transform = `translateY(${at}px)`;
    bar.style.opacity = "1";
  }
  function hideBar() {
    if (drag.current) drag.current.slot = null;
    if (barRef.current) barRef.current.style.opacity = "0";
  }
  function endDrag() {
    cancelAnimationFrame(frame.current);
    hideBar();
    drag.current = null;
    setDragKey(null);
  }
  // On the card, not the rows, so the gap above the first row, the
  // section header, the totals below — anywhere on the grid — is a
  // place to let go, and lands in the slot the bar shows.
  const cardDragProps = onReorderDrop ? {
    onDragEnter: (e) => { if (drag.current) e.preventDefault(); },
    onDragOver: (e) => {
      if (!drag.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const y = e.clientY;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => placeBar(y));
    },
    onDragLeave: (e) => {
      if (drag.current && !e.currentTarget.contains(e.relatedTarget)) {
        cancelAnimationFrame(frame.current);
        hideBar();
      }
    },
    onDrop: (e) => {
      const d = drag.current;
      if (!d) return;
      e.preventDefault();
      // Settle the bar on this very position first, so the move is the
      // one the bar is showing, not one a frame old.
      cancelAnimationFrame(frame.current);
      placeBar(e.clientY);
      const move = d.slot == null ? null : moveForSlot(d.keys, d.key, d.slot);
      endDrag();
      if (move) onReorderDrop(d.keys, d.key, move.beforeId);
    },
  } : {};

  const horizonControl = settings && setSettings ? (
    <HorizonSlider
      label="Project through"
      anchor={todayISO()}
      horizon={settings.budgetHorizon}
      onChange={(iso) => setSettings({ budgetHorizon: iso })}
      help="How many months of columns the Budget grid shows. Independent from the Ledger's own horizon — you can project the Budget further (or less far) than the Ledger."
    />
  ) : null;

  // `budget` always has one column per horizon month regardless of whether
  // there's any actual data — checking .length === 0 alone almost never
  // fires. What actually means "nothing here yet" is every month totaling
  // zero both ways (true for an empty array too, so this subsumes that case).
  const isEmpty = budget.every((c) => c.totalIn === 0 && c.totalOut === 0);

  if (isEmpty) {
    return (
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-3 sm:p-4">
        {horizonControl && <div className="mb-4">{horizonControl}</div>}
        <div className="text-center py-12 px-4">
          <p className="text-gray-500 dark:text-gray-400 max-w-sm mx-auto text-sm">
            The Budget groups every transaction into a monthly grid — income, fixed bills, savings
            &amp; debt, one-offs — with running totals, so a whole month is visible at a glance. It
            fills in automatically as you add recurring rules and one-off transactions on the
            Ledger tab.
          </p>
          <div className="flex items-center justify-center gap-3 mt-4">
            <button
              onClick={onOpenOnboarding}
              className="text-sm px-3 py-1.5 rounded-lg bg-gray-900 text-white dark:bg-white dark:text-gray-900 font-medium hover:opacity-90"
            >
              Run setup wizard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // `rowCat` (row -> category id) is deliberately not destructured: the
  // only thing that used it was the per-row role color, retired
  // 2026-10-06. The layout still groups by category — that is `savingGroups`.
  const { otherIncome, sectionItems, savingGroups } =
    computeBudgetLayout(budget, trackerCategories, { billSort: settings.budgetBillSort });
  const th = "py-2 px-3 text-right font-semibold whitespace-nowrap";
  const editRow = (key) => onEditRow && (() => onEditRow(key));

  // Per-row arrow (▲▼) + drag-and-drop wiring, scoped to exactly `rows` —
  // a drag can never be dropped into a different group (section, or Saving/
  // Debt category cluster) because the slots it can land in are the gaps
  // of its own `rows` list and nothing else.
  function rowMeta(rows) {
    const keys = rows.map((r) => r.key);
    return rows.map((row, i) => {
      const key = row.key;
      const dragProps = onReorderDrop
        ? {
            draggable: true,
            "data-row-key": key,
            onDragStart: (e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", row.name);
              drag.current = { key, keys, slot: null };
              setDragKey(key);
            },
            onDragEnd: endDrag,
          }
        : undefined;

      return {
        key,
        name: row.name,
        // `keys` goes along with the pair: a section still sorted by
        // day has to adopt the order on screen before a swap of two
        // `order` values can mean anything. See adoptBillOrder.
        up: onReorder && i > 0 ? () => onReorder(key, keys[i - 1], keys) : null,
        down: onReorder && i < rows.length - 1 ? () => onReorder(key, keys[i + 1], keys) : null,
        dragProps,
        isDragging: dragKey === key,
      };
    });
  }

  function renderSection(sec) {
    const rows = sectionItems[sec.key];
    if (!rows.length) return null;
    return (
      <>
        <SectionHeader label={sec.label} span={budget.length + 1} />
        {rowMeta(rows).map(({ key, name, up, down, dragProps, isDragging }) => (
          <DataRow key={key} label={name} cols={budget}
            pick={(c) => c.expenseItems[key]?.val || 0} tone="expense" hideZero
            onLabelClick={editRow(key)} onMoveUp={up} onMoveDown={down}
            dragProps={dragProps} isDragging={isDragging} />
        ))}
      </>
    );
  }

  return (
    <div ref={cardRef} {...cardDragProps}
      className="relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-3 sm:p-4">
      {horizonControl && <div className="mb-4">{horizonControl}</div>}
      {/* THE DROP BAR. One element over the grid, moved with a transform,
          so showing it never changes a row's height — the old bar was a
          thicker top border, which nudged every row below it mid-drag. */}
      {onReorderDrop && (
        <div ref={barRef} aria-hidden data-drop-bar
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 rounded-full bg-gray-900 dark:bg-white opacity-0 transition-[transform,opacity] duration-75 ease-out will-change-transform" />
      )}
      {/* The scroller bleeds to the card's edges. When it carried the card's
          own padding, that padding stayed inside the scrollport and columns
          slid through the strip to the left of the pinned cell, which is
          pinned to the scrollport edge, not to the padding box. */}
      <div className="overflow-x-auto -mx-3 sm:-mx-4">
      <table className="text-sm border-collapse min-w-full">
        <thead>
          <tr className="text-gray-500 border-b-2 border-gray-300 dark:border-gray-700">
            <th className={`py-2 pr-3 text-left font-semibold bg-white dark:bg-gray-900 ${STICKY_COL}`}>MONTH</th>
            {budget.map((c) => (
              <th key={c.key} className={th}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {/* INCOME */}
          <SectionHeader label="INCOME" span={budget.length + 1} tone="income" />
          <DataRow label="Starting point" cols={budget} pick={(c) => c.startingPoint} muted />
          <DataRow label="Take-home" cols={budget} pick={(c) => c.takeHome} tone="income" />
          <DataRow label={accountName} cols={budget} pick={(c) => c.tdChecking} tone="income" hideZero />
          {rowMeta(otherIncome).map(({ key, name, up, down, dragProps, isDragging }) => (
            <DataRow key={key} label={name} cols={budget} tone="income"
              pick={(c) => c.otherInItems?.[key]?.val || 0} hideZero
              onLabelClick={editRow(key)} onMoveUp={up} onMoveDown={down}
              dragProps={dragProps} isDragging={isDragging} />
          ))}
          <TotalRow label="TOTAL IN" cols={budget} pick={(c) => c.totalIn} tone="income" fill="income" />

          {/* STRAIGHT THROUGH BUDGET_SECTIONS, which IS the display
              order. This used to index [0] and [2] and then hand-roll
              saving at the end, which is how the phone — iterating the
              same array — ended up showing savings in a different
              place. The order now lives in one list and neither client
              can have an opinion about it.

              The investing/saving/debt section still renders differently,
              because its rows
              are clustered by category and a reorder must never cross
              a cluster. Different rendering, same position in the
              sequence. No dot: color stopped encoding role on
              2026-10-06, and the header already says what these are. */}
          {BUDGET_SECTIONS.map((section) =>
            section.key !== "saving" ? (
              <Fragment key={section.key}>{renderSection(section)}</Fragment>
            ) : sectionItems.saving.length ? (
              <Fragment key={section.key}>
                <SectionHeader label={section.label} span={budget.length + 1} />
                {savingGroups.map((rows) =>
                  rowMeta(rows).map(({ key, name, up, down, dragProps, isDragging }) => (
                    <DataRow key={key} label={name} cols={budget}
                      pick={(c) => c.expenseItems[key]?.val || 0} hideZero
                      onLabelClick={editRow(key)} onMoveUp={up} onMoveDown={down}
                      dragProps={dragProps} isDragging={isDragging} />
                  ))
                )}
              </Fragment>
            ) : null
          )}

          {/* TOTALS */}
          <TotalRow label="TOTAL OUT" cols={budget} pick={(c) => c.totalOut} tone="expense" fill="expense" />
          <TotalRow label="MONTHLY NET" cols={budget} pick={(c) => c.net} net />
          <TotalRow label="CUMULATIVE NET" cols={budget} pick={(c) => c.cumulative} net fill="dark" bold />
        </tbody>
      </table>
      </div>
    </div>
  );
}

function SectionHeader({ label, span, tone }) {
  const bg = tone === "income"
    ? "bg-green-50 dark:bg-[#0d1f22] text-green-800 dark:text-green-300"
    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300";
  return (
    <tr>
      <td colSpan={span} className={`py-1.5 px-3 font-semibold text-xs tracking-wide ${bg} sticky left-0 z-10`}>
        {label}
      </td>
    </tr>
  );
}

function DataRow({
  label, cols, pick, tone, muted, hideZero, onLabelClick, onMoveUp, onMoveDown,
  dragProps, isDragging,
}) {
  const reorderable = onMoveUp !== undefined;
  const draggable = !!dragProps?.draggable;
  return (
    <tr
      {...dragProps}
      className={`border-b border-gray-100 dark:border-gray-800/50 group ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "opacity-30" : ""}`}
    >
      <td className={`py-2 sm:py-1.5 pr-3 bg-white dark:bg-gray-900 whitespace-nowrap ${STICKY_COL}`}>
        <span className="inline-flex items-center gap-1">
          {reorderable && (
            <span className="inline-flex flex-col opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition -my-1">
              <button onClick={onMoveUp} disabled={!onMoveUp} title="Move up"
                className="leading-none text-xs sm:text-[9px] px-1 text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-20 disabled:hover:text-gray-400">▲</button>
              <button onClick={onMoveDown} disabled={!onMoveDown} title="Move down"
                className="leading-none text-xs sm:text-[9px] px-1 text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-20 disabled:hover:text-gray-400">▼</button>
            </span>
          )}
          {onLabelClick ? (
            <button onClick={onLabelClick} className="text-left hover:underline decoration-dotted underline-offset-2" title="Edit">
              {label}
            </button>
          ) : (
            label
          )}
        </span>
      </td>
      {cols.map((c) => {
        const v = pick(c);
        const show = hideZero ? v !== 0 : true;
        // Direction OWNS the amounts, and since 2026-10-06 it is the only
        // thing color says here: green in, red out, and a MUTED GRAY for
        // an outflow that was saved rather than spent. Saving/debt rows
        // pass no tone, which is how they land in the last case.
        //
        // That gray supersedes the 2026-10-03 call of "white, not red".
        // Still not red — red is money gone and these rows are money
        // kept — but white put them at the same weight as the item
        // names beside them and louder than the bills, which is the
        // opposite of what the distinction is for. The phone has drawn
        // them in #9ca3af all along (T.dim), so this is also the two
        // clients agreeing: gray-400 IS #9ca3af. Light mode steps one
        // stop darker, because gray-400 on white is not readable.
        const colorClass = muted ? "text-gray-400"
          : tone === "income" ? "text-income"
          : tone === "expense" ? "text-expense"
          : "text-gray-500 dark:text-gray-400";
        return (
          <td key={c.key} className={`py-2 sm:py-1.5 px-3 text-right ${colorClass}`}>
            {show && v !== 0 ? money(v) : muted && v === 0 ? "$0.00" : ""}
          </td>
        );
      })}
    </tr>
  );
}

function TotalRow({ label, cols, pick, tone, net, fill, bold }) {
  const fillCls =
    fill === "income" ? "bg-green-50 dark:bg-green-950/30"
    : fill === "expense" ? "bg-red-50 dark:bg-red-950/30"
    : fill === "dark" ? "bg-gray-800 text-white dark:bg-gray-700" : "";
  // The same tints, flattened against the dark surface (#111827) at the 30%
  // they are drawn at, because the pinned cell has to be opaque.
  const stickyFill =
    fill === "income" ? "bg-green-50 dark:bg-[#0d1f22]"
    : fill === "expense" ? "bg-red-50 dark:bg-[#21141e]"
    : fill === "dark" ? "bg-gray-800 text-white dark:bg-gray-700"
    : "bg-white dark:bg-gray-900";
  return (
    <tr className={`border-t-2 border-gray-300 dark:border-gray-700 ${bold ? "font-bold" : "font-semibold"} ${fillCls}`}>
      <td className={`py-1.5 pr-3 whitespace-nowrap ${stickyFill} ${STICKY_COL}`}>{label}</td>
      {cols.map((c) => {
        const v = pick(c);
        const color = fill === "dark" ? "text-white"
          : net ? (v < 0 ? "text-expense" : "text-income")
          : tone === "income" ? "text-income" : tone === "expense" ? "text-expense" : "";
        return <td key={c.key} className={`py-1.5 px-3 text-right ${color}`}>{money(v)}</td>;
      })}
    </tr>
  );
}
