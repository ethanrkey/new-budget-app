// The phone's setup flow, tested without a renderer.
//
//   node tests/mobile-setup.test.mjs     (runs in `npm test`, so in CI)
//
// What the six screens MEAN lives in mobile/lib/setup.ts, and nearly
// all of what they CREATE is shared with the web and tested in
// tests/setup.test.mjs. So this file covers the seam: which step
// builds what, which steps gate and on what, and the question Phase 3
// turns on — should a new account be met with this at all.
//
// The Back button is the reason for most of it. The web's wizard
// commits each answer as it passes and can never go back; a phone flow
// that shows one question at a time has to, and a Back button creates
// one bug for free — passing a step twice adding its rules twice.
import { normalize } from "../src/engine/stateShape.ts";
import { applySetup, blankAccountRows } from "../src/engine/setup.ts";
import { updateAccountBalance, upsertItem } from "../src/engine/mutate.ts";
import {
  STEPS, blankSetupDraft, rulesForStep, canAdvance, accountRowErrors,
  setupAnswers, shouldRunSetup, scrollToReveal, stepsFor,
} from "../mobile/lib/setup.ts";
import {
  dismissedBy, withDismissalBy, withoutDismissalBy, DISMISSAL_CAP,
} from "../mobile/lib/dismissal.ts";
import { readFileSync } from "node:fs";
import { SETUP_COPY } from "../src/content/setup.ts";
import { SPENDING_COPY } from "../src/content/spending.ts";
import { LOG_BALANCE_TITLE } from "../src/content/logBalance.ts";
import { TOUR_STOPS } from "../src/content/tour.ts";

let failures = 0, checks = 0;
const show = (v) => JSON.stringify(v);
function eq(label, got, want) {
  checks++;
  const ok = show(got) === show(want);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got  ${show(got)}\n        want ${show(want)}`}`);
}
const is = (label, c) => eq(label, !!c, true);
const not = (label, c) => eq(label, !!c, false);

const TODAY = "2026-10-13";
const blank = normalize({});
const draft = () => blankSetupDraft(TODAY);

// ---- the questions, and their order ---------------------------------
eq("seven questions", [...STEPS],
  ["balance", "paycheck", "rent", "bills", "groceries", "accounts", "contributions"]);
// ...of which the last is conditional. A step listing nothing makes
// the flow look longer than it is, so it is not in the flow at all
// until the accounts step has produced something for it to ask about.
eq("the contributions step is absent with no accounts", stepsFor(draft()).length, 6);
{
  const d = { ...draft(), accounts: { ...blankAccountRows(), savings: [{ name: "Ally", amount: "8200" }] } };
  eq("...and present with one", stepsFor(d).length, 7);
  eq("...at the end, so adding an account never moves the step you are on",
    stepsFor(d)[6], "contributions");
}
// The ordering decisions, asserted rather than commented, because
// reordering the list is a one-line change that costs nothing visible.
//
// The balance is FIRST (2026-10-17): it is the one answer the forecast
// cannot be built without and the one question everybody can answer,
// and it is also the only step that cannot be passed — a gate arriving
// after four Skips reads as the flow changing its mind.
eq("the balance is the first question", STEPS[0], "balance");
eq("the balance comes before the accounts step", STEPS.indexOf("balance") < STEPS.indexOf("accounts"), true);
// Income is asked AFTER the balance and before everything else, so the
// one step that may not apply to somebody is never the one that greets
// them.
eq("income comes straight after the balance", STEPS[1], "paycheck");

// ---- the blank draft ------------------------------------------------
{
  const d = draft();
  eq("rent defaults to the 1st, not to today", d.rentDay, "1");
  eq("a bill's due day defaults to today, visibly", d.bills[0].day, "13");
  eq("one empty bill row", d.bills.length, 1);
  eq("and one empty row in each account group",
    Object.values(d.accounts).map((g) => g.length), [1, 1, 1]);
  eq("nothing is created from an untouched draft",
    STEPS.flatMap((s) => rulesForStep(s, d, TODAY)), []);
}

// ---- each step builds its own rule and nothing else ------------------
{
  const d = { ...draft(), payAmount: "2100", rentAmount: "1450", groceryAmount: "150" };
  eq("paycheck", rulesForStep("paycheck", d, TODAY).map((r) => r.name), ["Paycheck"]);
  // THE NAME IS THE ANSWER'S, not the step's. The draft arrives
  // holding "Paycheck" and anything typed over it reaches the rule —
  // which is the whole point of the field, for everyone whose money
  // is benefits, a pension or an invoice.
  eq("...and whatever it is called is what it is called",
    rulesForStep("paycheck", { ...d, payName: "Disability" }, TODAY).map((r) => r.name), ["Disability"]);
  eq("...while a name cleared to nothing falls back rather than vanishing",
    rulesForStep("paycheck", { ...d, payName: "   " }, TODAY).map((r) => r.name), ["Paycheck"]);
  eq("rent", rulesForStep("rent", d, TODAY).map((r) => r.name), ["Rent"]);
  eq("groceries", rulesForStep("groceries", d, TODAY).map((r) => r.name), ["Groceries"]);
  // The balance is the anchor, not a rule. Reading it off the draft at
  // the end is what lets Back change it.
  eq("the balance step builds no rule", rulesForStep("balance", { ...d, balance: "4000" }, TODAY), []);
  eq("the accounts step builds no rule", rulesForStep("accounts", d, TODAY), []);
}
{
  const d = { ...draft(), bills: [
    { name: "Spotify", amount: "11.99", day: "4" },
    { name: "Internet", amount: "70", day: "20" },
    { name: "", amount: "", day: "13" },
  ] };
  eq("every filled bill row becomes a rule",
    rulesForStep("bills", d, TODAY).map((r) => `${r.name}/${r.dayOfMonth}`), ["Spotify/4", "Internet/20"]);
}

// ---- which steps gate, and on what ----------------------------------
{
  const d = draft();
  for (const s of ["paycheck", "rent", "bills", "groceries"]) {
    is(`${s} can always be passed`, canAdvance(s, d));
  }
  not("the balance step cannot be passed empty", canAdvance("balance", d));
  is("...nor by junk", !canAdvance("balance", { ...d, balance: "abc" }));
  is("...but zero IS an answer", canAdvance("balance", { ...d, balance: "0" }));
  is("...and so is an overdraft", canAdvance("balance", { ...d, balance: "-40" }));
  is("an untouched accounts step finishes", canAdvance("accounts", d));
}
{
  // The bug a real user found: an amount with no name.
  const d = { ...draft(), accounts: { ...draft().accounts, savings: [{ name: "", amount: "8200" }] } };
  not("a half-filled account row blocks Finish", canAdvance("accounts", d));
  eq("...and the row says which half is missing", accountRowErrors(d), { "savings:0": "name" });

  const e = { ...draft(), accounts: { ...draft().accounts, debt: [{ name: "Car loan", amount: "" }] } };
  eq("the other half, too", accountRowErrors(e), { "debt:0": "amount" });

  // Only the started row is flagged; the two untouched groups are not.
  eq("untouched rows are not errors", Object.keys(accountRowErrors(draft())).length, 0);
}

// ---- the answers the flow hands to applySetup ------------------------
{
  const d = {
    ...draft(), payAmount: "2100", balance: "4000",
    accounts: { ...draft().accounts, savings: [{ name: "Ally", amount: "8200" }] },
  };
  const collected = [...rulesForStep("paycheck", d, TODAY)];
  const answers = setupAnswers(collected, d);
  eq("the rules collected are carried", answers.recurring.length, 1);
  eq("setup never creates one-offs", answers.oneoffs, []);
  eq("the anchor is read off the field", answers.checkInBalance, 4000);
  eq("and the finished account rows come with it", answers.accounts, [{ name: "Ally", amount: 8200, group: "savings" }]);

  const out = applySetup(blank, answers, TODAY);
  eq("which applySetup turns into a working account", out.recurring.length, 1);
  eq("the anchor lands", out.accounts[0].balance, 4000);
  eq("and only the named account survives", out.trackerCategories.map((c) => c.name), ["Ally"]);
}
{
  // Skipping everything but the balance is a legal run and must still
  // leave the one number the forecast is built from.
  const answers = setupAnswers([], { ...draft(), balance: "0" });
  eq("a skipped-through run still carries the balance", answers.checkInBalance, 0);
  eq("...and nothing else", [answers.recurring.length, answers.accounts.length], [0, 0]);
}

// ---- Phase 3: should the flow run at all? ----------------------------
{
  is("a brand-new account gets the flow", shouldRunSetup(blank, false));
  not("...but not once it has been put away on this device", shouldRunSetup(blank, true));

  // The web's own gate is account data, so setup done THERE counts here.
  const seen = { ...blank, settings: { ...blank.settings, hasSeenOnboarding: true } };
  not("an account that has already seen setup is not asked again", shouldRunSetup(seen, false));

  // Belt and braces for an account that predates the flag: asking a
  // real user to set up a budget they already have would be worse than
  // not asking a new one.
  const used = upsertItem(blank, {
    id: "r1", name: "Rent", amount: 1450, category: "bill",
    cadence: "monthly", dayOfMonth: 1, startDate: "2026-01-01",
  });
  not("an account with rules in it is never asked", shouldRunSetup(used, false));
  const anchored = updateAccountBalance(blank, "checking", 4000, TODAY);
  not("...nor one with a logged balance", shouldRunSetup(anchored, false));
}

// ---- and WHOSE device answer it is ----------------------------------
//
// THE BUG, from the owner's phone on 2026-10-17: two brand-new accounts
// (+kbtest23, +kbtest84) got neither setup nor the tour, because the
// account before them had finished setup and the dismissal was a bare
// device boolean. A phone cannot have done setup; an account can.
{
  const A = "user-a", B = "user-b";
  let setupPref = [];
  setupPref = withDismissalBy(setupPref, A);

  is("A finishing setup is remembered for A", dismissedBy(setupPref, A));
  not("THE BUG: a different account on the same phone is NOT dismissed",
    dismissedBy(setupPref, B));
  is("...so a brand-new B is still met with the flow",
    shouldRunSetup(blank, dismissedBy(setupPref, B)));
  not("...and A, who closed it, is not", shouldRunSetup(blank, dismissedBy(setupPref, A)));

  setupPref = withDismissalBy(setupPref, B);
  eq("both are remembered, and nobody is forgotten for the other", setupPref, [A, B]);
  eq("dismissing twice does not add a second entry",
    withDismissalBy(setupPref, A), [B, A]);

  // Wipe data clears THIS account's entry. Another account on the
  // phone did not ask to be shown setup again.
  const wiped = withoutDismissalBy(setupPref, A);
  eq("a wipe clears only the account that wiped", wiped, [B]);
  is("...so the wiped account meets the flow again", shouldRunSetup(blank, dismissedBy(wiped, A)));

  // The one preference that grows. A tester cycling through addresses
  // must not write an unbounded array to disk.
  let many = [];
  for (let i = 0; i < DISMISSAL_CAP + 5; i++) many = withDismissalBy(many, `u${i}`);
  eq("the list is capped", many.length, DISMISSAL_CAP);
  is("the newest is kept", dismissedBy(many, `u${DISMISSAL_CAP + 4}`));
  not("the oldest falls off", dismissedBy(many, "u0"));

  // An empty list is the state of a phone that has never run this.
  not("nobody is dismissed on a fresh phone", dismissedBy([], A));
}

// ---- the keyboard must not be allowed to hide a control ------------
{
  // Reported from a device: on the paycheck step the payday control
  // sits below the fold with the number pad up, and nothing says so —
  // "I tried to tap it, couldn't, then realized I had to scroll."
  const view = { offset: 0, height: 340 };   // what is left above the keypad

  eq("a field already in the window is left alone",
    scrollToReveal({ y: 100, height: 48 }, view), null);
  eq("...including one that ends exactly at the pad",
    scrollToReveal({ y: 276, height: 48 }, view), null);

  // 420 + 48 + 16 = 484 wanted; 484 - 340 = 144.
  eq("a field below the window is lifted by exactly what is hidden",
    scrollToReveal({ y: 420, height: 48 }, view), 144);
  // Only by what is hidden: its top never goes above the window's top.
  eq("...and never further than its own top",
    scrollToReveal({ y: 350, height: 900 }, view), 334);

  const scrolled = { offset: 300, height: 340 };
  eq("a field above the window is brought back down",
    scrollToReveal({ y: 120, height: 48 }, scrolled), 104);
  eq("the first field never scrolls to a negative offset",
    scrollToReveal({ y: 4, height: 48 }, scrolled), 0);

  // Before the scroll view has been laid out there is no answer to
  // give, and guessing one would jump the content on the first focus.
  eq("an unmeasured window does nothing",
    scrollToReveal({ y: 999, height: 48 }, { offset: 0, height: 0 }), null);
}

// ---- the words themselves (2026-10-19) ------------------------------
// WRITTEN OUT, NOT READ BACK. Every other check here asks what the
// flow DOES; these ask what it SAYS, and the only way for that to
// mean anything is for the sentence to be in the test as well as in
// the content file. Reading SETUP_COPY on both sides would pass
// whatever it was changed to. Every one was dictated by the owner.
console.log("\n== setup's words ==");
eq("the payday help is one sentence, about today",
  SETUP_COPY.paycheck.paydayHelp,
  "If you were paid today, select today.");
eq("...and the note about a second income is untouched beside it",
  SETUP_COPY.paycheck.note.mobile.startsWith("Have more than one income source"), true);
eq("the rent step says you can walk past it",
  SETUP_COPY.rent.sub.endsWith("Skip this if you don't have rent or mortgage payments."), true);
eq("...and its day field names the mortgage too",
  SETUP_COPY.rent.dayLabel,
  "What day of the month is your rent/mortgage payment due?");
eq("the bills step says what a monthly cost is, and gives the example last",
  SETUP_COPY.bills.sub,
  "Phone, internet, subscriptions, utilities \u2014 anything that is a monthly cost. "
  + "Set the day each one is due, and check 'This bill varies' for bills that change month to month (e.g. electric).");
eq("the contributions step asks what you want, not what you do",
  SETUP_COPY.contributions.title, "Want to put in money regularly?");
// NAMES THE THREE THINGS. "What else do you track?" is a question you
// can only answer if you already know what the step is for — the three
// words below the fold were doing the title's work. Pinned because the
// one-line edit that fixed it had nothing holding it in place.
eq("the accounts step names what it is asking for",
  SETUP_COPY.accounts.title,
  "What investments, savings accounts, and debts do you want to track?");

console.log("\n== the tour's words ==");
const stopFor = (tab) => TOUR_STOPS.find((t) => t.tab === tab);
eq("the Ledger card says what the forecast is built from",
  stopFor("ledger").body.includes(
    "It's built from the planned transactions you've entered, so you can see a shortfall weeks before you reach it."),
  true);
eq("...and keeps the rest of what it said",
  stopFor("ledger").body.endsWith("The forecast is only as accurate as what's in it."), true);
eq("the Budget card", stopFor("budget").body,
  "Monthly income and outflow. These are the same transactions/numbers from the Ledger. "
  + "View where all of your money is going each month.");
eq("the Spending card", stopFor("spending").body,
  "For bills that move \u2014 groceries, electric \u2014 log what you actually spent and this is "
  + "where you can compare what you had planned on spending vs what actually was spent.");
// THE DASHBOARD CARD, which nothing held. "on one screen" went out on
// the owner's edit and could have come back on any rewrite of this
// file; so could the sentence that says the numbers are logged rather
// than projected, which is the one claim on the card that is about
// trust rather than about layout.
eq("the Dashboard card", stopFor("dashboard").body,
  "Everything you have and everything you owe: checking, savings, investments, and debt. "
  + "Nothing here is projected \u2014 it's what's true today, built only from balances you've logged. "
  + "Log them again whenever and over time the Dashboard screen will show you how these balances "
  + "have been trending.");

console.log("\n== the spending caption, which both clients read ==");
// One claim about what the panel IS. It used to be three, two of them
// about what it is not, and it was written out twice — so the owner's
// replacement had to land in two files and nothing checked either.
eq("the caption says what the panel shows, not what it leaves out",
  SPENDING_COPY.caption("Oct 1", "Oct 31"),
  "Projected spending based on the transactions you've entered from Oct 1 \u2013 Oct 31.");
not("...and makes no claim about what is excluded",
  /not what you've logged|Income is excluded/.test(SPENDING_COPY.caption("a", "b")));

console.log("\n== the balance sheet names its account ==");
// "Log a balance" says what the sheet does and not what it is about,
// over a form that could belong to any of five cards. Both clients
// read this one function so that the question is asked once.
eq("the title carries the account's name", LOG_BALANCE_TITLE("Vanguard"),
  "Log the current balance of Vanguard");
is("...and the phone's sheet uses it rather than a literal",
  readFileSync(new URL("../mobile/app/(tabs)/dashboard.tsx", import.meta.url), "utf8")
    .includes("title={LOG_BALANCE_TITLE("));

// A SUITE THAT RUNS NO CHECKS EXITS 0, and that is not hypothetical: a
// bad edit truncated tests/signin.test.mjs to its header on 2026-10-14
// and `npm test` stayed green through the whole run. The floor is
// deliberately far below any real count — it is here to catch a file
// that has been emptied, not to track how many checks it should have.
if (checks < 10) {
  console.log(`FAIL  this suite ran only ${checks} checks — truncated, or short-circuited before the end`);
  failures++;
}

console.log(failures === 0 ? `\nALL PASS (${checks} checks)` : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
