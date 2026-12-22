# PROJECT_SPEC — Key Budget (repo: new-budget-app)

**This document must always match the code.** Any change that makes it wrong is
updated in the same commit (see *Maintenance rules*). Last full rewrite:
2026-09-13, from the code as it exists at that commit.

## 1. What this is

A personal cash-flow forecaster with a reality check. You describe your money
as **rules** (a paycheck every two weeks, rent on the 2nd, $500 to a Roth on
the 5th) plus **one-offs**, and the app projects your checking balance day by
day and month by month. Separately, you **log what's actually true** — your
verified checking balance, what's really in each savings/investment account,
what you really owe on each loan, what a variable bill really cost — and the
app shows how reality compares to the projection.

Two layers, deliberately kept apart:

| Layer | Tabs | Source of truth |
|---|---|---|
| **Forecast** | Ledger, Budget | rules + one-offs, computed from one event list |
| **Reality** | Dashboard, Spending | numbers you logged yourself |

Ledger and Budget never disagree because both are derived from the same event
list. The Dashboard never *projects* checking; it shows the verified balance.
The Ledger owns projection.

### Principle 1 — one point of entry

> **Reality enters the forecast at exactly one point — the verified account
> balance and its as-of date — and nowhere else.**

This replaces the older, softer statement that forecast and reality "are
separate" (rewritten 2026-10-02). The 2026-09-24 audit proposed the change
and the argument for it is the reason it is worth having: *separate* is a
judgment call, and judgment calls get re-litigated every time someone wants
an exception. *Exactly one point* is a pass/fail test. For any write, ask
one question — **does this take something observed and let it change the
projection?** If yes, it is a violation unless it is the verified balance
and its date. There is no third answer and nothing to argue about.

**Why that one exception is sanctioned.** A forecast has to start from
something true. Rules alone give you deltas; without an anchor there is
nothing to add them to, and a projection from an invented starting figure
is worse than no projection. So the verified balance is load-bearing, and
it is allowed in on terms that keep it honest: the user supplies both the
number and the date they checked it, deliberately, through one modal. The
date is half the exception, not a detail — an observation with no date
cannot be placed in time, so it cannot legitimately anchor anything.
`buildEvents` then drops every event before `balanceAsOf`, because those
are already inside the number.

**What the test catches.** Each of these was argued about before the
principle made it mechanical:

- Logged monthly actuals used to write back into the projection — an
  observation changing the forecast. Removed 2026-09-19.
- A CSV import adopted the balance from the file and stamped it onto
  whatever as-of date was current — an observation, undated, changing the
  anchor. Removed 2026-10-02; it was also the cause of duplicate snapshot
  history.
- Mark-a-bill-paid wrote `paidOverrides` from the observation "I already
  paid this" and zeroed the event in the forecast. A violation on its face,
  and redundant besides: a paid bill is already inside the verified balance,
  and `buildEvents` drops everything before `balanceAsOf`. Deleted
  2026-10-02 (migration 8) rather than demoted — see the decision log.

The second principle — **each section is one thing** — stands as written in
§7: a tab answers one question, and a control that belongs to a different
question belongs on a different surface.

## 1a. Name, icon, PWA

The app is **Key Budget**, and the header says so, in the icon's own brass.
`#eebb4d` is the gold in `favicon.svg` and is 10:1 on the dark surface but
**1.70:1 on the light one** — unreadable — so light mode takes the same hue
(42°) stepped down to 30% lightness, `#8e670b`, 4.91:1 on gray-50. Two steps
of one hue, exactly like the category palette. `index.html` carries the title, description, the
favicon set and the iOS home-screen icons; `public/manifest.webmanifest` makes
it installable (`display: standalone`, so a home-screen launch has no browser
chrome).

**`start_url` and `scope` are `/app`, and `id` stays `/`.** Once the root
became a marketing page, a home-screen launch opened it instead of the app.
`id` must NOT be changed to match: it is the install identity, and changing
it makes this a different app to the browser, orphaning every existing
install. The manifest alone is also not enough — **iOS only honors
`start_url` from 16.4, and before that Add to Home Screen bookmarks whatever
page you were on**, so an install made from the landing page launches there
for ever, as does any install created before this shipped. `main.jsx`
therefore also redirects `/` to `/app` when
`matchMedia("(display-mode: standalone)")` matches, which costs one media
query and fixes the stale installs the manifest cannot reach. Icons are generated, not hand-drawn — a horizontal brass key (🔑-shaped: bow
left, shaft right, teeth under the tip) on gray-900 (`#111827`), sized to about
68% of the tile so it has real padding. Full-bleed for iOS (which masks the
corners itself and fills any transparency with black), rounded for the browser
tab. The small sizes use a ONE-tooth key in flat gold because at 16px two teeth
merge into a single blob and a gradient just muddies; ring and shaft are
identical across both builds so it stays one key. **The mark is FLAT gold
(`#eebb4d`) — build 5's artwork, restored 2026-10-15 after builds 6-8 tried a
metallic gradient and then fillets on its concave junctions.** **The phone
ships it as a FLAT PNG** — `expo.icon`, no `ios.icon` — which is how build 5
shipped it; builds 6 to 9 shipped an Icon Composer `.icon` so iOS 26 would add
its own glass, and the system RE-RENDERS a layered icon, which came off a real
phone faceted: the ring reading as an octagon with shaded edges. Build 9 settled
it by shipping build 5's geometry exactly and still looking wrong. The shape is
what wants redrawing (backlog 18b), and until then the icon does not change
again — `scripts/make_app_icon.mjs` compares the render pixel for pixel against
`scripts/fixtures/build5-appicon-120.png`, lifted out of build 5's own IPA, and
asserts app.json's two icon keys. If a gradient is ever tried again it must use
`gradientUnits="userSpaceOnUse"` — the shaft and teeth are straight lines with
zero-height/width bounding boxes, and a default objectBoundingBox gradient is
degenerate on those, so they silently do not paint at all. `theme-color` is
declared per color-scheme so the status bar matches whichever theme that device
is on. To regenerate the icons, render `public/favicon.svg`'s geometry at each
size (the last pass used headless Chrome).

## 1b. Public pages and routing

Three URLs, one bundle, **no router dependency** — the app has exactly three
paths and none of them nest, so `main.jsx` switches on `location.pathname`.
react-router would be a dependency, a provider and a rendering model bought
for one `if`. Unknown paths fall through to the app, because the only way to
reach one is a stale link to a tab. `vercel.json` rewrites everything that
is not a file or an asset to `index.html`, so these resolve on a hard load
and not only on client navigation.

| Path | What |
|---|---|
| `/` | Landing page. Fixture-data screenshots, never real finances. |
| `/privacy` | Privacy policy, the user's copy verbatim. |
| `/app` | The app. |

**`auth.js` redirects to `/app`, not to `window.location.origin`** — that
origin is now a marketing page, and a user who just signed in would land on
a Try button.

**The privacy page makes claims the code has to keep true.** "If you delete
your account, your data is deleted with it" is account deletion, which
shipped BEFORE this page did, deliberately: a privacy page claiming a
feature that does not exist is the worst kind of wrong. "No analytics, no
tracking, no third-party services" is a constraint on what may be added
later, not a description of today only. The copy is verbatim and stays
that way — paraphrasing a privacy policy is how a claim quietly stops
being true, and "I have the capability to read users' self-entered data"
is a deliberate admission that follows from choosing recoverability over
end-to-end encryption.

## 2. Status

Live, single-user-per-account, deployed on Vercel from `main`. Actively
developed. Goal: a full web app plus a connected iOS app sharing the same
engine (which is why the engine is pure JS with no UI or backend imports).

**Scope, settled 2026-10-09.** Four answers that had been assumed rather
than stated, and each one closes off work:

- **iOS only. Android never matters.** The `android` block in
  `mobile/app.json` is template residue, not a plan.
- **No monetization now, and never ads.** Nothing in the data model or
  the UI is to be shaped around a future ad slot or a tracking need, and
  the privacy copy can keep saying what it says.
- **The App Store is the goal**, which makes the submission blockers real
  deadlines rather than tidiness.
- **Built so that someone who is not the author finds it useful**, with
  the door left open if it ever gains traction. This is the one with
  teeth: it promotes the copy pass and the parity audit from polish to
  requirements, it makes cold onboarding a feature rather than a
  convenience, and it means any place the app quietly assumes it is being
  used by its author is a defect. It is NOT a license to build
  multi-tenant machinery nobody has asked for.

## 3. Architecture

```
src/
  engine/          pure functions, no React, no Supabase — the future iOS app reuses these
  components/      React UI (Tailwind v3, dark mode via the `dark` class)
  storage.js       the ONLY backend touchpoint (Supabase load/save, debounced)
  auth.js          Supabase auth helpers (Google OAuth, magic link, session)
  supabase.js      client from VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
  theme.js         per-device light/dark (localStorage; never synced)
  downloadFile.js  browser download trigger shared by export + restore
  App.jsx          state owner: loads once per user, autosaves on change, wires handlers
tests/engine.test.mjs   the engine harness (see §8)
scripts/                migration, verification, the palette gate, the screenshots
mobile/                 the Expo client; imports src/engine directly, never a copy
supabase/entities.sql   the one table + RLS policies (schema.sql is the retired one)
```

**JavaScript / TypeScript boundary.** `src/engine` is **fully TypeScript**
(all 13 modules, completed 2026-09-25); `src/components` stays JSX and is not
scheduled to convert. That split is deliberate: the engine holds the
money math and is about to have a SECOND consumer (the Expo client), so its
exported surface is a contract between two codebases rather than an internal
detail — that is where a type is worth its keystrokes. Components are cosmetic
by comparison and typing them would be ceremony.

Mechanics, because they are load-bearing and non-obvious:
- `tsconfig.json` is type-checking only (`noEmit`). Vite transpiles for the
  browser; Node 24 strips types for the test harness. `npm run typecheck` runs
  `tsc --noEmit` and CI runs it between lint and test.
- **Intra-engine imports carry an explicit `.ts` extension**, and so do
  imports of engine files from components and tests. Plain Node does no
  TypeScript-style resolution, so `./model.js` would simply not exist once
  `model.ts` is the file; the explicit extension is the one specifier that
  resolves identically under Vite, `tsc` (`allowImportingTsExtensions`) and
  Node's stripper.
- CI runs Node 24. Node 20 cannot strip types and the harness would not start.
- `allowJs` + `checkJs: false` while the migration is in flight: converted and
  unconverted files import each other freely, and only the `.ts` ones are
  checked.

**Engine / UI separation.** Everything with a number in it lives in
`src/engine/*` as pure functions of `(state, …)`. Components only render and
call mutators. This is what makes the harness possible (plain Node, no DOM)
and what will make an iOS client possible without a rewrite.

**Single state object.** All user data is one JSON blob per user. `App.jsx`
holds it in React state; every mutation is a pure function in
`engine/mutate.js` returning a new state; a debounced effect saves it.

## 4. Data model (the `state` blob)

```js
{
  settings: {
    budgetHorizon: "YYYY-MM-DD",       // Budget projects through this month
    ledgerHorizon: "YYYY-MM-DD",       // Ledger projects through this date
    theme: "light" | "dark",           // ACCOUNT default; each device overrides in localStorage (theme.js)
    visibleTrackerCategoryIds: [id],   // which savings/debt columns the Ledger shows
    tabOrder: ["dashboard", ...],      // user's tab order; sanitizeTabOrder() repairs it on load
    hasSeenOnboarding: boolean,        // welcome wizard shown once per account
  },
  accounts: [                          // exactly ONE today (kind "checking"); a list so more is additive
    { id: "checking", name, kind: "checking", balance, balanceAsOf: "YYYY-MM-DD", order }
  ],
  recurring: [ { id, name, amount, category, cadence, dayOfMonth, startDate, endDate|null,
                 order, accountId, color|null, variable? } ],
  oneoffs:   [ { id, name, amount, category, date, order, accountId, color|null } ],
  trackerCategories: [                             // the user's own savings / investment / debt buckets
    { id, name, color /* palette index */, order, kind: "asset" | "debt",
      // debt-kind only — a debt category IS a loan:
      originalPrincipal?, interestRate? /* APR % */, interestStartDate? }
  ],
  balanceSnapshots: { [categoryId]: [ { id, date, amount } ] },  // logged balances (assets) / logged outstanding (loans)
  contributionLog:  { [categoryId]: [ { id, date, amount, source, externalId? } ] }, // what you ACTUALLY put in
  accountSnapshots: { [accountId]:  [ { id, date, amount } ] },  // one per confirmed checking-balance update
  monthlyActuals:   { [itemId]: { "YYYY-MM": amount } },         // real total for a variable bill/payment that month
  overrides:        { [ruleId]: { "YYYY-MM-DD": amount } },      // ONE occurrence's amount — forecast data, see §7
}
```

**Categories.** `income`, `bill`, `oneoff` are fixed. Any other `category`
value on an item is a `trackerCategories` id. An item's category decides its
direction (income in; everything else out) and where the Budget files it.

**Accounts.** `accounts[0]` is the checking account everything anchors to
(`primaryAccount(state)` in `model.js`). Its `balance` is the last balance you
*verified* against the bank and `balanceAsOf` is when. Events dated before
`balanceAsOf` are already inside that number and are dropped
(`generate.js buildEvents`). Transactions carry `accountId` (stamped
automatically; no picker until there is more than one account).

**A loan is a debt-kind category.** It carries its terms; its outstanding
balance is a logged snapshot; a *payment* is any transaction tagged to it —
one-off, recurring, or both. Setting up a loan never creates a transaction.

**Every logged value is editable and deletable** (snapshots, monthly actuals,
balance updates). Nothing is append-only.

## 5. Storage, auth, security

- **Supabase Postgres**, one table
  `budget_entities (user_id uuid → auth.users, kind text, entity_id text,
  data jsonb, version int, schema_version int, deleted_at timestamptz,
  updated_at timestamptz)`, primary key `(user_id, kind, entity_id)`. One
  row per rule, one-off, category, logged balance or contribution — see §10
  for why, and for the migration off the single-document table.
  `budget_states` (one `jsonb` document per user) was the model until
  2026-10-03 and is **frozen**, not dropped: `supabase/schema.sql` still
  describes it so the migration history reads, and nothing writes to it.
  RLS enabled on `budget_entities`; select/insert/update policies are
  `auth.uid() = user_id`. There is deliberately NO delete policy — the
  client never removes a row, it writes a tombstone (`deleted_at`), so
  delete is denied fail-closed. `supabase/entities.sql` carries the
  reasoning and the verification queries.

  **Adversarial audit, 2026-10-02 against `budget_states`, re-run against
  `budget_entities` on 2026-10-03** (three policies, exactly as specified —
  select, insert, update, no extras). The repo is public and the anon key
  ships in the client, so RLS is the entire security model and a policy gap
  is a full breach. Run against the live project, not the file:

  | Probe | Result |
  |---|---|
  | anon `select *` | `[]`, `content-range: */0` |
  | anon `insert` | **42501, "new row violates row-level security policy"** |
  | anon `update` where `user_id not.is.null`, `return=representation` | `[]` — zero rows changed |
  | anon `delete` where `user_id not.is.null`, `return=representation` | `[]` — zero rows deleted |
  | tables exposed in the anon OpenAPI root | none |
  | anonymous sign-in | disabled (`anonymous_provider_disabled`) |

  The insert rejection is the one that proves **RLS is actually ON**: with
  RLS off that insert succeeds. An empty select alone would not have, since
  an empty table looks the same. Note that PostgREST answers 200/204 for an
  update/delete that matched nothing, so the success codes mean nothing on
  their own — `return=representation` is what distinguishes "denied" from
  "done", and both came back empty.

  **The policy list is the authoritative check, not the probes.** Black-box
  probing cannot be sufficient on its own, and the row above is why:
  PostgREST answers 200/204 for an update or delete that matched nothing, so
  a denied write and a successful one are indistinguishable by status code.
  Worse, probing as anon can never rule out an EXTRA permissive policy
  scoped to authenticated — policies are OR'd, so a single `using (true)`
  would open the whole table while every anon probe still came back clean.
  Only enumerating `pg_policy` settles it.

  Enumerated directly against `pg_policy` on 2026-10-02: exactly three
  rows — select (`r`), insert (`a`), update (`w`) — no extras, no `true`,
  every `using`/`with check` expression `auth.uid() = user_id`. That closes
  the cross-account question without needing a second account's JWT: with
  RLS proven on and no policy granting more than one's own row, there is no
  expression under which user B's `auth.uid()` matches user A's `user_id`.
  Re-run that query after ANY change to the table's policies.

  **Secondary finding:** that failing confirmation email means magic-link
  login — documented here as the fallback when Google OAuth is unavailable —
  is also down. It is an availability risk, not a security one.
- **Auth:** Google OAuth and magic link, `persistSession` + `autoRefreshToken`.
  `redirectTo` is `${window.location.origin}/app`, NOT the origin: since
  2026-10-02 the origin is the public landing page, and someone who had just
  signed in would land on a marketing page with a Try button.
- **Every write is conditional on the version we loaded, PER ROW.** Each
  entity carries its own `version` counter, and an update is
  `.eq("version", <the one we hold>)` — never an upsert, because an upsert
  cannot say "only if unchanged". A device holding a stale copy of that one
  entity matches zero rows and is told `conflict`; a device editing a
  DIFFERENT entity does not conflict at all, which is the whole reason the
  storage model changed. Conflicts are never retried: this device's copy IS
  the stale one.

  The plan — which rows, which guard, in which order, when to stop — is
  computed by `engine/entityStore.ts planWrite()`, pure and shared, because
  the web and the phone drifting apart on write ordering would be a
  data-loss bug that only reproduced on one device. **Upserts go before
  tombstones** and the caller aborts on the first refusal, so a conflict
  part-way stops before anything is REMOVED. An insert that hits 23505 must
  try to REVIVE before calling it a conflict: a tombstoned row still
  occupies the primary key (see the decision log).

  The whole-account sync token is still a single opaque `updated_at`, the
  max over ALL rows including tombstones, and both places that compute it
  call the same function. Versions are compared as opaque tokens, never
  ordered, so clock skew between devices cannot be misread
  (`engine/syncGuard.ts isStale`).
- **Account deletion: 7-day soft delete, then a hard delete.** A request is
  a row in `account_deletions`; the purge is `purge_due_accounts()`,
  SECURITY DEFINER, which deletes the `auth.users` row — everything else
  cascades from it, so there is one statement and no way to half-delete
  someone. Two triggers for it, because either alone has a hole: pg_cron
  daily (the only thing that purges an account whose owner never returns,
  which is most of them), and a call at sign-in from `storage.js` (so the
  purge still happens if cron is unavailable — but it cannot be the only
  mechanism, for the reason just given).

  **The DELETE policy went on `account_deletions`, not on
  `budget_entities`,** and that is the warning in `schema.sql` being heeded
  rather than ignored. The client never deletes an entity row: requesting
  is an INSERT, canceling is a DELETE *of the request*, and the purge
  cannot run as the user at all, since removing an `auth.users` row needs
  privileges no client has. Granting DELETE on `budget_entities` would
  widen the only thing standing between a public anon key and everyone's
  financial history, to enable nothing. There is also deliberately no
  UPDATE policy on `account_deletions`: it would let a client push its own
  purge date back for ever, which is a deletion that never happens wearing
  the costume of one that does.

  **An Apple gap, recorded 2026-10-11 before it can be forgotten.** When
  Sign in with Apple ships, deletion acquires a second obligation:
  revoking the user's Apple tokens. The purge deletes the `auth.users`
  row, which removes OUR record and leaves Apple's grant in place —
  Apple requires the revoke call, and it needs the `.p8` signing key, so
  it belongs in `purge_due_accounts()` or an edge function beside it,
  never in a client. Nothing here is wrong today, because nothing signs
  in with Apple yet. It becomes wrong the day something does.

  **No email confirmation.** Written 2026-10-02 because the project's SMTP
  was down and a confirmation that silently never arrives is worse than
  none — it would look like deletion failed while the request sat
  unconfirmed. **That reason expired on 2026-10-03**, when custom SMTP
  (Resend) started delivering; it was never revisited because nothing
  prompted a reread. The behavior has NOT changed and is not changed here:
  in-app only, type DELETE, and the copy enumerates what goes, to the same
  standard as Wipe Data. What changed is its standing — an email step is
  now a decision nobody has made rather than a constraint, and it is
  genuinely arguable in both directions (a second channel is real
  protection against a hijacked session; it is also a new way for the most
  destructive action in the app to stall silently). Left open deliberately
  rather than settled in passing.
- **A save that does not land says so.** `SyncNotice` has a third kind,
  `error`: a write that fails for any reason other than a conflict used to
  be `console.error` only, so the app went on looking normal while nothing
  it did reached the server — the worst shape a failure can take, because
  the user keeps working. It clears itself on the next successful save and
  offers a reload. This matters most during the storage migration, when an
  out-of-date tab is EXPECTED to be refused, but a silent save failure was
  never acceptable in any phase.
- **Nothing in memory is discarded without a recovery copy first.**
  `stashRecoveryCopy()` writes the about-to-be-replaced state to
  `localStorage["budget-app-recovery-v1"]` in a self-describing envelope
  before any server copy is adopted — on a conflict and on a focus refresh
  alike. `SyncNotice` then says what happened and offers the copy as a
  download in the same JSON shape Import → Restore accepts. `readRecoveryCopy`
  validates through `isPlausibleBackup` so a corrupt entry is never handed
  back as the user's data.
- **Staleness self-corrects on return.** On `visibilitychange`/`focus` the app
  re-reads just `updated_at`; if it moved, it adopts the server copy (after
  stashing). Skipped while one of our own debounced writes is still pending,
  which would otherwise discard that edit. There is still no push-based sync —
  an open tab learns nothing until it is focused (see roadmap).
- **Load-then-save discipline (a real incident drove this):** `loadState`
  THROWS on any query error and never fabricates state; `App.jsx` shows a
  dead-end error screen and the autosave effect cannot run until a load
  succeeds. "No rows at all" — confirmed by a successful query returning an
  empty set, never inferred from an error — is the only case that yields a
  blank state. `saveState` is debounced 500 ms and keyed on the user id, not
  the session object (token refreshes must not reload/clobber).
- The anon (publishable) key is in the deployed bundle by design; RLS is the
  boundary. No secrets are in git (history swept 2026-09-13).
- Financial CSVs are gitignored (`*.csv`). Never commit user data.

### Signing out ends THIS device's session, and nothing else

**ROOT CAUSE OF "the web signs me out every so often and iOS doesn't",
found 2026-10-17 in the Supabase auth log:**

```
400: Invalid Refresh Token: Refresh Token Not Found
error_code refresh_token_not_found — 19:01:22Z, and twice more that afternoon
```

`supabase.auth.signOut()` takes an options object whose default is
`{ scope: 'global' }`, and global means every session this user has, on
every device. auth-js warns about it in a comment above its own
signature. All three call sites — `src/auth.js`, the phone's Settings
and its StateProvider error screen — called it with no argument.

So an afternoon of signing out on the phone to test other accounts was
an afternoon of silently revoking the refresh token the browser was
holding. The browser noticed on its NEXT refresh, up to an hour later,
with no connection to anything the person had just done — which is
exactly why it read as random, and why it never happened on iOS: the
phone was always the one doing the signing out.

**THE THREE WRONG SUSPECTS**, all ruled out by reading code over two
batches, and worth keeping because the shape of the mistake is the
lesson. Two tabs refreshing at once (auth-js 2.115 serializes through
`navigator.locks`); a code path signing out on a network error (there
is none — the only `signOut()` is the button); Safari's seven-day cap
on script-written localStorage, which fit "web only" so neatly that it
survived as the leading theory for a batch. Every one of them was a
theory about the BROWSER, because the symptom was in the browser. The
cause was a call on the other device.

`SIGN_OUT_SCOPE` in `src/shared/signOutScope.ts` is the one place that
says it, imported by all three. A constant rather than a literal per
call site because there is no way to notice this by reading: a call
with no argument looks finished, and what it does wrong happens
somewhere else an hour later.

**The "Your session ended and you were signed out" notice stays.** It
was built in the previous batch for this bug and would not have fired
for it — `takeInvoluntarySignOut` only marks a sign-out nobody asked
for on THIS client, and these were asked for, on the phone. It is
still the right thing to show for a genuine expiry, and it is now the
thing that will say so if this ever happens again for a different
reason.

`scripts/drive_signout.mjs` presses the real button in a real browser
and reads `scope=local` off the outgoing `/auth/v1/logout` request —
asserting the WIRE rather than the argument, because the argument is
what was missing and a test of it would have been written against the
same misunderstanding. It was proved to fail first: with the default
restored, the request goes out `scope=global`.

### What the phone keeps on the device, and where (audited 2026-10-16)

Three things, and only three. Asked for on build 11's device pass,
before this is on anyone else's phone for real.

1. **The Supabase session — IN THE KEYCHAIN since build 12.** It was
   in AsyncStorage in plain text, behind a comment of ours saying the
   move was "worth doing before this is on anyone else's phone". A
   session is not budget data; it is the CREDENTIAL that reaches the
   budget data on the server, and it refreshes itself, so one copy
   taken off a device keeps working. That is why it went first.

   `mobile/lib/secureStorage.ts` is a supabase-js storage adapter that
   splits the value across several Keychain items, because
   expo-secure-store documents a 2048-byte limit per value and a
   session is several kilobytes. **Not** Supabase's own
   "LargeSecureStore" pattern (AES-encrypt the session, ciphertext in
   AsyncStorage, key in the Keychain): chunking keeps the secret
   itself in the Keychain, and costs no cipher and no CSPRNG
   polyfill. `mobile/lib/chunks.ts` holds the arithmetic, separately,
   so it can be tested in plain node — **600 UTF-16 code units can
   never exceed 2048 UTF-8 bytes**, because the worst case is 3 bytes
   per code unit (a 4-byte code point costs two units to reach), and
   600 x 3 = 1800. Measured worst chunk in the suite: 1800 bytes.

   `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. After-first-unlock because
   `autoRefreshToken` can fire with the screen off and a refresh that
   cannot read the session signs somebody out for no visible reason;
   this-device-only so the credential is never carried to a new phone
   by an encrypted backup or iCloud Keychain. **Restoring to a new
   device therefore means signing in again**, which is correct for a
   credential and is a thing to say rather than discover.

   **The migration is in `getItem`.** Every installed build has its
   session in AsyncStorage under the same key; the first read after
   the update finds nothing in the Keychain, falls back, moves it,
   and hands it over. No launch step, no migration flag. The
   AsyncStorage copy is deleted only after the Keychain write
   resolves — a crash in between leaves two copies, which the next
   read collapses; the other order loses the session.

2. **The recovery stash (`budget-app-stash-v1`, AsyncStorage) — STAYS,
   and this is the deliberate part.** It holds a FULL `BudgetState`:
   every balance, every rule, every account name. It is the most
   financial thing on the device and it is not moving, for two
   reasons. It is written before EVERY commit and awaited before the
   optimistic apply (see `lib/stash.ts`), so chunking it into the
   Keychain would put dozens of Keychain writes on the critical path
   of every edit. And its life is already bounded: cleared on a
   successful save, on dismissing the failure notice, and on
   discarding it at relaunch — the only way it persists is an
   unresolved failed write. On iOS it sits in the app sandbox under
   the default data protection, which is the disk-level encryption
   this project settled on (E2E was ruled out). **If that trade ever
   stops looking right, the cheaper half is to stash a DIFF rather
   than the whole state.**

3. **Device preferences (`budget-app-prefs-v1`, AsyncStorage) — three
   booleans and two lists of user ids.** Two panels collapsed, whether
   the last Apple sign-in failed to file its token, and — since
   2026-10-17 — WHO on this phone has put the new-account guide away
   and who has closed the setup wizard. Nothing financial. The user
   ids are the only identifying thing here and they are opaque
   Supabase uuids, already on the device in the session.

   **THE TWO LISTS WERE BOOLEANS AND THAT WAS A BUG** — the first
   account to finish setup on a phone turned the flow off for every
   account after it. A device flag answering an account question says
   "this phone has done setup", which is not a thing a phone can do.
   The rule for anything added here: WHO SEES WHICH FLOW IS AN
   ACCOUNT QUESTION (`hasSeenOnboarding`, `hasSeenTour`,
   `isNewAccount`, all synced settings); a device copy exists only for
   the offline case and is keyed by the account. See
   `mobile/lib/dismissal.ts`.

   There is **no on-device cache of the budget itself**: `loadState`
   reads Supabase on every launch and the phone is read-only offline.

## 5a. Live configuration that is not in this repo

Settings that live in a dashboard, that no test can read, and that the
code silently depends on. Each one here has already broken something or
answered a question that was open. **When one of these changes, it is
written here in the same sitting** — there is no other record of it.

**Supabase -> Authentication**

- **Email OTP Length: 6.** Was **8** until 2026-10-10. The phone's
  `CODE_LENGTH` is 6, its field caps entry at 6 and `normalizeCode`
  slices to 6, so with the dashboard at 8 every real code was truncated
  into a wrong one. Sign-in would have failed for everybody with "that
  code is wrong or has expired" as the only clue, while the code in the
  email was perfectly correct. The two numbers must agree and nothing in
  the repo can check it.
- **The "Confirm signup" template carries the code too**, added
  2026-10-11. This one is easy to miss and it broke exactly the people
  it matters most for: **Supabase uses Confirm signup, not Magic Link,
  for an address it has never seen**, so a first-time user got an email
  with a link and no code while every existing user got both. A phone
  that only takes a typed code had nothing to type. Both templates now
  carry `{{ .Token }}`.
- **Magic Link template carries BOTH** `{{ .ConfirmationURL }}` and
  "Or enter this code in the app: `{{ .Token }}`". **This settles the
  open question**: the two coexist in one template, so the web keeps its
  clickable link and the phone gets a typed code from the same send. The
  docs were not clear on it — the `signInWithOtp` reference says the
  presence of `{{ .Token }}` sends a code "instead" — and the answer came
  from a real send that arrived and signed in on the device, 2026-10-10.
- **Providers enabled: google, email, apple** — confirmed in the
  dashboard by the owner 2026-10-30. This line said `apple` was off
  until then, two weeks after Sign in with Apple shipped (10-13); it
  was true when written and nobody came back to it. **Email OTP length
  is 6**, also confirmed 10-30, which is the number `CODE_LENGTH` and
  `normalizeCode` assume (see the 8-digit note above).
- `mailer_autoconfirm` is false.

**EAS (`@ethankey/key-budget`, project `b1d6b66c-…`)**

- **`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are
  EAS project environment variables**, set in production, preview and
  development, visibility plaintext. They are NOT read from
  `mobile/.env` in a cloud build: `.env` is gitignored and EAS uploads
  what git tracks, so the first build shipped with no backend at all and
  threw `supabaseUrl is required` before its first frame. Plaintext is
  the honest visibility for a value inlined into a bundle anyone can
  unzip; the anon key is public by design and the service role key is
  not involved.
- The `simulator` profile pins `environment: preview`, so which set a
  build reads is a decision rather than a default. Every build log
  states which environment it loaded — worth reading.
- **`ITSAppUsesNonExemptEncryption: false`** is declared in `app.json`.
  The app's only cryptography is HTTPS, which is exempt, and declaring
  it is what stops App Store Connect asking at every upload.

**Resend**

- **Custom SMTP, sending domain `keybudget.app`, Verified** since
  2026-10-03. This is what makes mail reach anyone: Supabase's built-in
  service refuses every address outside the project team, at two per
  hour. Without it there is no sign-in for a tester and no password
  reset for anybody.
- One bu.edu bounce, cause identified as BU's own receiving rules. The
  consequence to watch is the suppression list, because a suppressed
  address receives nothing ever again and says so nowhere.

**Google Cloud (project `budget-app`, number 225819918731)**

- The project and its **Web** OAuth client predate the phone — Google
  sign-in has worked on the web since September, and the web client and
  its secret were already in Supabase. Nothing about the iOS work
  changes them.
- **New iOS OAuth client** for bundle id `app.keybudget`, added
  2026-10-11. Its client ID is in `mobile/lib/google.ts` and its
  reversed form is the `iosUrlScheme` in the Google Sign-In config
  plugin. A client ID is public by nature; there is no iOS client
  secret.
- Supabase -> Providers -> Google now lists **both** client IDs,
  comma-separated. That is what lets Supabase accept a token whose
  audience is the iOS client.
- **The consent screen is PUBLISHED (In production)** as of 2026-10-11.
  It had been in Testing, which silently limited web Google sign-in to
  the test-user list — a real defect for anyone else, invisible to the
  author. Branding is filled in: app name, support email, homepage
  `https://keybudget.app`, privacy `https://keybudget.app/privacy`,
  authorized domain `keybudget.app`.
- ~~**No logo, deliberately.**~~ **Reversed 2026-10-15**, by the owner.
  The consent sheet reads "to continue to
  kjcvtpmorftjyejjskwm.supabase.co", which looks like a phishing page
  to anyone who did not build this, and brand verification is what
  replaces that string with the app's name. The cost stands — it is a
  review on Google's timeline, not ours — but it is now worth paying
  and it does not block a build.

  The logo to upload is **`public/google-branding-120.png`**, 120x120,
  opaque, generated from `public/favicon.svg` by
  `scripts/make_app_icon.mjs` like every other raster. Square and
  full-bleed rather than corner-rounded, because Google draws it in a
  circle and a rounded source leaves four transparent slivers inside
  that circle.

- **WHICH FLOW SHOWS THAT STRING, and it is not the phone's.** The two
  clients take different paths and only one of them has a redirect
  domain to show:

  - **Web** — `supabase.auth.signInWithOAuth` (`src/auth.js`). The
    browser goes to `https://<ref>.supabase.co/auth/v1/authorize`,
    which hands off to Google using the WEB client, whose authorized
    redirect URI is `https://<ref>.supabase.co/auth/v1/callback`. For
    an app Google has not verified, that redirect's host is what the
    consent screen names — hence the Supabase URL.
  - **iOS** — the NATIVE Google Sign-In SDK
    (`@react-native-google-signin/google-signin` v16,
    `mobile/lib/google.ts`), configured with `iosClientId` only.
    `GoogleSignin.signIn()` returns an ID token on the device and it
    goes straight to `supabase.auth.signInWithIdToken`. There is no
    browser redirect to catch and an iOS OAuth client has no redirect
    URI at all, so this sheet cannot name a Supabase domain. It is
    not an in-app auth session of ours and it is not
    `signInWithOAuth`.

  Verification is per PROJECT, so approving the branding fixes the web
  sheet and names the app on the phone's too.

**App Store Connect / TestFlight**

- **OTA UPDATE 41, 2026-12-22, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `f8267fe9-0245-476b-97ab-8c50ed8328eb`, iOS update `01a29f4c`,
  commit `5434735`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. Setup steps load with the
  keyboard down; it opens when a field is tapped. See "A SETUP STEP
  ARRIVES WITH THE KEYBOARD DOWN" in the decision log.

- **THE LANDING PAGE LINKS TO THE APP STORE, 2026-12-21 (web only,
  `Landing.jsx`).** The app's page is
  `https://apps.apple.com/app/key-budget/id6822133130`.
  - Apple's black "Download on the App Store" badge sits beside both
    "Try Key Budget" buttons (hero and the bottom call to action), the
    same 48px tall, 16px apart, stacked below `sm`. The footer has an
    "App Store" text link after Privacy.
  - The badge is Apple's file, unmodified: `public/app-store-badge.svg`,
    from `toolbox.marketingtools.apple.com` (the source Apple's marketing
    guidelines link to; the older `tools.applemarketingtools.com` no
    longer resolves). Its guideline rules: 40px minimum on screen,
    clear space of a quarter of its height, never altered, and Apple's
    credit line wherever legal information is given, so the footer
    carries the international form of it under the links.
  - `tests/landing-app-store.test.mjs` (14 checks, in `npm test`) pins
    the link, both badges beside their buttons, the footer link, the
    credit line, the 40px floor, and the badge's sha256, so a
    hand-edited badge fails CI.
  - Checked in Chrome at 1280 and 375, light and dark: badge 144x48
    beside a 163x48 button, both loaded and linked; stacked at 375.
  - **Found on the way: a test that expired.** `mobile/__tests__/
    chrome.test.tsx`'s "a balance that would hide rows" fixture had its
    surviving row dated 2026-12-20, so from 2026-12-21 it was in the past,
    was listed, and the suite failed on unchanged code (it would have
    failed CI on any push). Its dates are now relative to today
    (`fromToday`), the row 30 days ahead and the horizons a year out.

- **OTA UPDATE 40, 2026-12-09, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `d6b32554-9de8-4925-b671-e659bcb7745f`, iOS update `01a2594f`,
  commit `34af4e2`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. Planned spending: a hold
  closes the card at the tick too, drawn carets centered on their words,
  Other's caret after its label, and whole-row taps. The web half of the
  same commit deployed on Vercel (production, 2026-12-09). See "Six more,
  2026-12-09" under the Ledger.

- **OTA UPDATE 39, 2026-12-06, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `f91e5963-ec2b-4f23-974d-9918f6e0ebef`, iOS update `01a24e26`,
  commit `be0d416`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. Planned spending: a hold
  opens the card at the tick, with the finger still down, instead of on
  release. See "THE RELEASE TRAP (OTA 39)" under the Ledger.

- **OTA UPDATE 38, 2026-12-06, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `de4539dd-bf0e-4bdf-8266-38751cb48036`, iOS update `01a24e1d`,
  commit `5389a02`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. Planned spending: press and
  hold to open, with a squeeze and a tick, and folding Other scrolls the
  card back into view. See "Two more on iOS, same day" under the Ledger.

- **OTA UPDATE 37, 2026-12-06, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `651d9d35-d3b5-4af3-a16b-b86adfca1fa0`, iOS update `01a24e0b`,
  commit `f2a59ec`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. The Ledger's Planned
  spending card opens and closes smoothly instead of popping. See "On
  iOS it opens and closes, it does not pop" under the Ledger.

- **OTA UPDATE 36, 2026-11-23, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `920c076a-159a-4e61-82a8-e4245e744c5b`, iOS update `01a20985`,
  commit `00e9c2f`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. The Oxford comma in iOS copy
  (Settings, Accounts you track, the wipe alert, the tour, About, and the
  Settings button's VoiceOver label). See maintenance rule 1b.

- **APP STORE LISTING SET UP AND BUILD 14 SUBMITTED FOR REVIEW,
  2026-11-21**, by the owner in App Store Connect:
  - Subtitle "Plan your financial picture".
  - Categories: Finance (primary), Productivity (secondary).
  - Age rating 4+. Price: free.
  - Availability: 174 countries and regions, **China mainland
    excluded**.
  - **App Privacy published**: Email Address, Other Financial Info and
    User ID collected, each used for App Functionality only. No
    tracking.
  - 1.0.0 (14) (see its entry below) submitted for App Review.

- **OTA UPDATE 35, 2026-11-17, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** (build 14's too). Update
  group `c0a1ecbb-7655-43d3-a593-4133ff95ee48`, iOS update `01a1eb43`,
  commit `2012ea5`. Published through `mobile/scripts/ota.mjs`, run from
  `mobile/`, after CI passed on that commit. Hosted Link opens with the
  completion URI so the browser closes itself when Link is done (once
  plaid-link-token is deployed), and Settings shows a bank the webhook
  saved. See "First connections: why they save through recover".

- **1.0.0 (14), BUILT 2026-11-16, UPLOADED 2026-11-17, for App Store
  submission.** EAS build `9419b489-3231-4c52-ad0e-bec628c3cb2a`, profile
  production, channel production, commit `3d24846` (everything through
  OTA 34, plus the reworded App Review note). **Runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`, the same as build 13**, so
  every OTA on that runtime reaches both builds. Built with
  `npx eas-cli build --platform ios --profile production --non-interactive --no-wait`
  from `mobile/`; no prompts (EAS holds the credentials).
  - **Submitting** (`eas submit`): `--non-interactive` still refuses
    without `ascAppId`, and the owner's `!` prompt has no readable stdin,
    so the Apple ID prompt fails there. What worked: put
    `"submit": {"production": {"ios": {"ascAppId": "6822133130"}}}` in
    `mobile/eas.json` FOR THE SUBMIT ONLY, run
    `npx eas-cli submit --platform ios --profile production --id <build id> --non-interactive`,
    then `git checkout mobile/eas.json`. Never committed, so the
    fingerprint never moves (see "The ASC App ID ... deliberately NOT in
    eas.json"); the build's runtime was fixed when it was built.
  - **Two failed attempts first**, both "A required Apple agreement is
    missing or has expired". The owner accepted the agreements; the first
    retry after that failed the same way, and the next, on 2026-11-17,
    went through (submission `4ae34d93-f3cb-44d3-b12b-934631382f0a`).
    Apple takes a while to see newly accepted agreements.

- **OTA UPDATE 34, 2026-11-16, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `42325f33-c06a-4d4f-a7b0-b84b011b9c9f`, iOS update `01a1e54c`,
  commit `b519049`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. Settings shows nothing
  (no Connected features label, card or beta note) for accounts off the
  Plaid allowlist.

- **OTA UPDATE 33, 2026-11-11, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `4f76a159-3329-4ae9-bd50-d7cb1060377f`, iOS update `01a1cd93`,
  commit `c36706c`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. A sideways calendar
  swipe locks the Ledger's scrolling until the month lands; a drag that
  starts vertical stays a scroll.

- **OTA UPDATE 32, 2026-11-11, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `56cb9cb2-95aa-45ed-8c23-8d34924ce793`, iOS update `01a1cb69`,
  commit `c5480de`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. One save per edit,
  Reload-only conflicts, and no field kerns (the sign-in code box draws
  its digits in cells).

- **OTA UPDATE 31, 2026-11-11, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `b86264e1-70df-41a5-8109-11e9f7fad9c7`, iOS update `01a1cb47`,
  commit `4a22fb8`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. The calendar turns
  months with a swipe that follows the finger, and the arrows slide.

- **OTA UPDATE 30, 2026-11-08, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `9ef99f26-72b8-4793-a7f3-5c0c6f369639`, iOS update `01a1b9b3`,
  commit `eba459b`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. The Budget months'
  scroll bar is our own and reaches the screen's right edge.

- **OTA UPDATE 29, 2026-11-07, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `9781f4d5-2f52-492f-92e2-0707e432401d`, iOS update `01a1b810`,
  commit `29eaa4e`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. The Budget month row
  is one row again and still pinned, after OTA 28 broke it. See the
  phone Budget note in the parity section.

- **OTA UPDATE 28, 2026-11-07, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `5058d002-9fae-4f09-afb1-86dabac5f843`, iOS update `01a1b7f9`,
  commit `5b4fb74`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. The Budget's month
  row stays pinned when scrolling. It shipped broken on iOS; OTA 29
  fixed it.

- **OTA UPDATE 27, 2026-11-07, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. Update group
  `0b9c5e7e-b09e-461e-8f84-bbea6d5027e3`, iOS update `01a1b7f3`,
  commit `99b5edc`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit. The calendar legend
  is white.

- **OTA UPDATE 26, 2026-11-07, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`**. The fingerprint was
  checked before publishing and had not changed. Update group
  `ad0372bb-cc01-45b3-b773-18f9271b5a5c`, iOS update `01a1b7e3`,
  commit `82773fc`. Published through `mobile/scripts/ota.mjs`, run
  from `mobile/`, after CI passed on that commit.

  The phone calendar's cell balance has a dollar sign and shrinks to
  fit ("$12,345"). See the 2026-11-07 amendment in the calendar
  section.

- **OTA UPDATE 25, 2026-11-03, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `edd61835-6c6c-465e-b3dc-296d4040f79b`, iOS update `01a1a4ef`,
  commit `933ec0e`. Published through `mobile/scripts/ota.mjs` (run
  from `mobile/`) after CI passed on that commit.

  Connect waits for the consent sheet to close before opening Plaid,
  stops after 10 seconds with "Plaid didn't open" and Try again, and
  says "Opening Plaid…" (see "Plaid never opened, and Settings said it
  was finishing"). The rule that Finishing needs evidence is
  server-side, in plaid-exchange and plaid-link-token, plus the
  `item_reported_at` column.

- **OTA UPDATE 24, 2026-11-03, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `b40bc134-a288-46ae-a0c5-9b24283b9c33`, iOS update `01a1a3c6`,
  commit `3efe8d9`. Published through `mobile/scripts/ota.mjs` after
  CI passed on that commit.

  Settings says "Finishing your connection…" and hides Connect while
  a bank is still being saved, and recover sends the device's time
  zone (see "Capital One, lost after Plaid and rescued with minutes
  left"). Both need plaid-exchange v16 on the server; against v15 the
  phone behaves exactly as OTA 23 did.

- **OTA UPDATE 23, 2026-11-03, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group `758f9526-33f9-429b-8e38-f809dfcb6f69`, iOS update
  `01a1a2ed`, commit `05831e9`. Published through
  `mobile/scripts/ota.mjs` after CI passed on that commit.

  The space under the day card is held only while the page moves, then
  collapses so the page ends just below the card (see the Ledger
  section's "AMENDED A THIRD TIME" note). Nothing else for the
  phone: the modal scroll lock of the same day is web only.

- **OTA UPDATE 22, 2026-11-02, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `0c1d97c7-2db4-4fdb-a691-abfa02d343b6`, iOS update `01a19ec4`,
  commit `8225900`. Published through `mobile/scripts/ota.mjs` after CI
  passed on that commit.

  A tapped day moves the page to the best spot for its card, up or
  down, and tapping the day already picked works (see the Ledger
  section's "AMENDED AGAIN" note).

- **OTA UPDATE 21, 2026-11-02, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `43acb5ac-da37-451c-a25c-9140baedbc3c`, iOS update `01a19eb6`,
  commit `2210f92`. Published through `mobile/scripts/ota.mjs` after CI
  passed on that commit.

  The day card sizes to its content again, and the space under it
  holds the page's length instead (see the Ledger section's "AMENDED"
  note). OTA 20's tall empty card on a quiet day is gone.

- **OTA UPDATE 20, 2026-11-02, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `a91aed6d-0fbc-40a7-8384-c1b60d04a9e4`, iOS update `01a19e9a`,
  commit `2e0e47c`. Published through `mobile/scripts/ota.mjs` after CI
  passed on that commit.

  The calendar's round three (see the Ledger section): the legend
  under the grid, $0 in gray, a balance below zero in red, "Checking
  balance after:", the day card scrolling just into view above the
  tab bar on a tap, and a card that does not shrink within a month.

- **OTA UPDATE 19, 2026-10-31, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `6a42d949-4b86-4251-9387-d28c6be4fdd9`, iOS update `01a19387`,
  commit `c5e4245`. Published through `mobile/scripts/ota.mjs`.

  The short stamp now puts the time first and always names the day:
  "synced 12:55 PM, today", "synced 8:46 PM, yesterday",
  "synced 8:46 PM, 10/20", and the same for "logged". The owner's
  call: a bare "12:55 PM" left the reader to work out that no day
  meant today. The web is unchanged.

- **OTA UPDATE 18, 2026-10-31, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `359597bf-50cc-4914-a894-55ab8c9e3ea2`, iOS update `01a192f0`,
  commit `b318556`. Published through `mobile/scripts/ota.mjs`, the
  same hour the web went out from the same commit.

  The 10-30 batch: a return to the app asks plaid-balance only once
  the server's window has passed (and so no longer flashes
  "syncing…"); a cold start says "syncing…", never "as of", until the
  connection is read; the balance re-reads whenever `last_synced_at`
  moves, which is the "synced 7:50 AM beside $818.50" fix; the beta
  note for accounts not on the allowlist; "Edit this instance only."
  and "Current recurring amount" on one date's sheet; and the three
  disconnect sentences that now say what happens when Plaid is down.
  Works against the deployed plaid-balance (10-30) and against an old
  one: without `next_pull_in_seconds` every return simply asks.

- **OTA UPDATE 17, 2026-10-29, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `f6dcc67d-ea19-47b7-aaff-84c8576d82b6`, iOS update `01a18898`,
  commit `916430e`. Published through `mobile/scripts/ota.mjs`.

  **EIGHT DAYS OF iOS WORK HAD NEVER SHIPPED.** Found by the owner: the
  collapsed Debt card on the phone had no progress bars, though
  66e1578 put them in `dashboard.tsx` on 10-26. `eas update:list` said
  the newest production update was OTA 16, built from `a5842b2` on
  10-21 — so every mobile commit from `c3f7c06` to HEAD was in the
  repo and on nobody's phone. This one carries all of it: the debt
  card's per-loan bars, FIXED / RECURRING sorted by day, coming back
  to the app as an open (foreground pull) and the swipe-down check,
  the "syncing…" pill, day-aware short stamps, the calendar asking
  the phone rather than Greenwich what day it is, the bill on the
  31st, a rule remembering what it used to cost, Save saying why on
  LogBalance and ContributionPrompt, and the connect guardrails'
  wording (which reads `until` only if the server sends it, so it is
  safe ahead of the plaid.sql §5c deploy).

  **THE LESSON IS THE GAP, NOT THE UPDATE.** A commit that touches
  `mobile/` is not shipped until an OTA names it, and nothing in the
  commit flow says so. Before saying an iOS change is done, compare
  `eas update:view <newest group> --json`'s `gitCommitHash` against
  HEAD. The private draft of the privacy page was stashed for the
  publish (ota.mjs refuses a dirty tree) and is web-only either way.

- **OTA UPDATES 15 AND 16, 2026-10-21 — BACKFILLED 2026-10-29 from
  `eas update:list`**, because neither was ever written here. Both on
  build 13's runtime. **15:** group
  `2d7b75a4-7ddf-43f9-9cc0-bbc5e30a4b5c`, iOS update `01a15e77`,
  commit `fe93bff`, "Ask Plaid directly: no connection can be lost to
  a missing webhook". **16:** group
  `fd3adb51-f4e7-4985-8556-a5d9fc62d0b7`, iOS update `01a15eb3`,
  commit `a5842b2`, "Hold the latest commit, not one from before
  sign-in". Whether the fingerprint was checked before each is not
  recorded; the runtime they landed on is build 13's, which is what
  the check protects.

- **OTA UPDATE 14, 2026-10-21, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  before publishing; unchanged. Update group
  `f5db9806-01a2-47d7-b320-affadd53f5e9`, iOS update `01a15d04`,
  commit `e00cd10`. Published through `mobile/scripts/ota.mjs`.

  **Reconnect in place.** Hosted Link in update mode from the
  Settings notice and from the balance sheet, because Plaid's Trial
  is ten Items ever and Disconnect-then-Connect spends a second one.
  A live bank is never left behind a switch that says off — the row
  is read on open whether the toggle is on or not. The balance
  sheet's "last synced" stops pairing a UTC date with a local clock
  (the third copy of that bug, missed on 2026-10-20). A one-off is
  no longer described as a rule in the Ledger's scope sheet. The
  toggle's sub-line comes from `src/content/connect.ts` and has lost
  "Off by default".

- **OTA UPDATE 13, 2026-10-20, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked;
  unchanged, as it must be: connected checking adds no native input,
  which is the whole reason Hosted Link was chosen over the SDK.
  Update group `3e6580e7-ee61-4c3e-b3cb-6c1987ad22b7`, iOS update
  `01a15c21`, commit `f6e423b`. Published through
  `mobile/scripts/ota.mjs`.

  **Connected checking reaches the phone.** The Checking bar's five
  states, the Refresh now / Log manually / Use bank balance sheet,
  and the Settings connection block. Nothing is visible to an account
  that is not in `plaid_beta`, which is every account but the
  owner's.

  Published mid-E2E so the owner can see the connected states on a
  device while the web half is still being walked through; the
  remaining steps are the re-run collision test, the refresh cap,
  disconnect and toggle off.

- **OTA UPDATE 12, 2026-10-20, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  from `mobile/`; unchanged. Update group
  `fa3c3fb8-ed1d-42d9-aa0c-217a24cf8686`, iOS update `01a15971`,
  commit `ef1445b`. **The first update published through
  `mobile/scripts/ota.mjs`**, which checked the clean tree, the
  pushed HEAD and the fingerprint before running anything.

  The Budget's one-off section heading is **"ONE-OFF"**, not
  "ONE-OFF / SEASONAL". It was the last place in the app glossing a
  category with a second word, and a heading that does that reads as
  a fourth category you can pick. One line in
  `src/engine/budgetLayout.ts` reaches all three surfaces — the web
  grid, the phone's grid and the CSV export — because they all
  iterate `BUDGET_SECTIONS`.

  **The importer still answers to the old name**, same treatment as
  "SAVING / DEBT" got on 2026-10-16 and for the same reason: an
  unrecognized section header makes the importer SKIP those rows in
  silence, so an old export would have lost every one-off without
  saying a word. While changing it, the importer's three section
  literals were replaced with sets derived from `BUDGET_SECTIONS` —
  they had been retyped, which meant a rename silently stopped the
  importer recognizing its own CURRENT heading. The next rename
  would have lost the NEW files, not the old ones.

  Also in this update, neither of them user-facing: the mutation
  runner can no longer leave the tree broken, and OTAs now go out
  through a script that refuses a dirty tree. See §9.

- **OTA UPDATE 11, 2026-10-19, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  from `mobile/` before publishing; unchanged. Update group
  `c0c18065-4e70-4c57-9783-3c925f0e7adc`, iOS update `01a154e4`,
  commit `ea23a3b`. Published with `--platform ios`, per the note
  on OTA 10.

  Setup and tour polish, all of it the owner's own words or his own
  report. Five dictated sentences across the income, rent, bills and
  contributions steps, and three tour cards. Every step now starts
  at its own top — on the web too, which had the same defect and was
  not reported. And both flows feel like the sequences they are:
  forward is a light bump, Back is the quietest tick, and the tap
  that ends it is bigger. See §11 for both.

- **OTA UPDATE 10, 2026-10-19, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  from `mobile/` before publishing; unchanged. Update group
  `b0cc4e28-806f-4550-856e-7d3961667153`, iOS update `01a154a5`,
  commit `f90936a`.

  Two things. The planned-spending rows say **Fixed bill** /
  **Variable bill**, singular, because each row is one item — the
  plural stays only where a label covers a group. And **no tab's
  last row hides under the floating tab bar** any more: it was
  reported on the calendar and it was all four tabs. See §11 for
  both.

  **PUBLISH WITH `--platform ios`.** `eas update` with no platform
  exports `--platform=all`, and the web export fails: expo-router's
  `NativeTabsView.web.js` imports `@radix-ui/react-tabs`, which this
  project has never installed because the phone client is iOS only.
  The error reads as a broken bundle rather than as a platform that
  was never asked for.

- **OTA UPDATE 9, 2026-10-19, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — fingerprint checked
  from `mobile/` before publishing; unchanged, no native code touched.
  Update group `3d93b8fd-e80e-48d0-b0dd-94175e804bd8`, iOS update
  `01a1541e`, commit `e85e03e`.

  Four fixes, all reported from a phone. A Budget row is keyed by the
  item rather than by its display name, so a one-off and a bill
  sharing one stop printing each other's figures — and, found with
  it, the up/down arrows and the drag no longer move every item
  carrying that name, and clicking either row on the web opens the
  right one. A bill flagged "this bill varies" reads **Variable
  bill** wherever its category is shown. "Log a contribution" asks
  **On** rather than **As of**, on both clients. The loan bar
  measures from the lowest balance logged since the peak, so a new
  high-water mark reads 0% and climbs from there instead of rising
  for owing more.

  Amended the same day by OTA 10: the Ledger's planned-spending rows
  said "Variable bills" / "Fixed bills" where each row is one item.

  **OTA UPDATES 6, 7 and 8 were published and never written down
  here.** Recorded as a gap rather than reconstructed from memory:
  what they contained is in the git log between OTA 5 and this one.

- **OTA UPDATE 5, 2026-10-17** — the web calendar compacted (see the
  Ledger section) and **every form on the phone moved into a UIKit
  page sheet.** Fingerprint unchanged; `presentationStyle` and
  `allowSwipeDismissal` are RN Modal props already in build 13's
  binary, so none of this needs native code.

  Reported: the balance sheets "can't be swiped away smoothly",
  which was accurate — there was nothing to swipe. The transaction
  form has been a page sheet since build 9 and everything else that
  takes typed input was still a card drawn at the bottom of a
  transparent modal.

  **THE TEST FOR WHETHER A SHEET MOVES: does it hold something
  somebody typed?** A form does; a menu does not.

  | sheet | moved? | why |
  |---|---|---|
  | transaction form | was already | the model, since build 9 |
  | **LogBalance** (5 call sites: the checking bar, a tracked account's Log, log a contribution, edit a reading, edit a contribution) | **yes** | an amount, typed |
  | **CategorySheet** (add/edit an account, from Settings and from a Dashboard card) | **yes** | name, balance, date |
  | **ContributionPrompt** | **yes** | amount, cadence, date |
  | **LoanSheet** (a loan's terms) | **yes** | four fields; it also stopped being content inside a BottomSheet |
  | ScopeSheet | no | a four-row menu. Nothing typed, nothing to lose, and a page sheet would give four rows the whole screen |
  | ExportSheet | no | a list of actions |
  | the Ledger's horizon DatePicker | no | a wheel with Done; the value is committed, not typed |
  | SaveFailure, UnsavedNotice | no | they report something that already happened and MUST NOT be swipeable — dismissing one is a decision |
  | Setup, Tour, Settings, About, Categories | no | full-screen modals by design |

  `mobile/components/FormSheet.tsx` is the shared piece: NativeSheet
  plus `useDiscardGuard`, so the four do not each grow their own
  version of the same alert. `swipeToClose={!dirty}` is UIKit's
  `isModalInPresentation` inverted — a dirty sheet REFUSES the
  gesture, rubber-bands back and reports the attempt, so the alert is
  never about a sheet that has already slid away.

  **DIRTY IS "CHANGED", NOT "NON-EMPTY"** for the two sheets that
  open holding existing values (CategorySheet, LoanSheet); otherwise
  every edit sheet is dirty the moment it appears and the guard fires
  on a sheet nobody touched.

  Two things the audit of this change found, both in code written
  the same hour: the dirty predicate was written out TWICE in
  LogBalance — once for the guard, once for the sheet's prop — so a
  mutation of one survived because the other was still right; and
  the amount field had no accessibility label, so VoiceOver read the
  app's most-used input as an unlabeled text field.

- **OTA UPDATE 3, 2026-10-17, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — a device and web pass
  on update 2. Fingerprint checked before and after; unchanged.
  Confirmed good: the sign-out fix (signed out on the phone, the web
  stayed signed in — the first direct confirmation of that root
  cause), the calendar's round two on both clients, the copy, the
  add-another buttons, and the web's Settings. Import and Export stay
  in the web header — owner's call, confirmed. The demo backup keeps
  its own columns.

  All three items are the calendar; see the Ledger section for the
  whole of round three. Past days show logged readings and nothing
  inferred; every balance is the same ink; the web cell lists four
  items before it starts counting. **Amended the same day (OTA 4):
  the "logged" tag came off both cells** — the number alone, with the
  distinction in the panel and in the accessibility labels.

- **OTA UPDATE 2, 2026-10-17, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — a device and web pass
  on update 1. Fingerprint checked before and after; unchanged.

  Confirmed good and untouched from update 1: the setup bug, the
  varies checkbox and its intro, "On my payday", the accounts title,
  the Ledger tour sentence, today's underline, Log in gold with Edit
  under it, the Planned spending caption, the About/Tour split, the
  web Ledger's dates, and the demo import on both clients.

  1. **THE WEB SIGN-OUTS, ROOT CAUSE.** `signOut()` defaults to
     global scope. See §5's sign-out note — it is the whole story,
     including the three wrong suspects, because the shape of that
     mistake is worth keeping.
  2. **The calendar's second round.** See the Ledger section: the
     balance is the bright number, the dots say direction, the day's
     step sits under the balance, and the web cell lists its items.
  3. **Copy.** The Dashboard tour stop's first sentence; one shared
     "Log the current balance of <account>" replacing two different
     titles; iOS Export says "CSV file", "Tour" instead of "Take the
     tour", and a wipe row that says what it erases; the web sign-in
     card says Key Budget.
  4. **The add-another buttons hug their text.** iOS only — the web
     was MEASURED and already hugged (114pt of a 398pt parent); what
     it lacked was a target worth pressing at 20px tall, so both got
     padding.
  5. **Setup and About moved into the web's Settings**, with a Tour
     row, matching the phone. Import and Export stayed in the header
     — reasoning in SettingsModal's own note and in the decision log.
  6. **Cumulative columns: nothing to fix, and the answer is the
     import.** A new account already has none chosen and the menu
     closed. The check that matters had to be a MEASUREMENT, because
     every tracker column is always in the DOM — a `<th>` has to
     exist to animate open from zero width — so asking whether the
     name appears answers the wrong question. 0pt each with none
     chosen; 104-110pt for the three a restored backup names; 0pt for
     the two it does not. The demo backup names three, which is where
     the owner saw them.
  7. **One date format changed and no others**: the web's Planned
     spending caption had the ninth private formatter, so a shared
     sentence printed "Oct 17, 2026" on the web and "10/17/2026" on
     the phone. Every one of the 23 the 2026-10-15 sweep changed
     stays as it is — owner's call.

  **AUDIT: 62 of the 71 scoped mutations ran before the cap, all
  caught, no survivors.** Scoped against `ed74c2e` out of a list that
  grew from 247 to 269. All 22 of the entries written FOR this batch
  were among the 62 — confirmed by name against the run's output —
  because a scoped run walks the list backwards. Two existing entries
  pointed at lines this batch moved (the Dashboard tour stop, the
  busy flag) and were repaired rather than dropped.

  **FIVE BROWSER DRIVES NOW**, because the web still has no renderer
  harness and this batch was mostly web: `drive_calendar.mjs` (28),
  `drive_setup.mjs` (21), `drive_demo_restore.mjs` (9),
  `drive_signout.mjs` (3), `drive_columns.mjs` (9). Run by hand when
  what they cover changes; they start Vite and Chrome, so they are
  not in `npm test`.

- **OTA UPDATE 1, 2026-10-17, on build 13's runtime
  `78c21cd112c8724cfb309601209499bcef5c6f02`** — a device pass on
  build 13, shipped over the air rather than as a binary because the
  free build allowance is spent and nothing in it is native. **THE
  DEFAULT FOR EVERY BATCH FROM HERE IS OTA; a new binary only when
  native code requires it.** The fingerprint was generated before and
  after the work and is unchanged, which is the precondition — an
  update published against a different runtime reaches nobody.

  **HOW TO TELL WHICH COPY YOU ARE RUNNING**, on the phone: Settings,
  at the very bottom. Two lines, because they are two questions. The
  first names the version and the runtime (`Key Budget 1.0.0 · runtime
  78c21cd1`), which is the binary. The second is the JavaScript:
  "bundled with this build" means nothing has been applied over the
  air, and otherwise it is the update's date and the first eight
  characters of its id. `isEmbeddedLaunch` rather than the embedded
  bundle's own id, which is stable across every install of a build
  and would read as an update where none had happened. See
  `mobile/lib/version.ts`.

  1. **A NEW ACCOUNT ON A USED PHONE GOT NEITHER SETUP NOR THE TOUR.**
     Two brand-new accounts in a row (+kbtest23, +kbtest84) landed on
     the Ledger's three-step guide. `shouldRunSetup` asks three
     questions and the first one was wrong: two are account data
     (`hasSeenOnboarding`, `isNewAccount`) and the third,
     `prefs.setupDismissed`, was a bare DEVICE boolean — so the first
     account to finish setup on a phone wrote "setup is done" for the
     phone and every account after it skipped the flow, the tour
     along with it. `firstRunDismissed` had the same shape.
     **A phone cannot have done setup; an account can.** Both
     preferences are lists of user ids now, and the three lines of
     list arithmetic live in `mobile/lib/dismissal.ts` — a pure module
     with no imports, so the plain-node harness and the mutation audit
     can both reach them, which `lib/prefs.ts` cannot (AsyncStorage).
     Capped at twelve, because it is the one preference that grows.
     **The old booleans are dropped, not migrated**: migrating
     `setupDismissed: true` would have to mean "every account on this
     phone", which is the bug. It costs at most one person — one who
     skipped setup while offline and has not been online since —
     being asked once more. **The web was CHECKED, not assumed**: its
     only device flags are the hero fold, the debt fold, the calendar
     toggle and the spending-mix fold, and both of its gates are
     account settings.
  2. **Settings splits "About & tour" into two rows.** One row that
     named two things and did one of them; the tour was a button
     inside About, two taps behind a label that promised it in one.
     About keeps its own button.
  3. **The Ledger's date column says "Oct 18" again.** The 2026-10-15
     sweep was asked to fix raw ISO dates and read it as every date
     everywhere — a column of full dates under a header that has just
     said "October 2026". `fmtMonthDay` joins `fmtDate` and `fmtDay`
     in `src/shared/dates.ts` rather than returning as a ninth private
     formatter, built from the string like its siblings. **The rest of
     the sweep's non-ISO changes are listed for the owner to pick
     from and were NOT touched** — see the report in the session, and
     the note on `prettyDate` in `src/components/SpendingMix.jsx`,
     which is the one the sweep MISSED: the Planned spending caption
     says "Oct 17, 2026" on the web and "10/17/2026" on the phone.
  4. **THE CALENDAR IS REBUILT AROUND THE RUNNING BALANCE.** See the
     Ledger section for the whole of it. Net is gone from both
     clients; a cell is the day, one neutral dot, and the projected
     end-of-day checking balance; the detail panel leads with
     "Balance after:". Today is the device's date and has its own
     mark, days outside the forecast are dimmed, and the phone's cell
     number was measured rather than guessed.
  5. **Setup can say a bill varies**, which is the Spending tab's
     door and the thing the flow could never say — so electric, the
     one bill everybody has that moves, was the one bill nobody could
     track. Contributions get an "On my payday" opt-in, offered only
     when a paycheck was entered, which COPIES the paycheck's cadence
     and next payday rather than linking to it: a hidden dependency
     between two rules would be something the app knows and the
     Ledger does not show. The accounts step names the three things
     it is asking about. The phone got its first checkbox, drawn
     rather than pulled in — RN has none, the community package is a
     native module, and `Switch` is the wrong control.
  6. **Two tour sentences in the owner's own words** — the Dashboard
     stop's last line (the draft flagged for the voice pass when it
     was written) and an addition to the Ledger's, which says the
     thing the flow cannot: setup makes the rules, the one-offs are
     on you.
  7. **Edit is stacked under Log on the phone's account cards**, and
     Log is brass. Side by side in the header left neither of them
     room next to a long account name. Nothing else on the card
     borrowed the accent.
  8. **The Planned spending caption is one claim**, not three, and it
     is one shared string now (`src/content/spending.ts`) rather than
     the same sentence written out per client.
  9. **A demo account for the App Store screenshots**,
     `scripts/demo_account.mjs` → a gitignored `demo-account.json`
     that Import → Restore backup takes. A script and not a committed
     file because every date in it is relative to the day it runs.
     Built on `scripts/fixture.mjs` so there is one invented account
     to keep plausible, with six months of monthly readings and
     investments that FALL as well as rise — a retirement account
     that has never had a red month is what makes a demo look staged.
     Verified through the app's own file picker in Chrome
     (`scripts/drive_demo_restore.mjs`), not by the generator checking
     its own homework.

  **AUDIT: 64 of the 107 scoped mutations ran before the thirty-minute
  cap, all caught, no survivors.** Scoped against `08075fa` (build
  13's last commit) out of a list that grew from 208 to 247. All 39 of
  the entries written FOR this batch were among the 64 — confirmed by
  name against the run's output rather than assumed — because a scoped
  run walks the list backwards now. That change is the batch's other
  finding: the list is append-ordered, so a batch's own entries are at
  the end of it, and in list order the cap was cutting exactly the
  mutations that had never been proved while keeping the ones that
  have passed every run for a month.

  The preflight also refused to start twice, both times correctly.
  Three existing mutations pointed at code this batch moved (the
  contributions date row, twice, and the Dashboard tour stop), and
  the new code had no mutations at all — `dismissal.ts`,
  `calendar.ts`, `version.ts`, `spending.ts` and both calendar
  components would have been audited by nothing while the run
  reported a clean sweep. **A diff-scoped run only picks entries whose
  FILE changed, so a batch that adds files adds no coverage unless
  somebody writes the entries.** That is the standing cost of scoping
  and it is worth restating every time.

  **THE WEB HAS NO RENDERER HARNESS**, which this batch made expensive
  — six of the nine items are shared copy with a web half nobody was
  watching. Three driver scripts now exist and are run by hand when
  the thing they cover changes: `scripts/drive_calendar.mjs` (12
  checks), `scripts/drive_setup.mjs` (21), `scripts/drive_demo_restore.mjs`
  (9). They start Vite and Chrome, so they are not in `npm test`.
  (`scripts/drive_edit.mjs`, 9 checks, joined them 2026-10-28 after
  opening an existing item blanked the app in production.)
  (`scripts/drive_delete.mjs`, 17 checks, 2026-10-29: every Ledger
  delete asks first.)
  (`scripts/drive_modal_lock.mjs`, 25 checks, 2026-11-03: no modal
  lets the page behind it scroll.)

- **1.0.0 (13), 2026-10-16** — a device pass on build 12. Six items.
  Build 12 confirmed good on a device: still signed in after the
  Keychain migration, the top bar's width, the picker corners, the
  tour running only on a first setup on both clients, and the web
  landing on and ending its tour on the Dashboard.

  1. **Edit on every mobile account card**, opening the same
     CategorySheet Settings opens. Renaming meant Settings ->
     Accounts you track, a detour from the screen the name is wrong
     on. Loans already had it.
  2. **The phone's emailed code creates an account.** It passed
     `shouldCreateUser: false` on the reasoning that signing up
     happens on the web where setup lives — and the phone then grew
     the same setup, so the premise expired and the flag stayed.
     GoTrue refuses an unknown address with the one error this
     screen hides on purpose, so a new address got a code field and
     no email, silently, by design, for a design that no longer
     applied. The copy on both screens said "if that address has an
     account", which is what a new user read seconds before nothing
     arrived.
  3. **An unasked-for sign-out says so.** See §5's sign-out note —
     and note that this notice would NOT have fired for the bug it
     was built during, which turned out to be a deliberate sign-out
     on the other device.
  4. **Every dated balance label says "as of"** — the Dashboard
     checking card on each client, both log-balance lines, the
     phone's net-position breakdown ("Checking balance", since
     there is no date on that line) and the CSV restore summary.
     The conceptual "verified balance" in the wipe and delete
     confirmations has no date and is left for the voice pass.
  5. **The chart readout sits over its point at rest too.** It was a
     fixed 150pt box with centered text, clamped as a box, so at the
     right edge the text landed 67pt short of the point it labels.
     Measured and clamped by its own width now, which gives
     right-aligned at the last point, left-aligned at the first and
     centered between them from one rule, with no jump mid-drag. The
     web uses Recharts' own tooltip and has no resting readout.
  6. **The Budget's third section is INVESTING / SAVING / DEBT**,
     because it holds investments. The old header still imports.

  **The audit for this batch was DIFF-SCOPED: 42 of 208 mutations,
  all caught, in about twenty minutes.** It also found a flaw in two
  tests written the same day. A test label that interpolates a
  MEASURED number — `(worst ${n})`, `(min ${n})` — is a different
  test name under every mutation that moves the number, and the kill
  map is keyed by name, so the baseline's version of that test would
  come back reported as one nothing could kill in the next FULL run.
  A loop parameter in a label is fine; a measurement is not, and
  failures print it instead. Recorded at the top of
  `mobile/scripts/mutate.mjs`.

  **DELIBERATE, NOT A BUG — today's rows are counted twice after a
  balance log, and that stays for v1.** Logging a balance dated today
  does not drop rows dated today, so a bill already inside the new
  figure is also still projected. It errs PESSIMISTIC (the forecast
  shows less money than there is) and self-corrects the next day.
  Owner's call, 2026-10-16. The fix is to decide what "as of today"
  means for same-day rows, which is a question about intent rather
  than arithmetic — somebody who logs at 9am has not paid the rent
  that leaves at 5pm.

- **1.0.0 (12), 2026-10-16** — a device pass on build 11. Six items.
  Confirmed good and untouched: the icon, the wheels committing on
  Done, the ✕ on rows, the tour, the settings haptic. The calendar
  stays the system's default blue.

  1. **The checking bar hugs its balance.** At $4,500.00 it ran the
     full width. `alignSelf: "flex-start"` is the obvious one-liner
     and is NOT the fix — measured with react-native-web, it hugs at
     every normal balance and then overflows to 356pt in a 314pt slot
     on a long account name, because nothing constrains a
     content-sized child and the name's `flexShrink` never engages.
     The margins moved to a slot and the box is capped against it
     with `maxWidth: "100%"`.
  2. **Both picker panels are rounded on all four corners**, at 12 —
     `styles.input`'s own radius in Setup.tsx. Top-only rounding
     belongs to the bottom sheets, whose bottom corners are off the
     screen; these two float inline between text fields.
  3. **Each tour ends where its own app lands**, which un-does the
     web half of build 10's item 7. "Both clients end in the same
     place" was the wrong rule: the web opens on `tabOrder[0]` and
     the phone opens on its Ledger. App.jsx passes the SAME
     expression it uses to choose the opening tab, so the two cannot
     drift.
  4. **The tour runs once per ACCOUNT** — `settings.hasSeenTour`,
     synced, not a device flag. Re-running Setup (then a header
     button on the web, now a Settings row on both clients)
     replayed it; a device flag would have replayed it on a new
     phone. It is NOT `hasSeenOnboarding`, which Skip writes:
     skipping the wizard is not being offered a tour. Migration: an
     account missing the field inherits `hasSeenOnboarding`, and an
     explicit false survives. **On demand afterwards: About →
     "Take the tour", on both clients.**
  5. **The Supabase session moved into the Keychain**, chunked, with
     the migration in `getItem` so nobody is signed out by the
     update. Full note in §5, including what else the phone keeps on
     the device and why the recovery stash deliberately stays where
     it is.
  6. **A gate against personal terms**, with the list gitignored —
     maintenance rule 6. It found the bank name still in two lines of
     this spec on its first real run.

- **1.0.0 (11), 2026-10-15** — a device pass on build 9. Eight items.
  Confirmed good and untouched, which is most of what build 9 changed:
  the native page sheet on the transaction form (swipe from anywhere,
  no gap, the dirty-form bounce and the discard prompt — "this is the
  bar"), the date picker on payday and contributions, the matching
  Apple and Google buttons, the pencil on the checking bar, and the
  Ledger's tap-a-row flow. Google on iOS shows "continue to Key
  Budget", confirming build 9's finding that the Supabase host is a
  web-only artifact.

  1. **THE ICON WAS THE PIPELINE, NOT THE ARTWORK**, and build 9 is
     what proved it: the drawing was build 5's geometry exactly and
     the ring still came off the phone faceted, like an octagon, with
     glass shading on its edges. iOS 26 RE-RENDERS a layered icon
     rather than drawing it. `ios.icon` and
     `mobile/assets/images/KeyBudget.icon` are gone; the phone ships
     `expo.icon` → the flat 1024 PNG, and `expo.ios` is now build 5's
     `ios` block key for key. Every check in the generator read
     `public/favicon.svg`, which is why every one of them passed
     build 9 — so the two that replaced the `actool` comparison read
     what actually ships: the render against build 5's own
     `AppIcon60x60@2x.png` out of its IPA, and app.json's two icon
     keys. See band G item 24. **The icon does not change again until
     the owner redraws the key** (backlog 18b).

     **PROVED FROM THE IPA, not from the SVG.** Build 11's bundle
     against build 5's: `AppIcon60x60@2x.png` byte-identical,
     `AppIcon76x76@2x~ipad.png` byte-identical, and the compiled
     `Assets.car` byte-identical (`e236cfb3…`). `CFBundleIconName` is
     `AppIcon` in both. Build 9's bundle, for contrast, has NO
     `AppIcon*.png` in it at all, `CFBundleIconName` is `KeyBudget`
     and its `Assets.car` is a different file (`fb7a05b8…`) — which
     is the pipeline difference, stated in artifacts rather than in
     reasoning.
  2. **"verified" became "as of"** on the checking bar, both clients.
     Savings and investment cards keep "logged" — a different kind of
     reading, and now asserted positively on both sides so a sweep of
     one word cannot take the other. ONE ROW WAS ASKED FOR AND
     RE-MEASURED with the shorter word and the pencil both counted:
     53 + 93.9 + 18 + 87.7 + 24 of gaps = **276.6pt in 260**, so it
     stays two rows. Closing the gaps to 4 leaves 264.6; dropping the
     date to 10pt as well leaves 259.5, which fits by half a point
     with the default name and breaks for any real one. One row
     leaves 36.4pt for the account name and "Checking" alone needs 53.
  3. **The day wheel committed when it stopped scrolling.** That is
     the date picker's behavior copied one control too far: a
     `UIDatePicker` in inline mode is a calendar and a tap is an
     answer, a `UIPickerView` reports whatever row it coasts to a
     stop on. Flicking past the 14th on the way to the 20th set the
     14th AND closed the picker. The wheel moves a draft now, Done
     commits, Cancel leaves the old value, and reopening starts from
     the committed value rather than the abandoned draft.
  4. **Swipe-to-delete is gone.** Build 9's hand-rolled PanResponder
     row swipe was "extremely buggy — I can barely get it to peek
     out", which is what happens when a horizontal gesture has to win
     a responder negotiation against the ScrollView it lives in.
     Both lists wear a visible ✕ instead, on every row including the
     blank one, and it now covers the three ACCOUNT groups, which the
     swipe never reached on either client. `removeAccountRow` joins
     `removeBillRow` in the engine.
  5. **Investments above Savings, then Debt**, and that is the order
     the engine collects in too (`SETUP_GROUPS`), so the categories
     come out the way the step asked. The savings placeholder named
     the owner's own bank; every placeholder names a kind of thing
     now. **A sweep for the rest of it** found seven more places —
     one of them shipping: `ledgerCsvImport.ts` matched that bank by
     name in the category guesser, for every user. See band G item 25.
  6. **"We've added N recurring items" is "You've added".** The
     person answered the questions.
  7. **The tour ends on the Ledger**, by every exit, on both clients.
     The stops are unchanged and the Dashboard is still the last
     card; what changed is where you are put down afterwards. From
     the owner's own first run: the Dashboard's value is not obvious
     right after setup, when it holds one reading of each account and
     no trend. The Dashboard stop's copy is spelled out and is a
     DRAFT for the voice pass.
  8. **The settings button ticks like a tab.** The one navigation
     control outside the tab bar was silent. Same `selection`, not a
     sixth word.

  **BUILD 10 WAS A CANARY AND IS NOT THE ONE TO TEST.** It was
  started from `83e3b03` before the mutation audit, to find out early
  whether removing `ios.icon` broke prebuild and to get a real IPA to
  compare against build 5's. It finished and it is the build the
  icon comparison above was first run on, but the audit then changed
  a component (a dead `useEffect` in `DayPicker`), so **1.0.0 (11)**
  — build `a055b148…`, commit `0158d5a4`, runtime
  `22e2fe1691a017a06a1843095feff9c4d46c7aa3` — is what went to
  TestFlight, submission `c2164ede-9538-42f0-ac5d-d2a870d2a290`. A
  binary that is not the commit on main is a thing to explain later;
  a burned build number is not. Build 11's icon artifacts were
  checked again and match build 5's byte for byte.

  **The mutation audit: 180 mutations, all caught, and all 147
  renderer tests die to at least one.** The first run of the set (178)
  reported three tests nothing could kill, all three written that day
  and all three gaps real — nothing moved the tour's ROUTES, nothing
  hid the bill ✕ at one row, and the entry written for the Dashboard
  stop's copy was replacing the opening clause of the body and
  leaving the sentence dangling, so `tour.ts` failed to PARSE. **jest
  reports a parse error as a suite-level failure with no per-test "✕"
  lines**, so the runner had nothing to attribute a kill to and the
  test came back unverified while the entry sat in the list looking
  like coverage. A mutation must break the BEHAVIOR; one that breaks
  the file is worse than none.

  **Verified in a real browser**, driven from the actual entry point
  with a fresh `hasSeenOnboarding: false`: the accounts step's order
  and its three ✕ buttons (removing savings row 1 leaves row 2's
  typing, the other two groups untouched, removing the last leaves
  one blank row), no placeholder naming a bank, "You've added 3
  recurring items" on a run that actually added three, the strip's
  "as of" with no "verified" anywhere, and the tour ending with
  `ledger` as the only selected tab.

- **1.0.0 (9), 2026-10-15** — a device pass on build 8. Nine items.
  Confirmed good and untouched: the payday flow, the groceries weekday
  picker, the bill due day defaulting to today, MM/DD/YYYY, the Budget
  totals block, Appearance's absence, the web's gray amounts.

  1. **The icon is build 5's flat artwork again.** The gradient
     (build 6) and the filleted junctions (build 8) both tried to make
     the mark read as struck metal and neither did; the shape is what
     wants redrawing, and that is the owner's own project (backlog
     18b). Verified shape for shape against 17f554a. The pipeline
     stays — one source, actool compiling the `.icon` locally — and
     the size check is now an EQUALITY against build 5's 68.8% span
     rather than a floor, because a floor passes a key that GREW and
     the fillets widened the silhouette.
  2. **The checking bar's verified date could not fit.** Measured the
     four strings in SF Pro at the strip's own sizes: 316pt of text
     in the 260pt the narrowest supported iPhone gives it. No shrink
     rule fixes 56pt. The date has its own line now, where it cannot
     truncate for any balance; "Update ›" is a muted `pencil.circle`,
     which buys back 62pt and says the same thing.
  3. **The sign-in screen's keyboard had no way off** — autofocus, a
     "go" return key and a number pad with no return key at all — and
     the two brand buttons did not match, because only one of them
     was ours. Apple's native `ASAuthorizationAppleIDButton` sizes its
     own title from its own frame and exposes nothing but type, style
     and corner radius, so "match them" and "keep the native view"
     cannot both hold. Both are one `BrandButton` now: a 20pt mark,
     12pt gap and a 17pt/500 label centered as a GROUP in a 50pt
     full-width button with a 12pt radius. That is what Apple's own
     button does and what Google's rendered SDK button does when it
     is wider than its content, and it clears Google's iOS padding
     minimums (16/12/16) with exactly 12 in the middle. Apple's mark
     is `apple.logo` from SF Symbols — their artwork, drawn by the
     system, which is what the guidelines require. **The trade:** a
     native button is compliant by construction and a custom one is
     compliant because somebody read the rules.
  4. **A due day could be 50.** `min`/`max` on a number input are
     advisory and RN's number pad has no range, so 50 reached
     `clampDay`, became 31, and said nothing. Both clients draw a
     1-31 picker now — a wheel on the phone (the payday pattern,
     exactly), a select on the web. `clampDay` stays and is tested in
     its own right: the CSV importers call the engine too. Rent's
     label became a question.
  5. **Bill rows could not be removed** on the phone, and the web hid
     its ✕ at one row. Swipe-left on the phone, always-visible ✕ on
     the web, and `removeBillRow` in the engine so both agree that
     removing the last one leaves a blank row rather than none.
  6. **A contribution started on the day setup was run** unless it was
     monthly. Every cadence asks for a first date now. The report was
     a $400 savings transfer dated the same day as the logged balance
     — which is both inside that balance and projected on top of it,
     the same double count the paycheck step was fixed for.
  7. **"To <account>" is just "<account>".** The rule
     sits in that account's own category, so the direction was in the
     category already, and the Budget and the Dashboard said the name
     without it. Debt keeps "payment": that is what the thing is, not
     a direction.
  8. **The transaction form is a system page sheet.** Build 8's
     hand-rolled swipe only dragged from the grab bar and left a gap
     under the sheet — measured, and the cause is in section 8: a
     `maxHeight: "88%"` whose owner became a wrapper with no height.
     `presentationStyle="pageSheet"` plus `allowSwipeDismissal`
     (`isModalInPresentation` inverted) gives the gesture, the tab-bar
     coverage and the discard guard from UIKit. The cost is two hosts
     on the Ledger, so the scope sheet hands over to the editor
     through `onDismissed` — `Modal.onDismiss` is iOS-only, which was
     the reason it was rejected in the first place, and iOS-only is
     settled.
  9. **A 120x120 logo for Google's consent screen**, generated from
     the same source: `public/google-branding-120.png`. Which flow
     shows the Supabase domain, and why, is recorded above.

  **The audit after it: 165 mutations, all killed, 139 renderer tests,
  every one dying to at least one.** The first run of that set (164)
  reported two tests nothing could kill, both written that day. One
  was real and now has its mutation — the contributions step's
  first-date row put back behind `cadence === "monthly"`. The other
  asserted an ABSENCE, that the bottom sheet has no grabber any more,
  and the only mutation that would have killed it is one adding back
  the testID it looks for, which tests the marker and not the
  behavior. **That test was deleted rather than propped up.** Writing
  a mutation to match a decoration is worse than leaving it
  unverified, because afterwards the number says otherwise.

- **1.0.0 (8), 2026-10-15** — a slow, careful device pass on build 7,
  twelve items, every one of them diagnosed before it was fixed. The
  ones with a reason worth keeping:

  1. **The bills step's due day defaulted to the row above it.** The
     step's own copy says "it defaults to today", and the first row's
     did; "+ Add another bill" seeded every later row from
     `bills[0].day`, so a second bill offered whatever had just been
     typed into the first — the 8th if the first was set to the 8th,
     the 4th if it was set to the 4th. Deterministic, invisible, and
     contradicting the sentence directly above it. The web broke the
     same promise differently: a module-level
     `const defaultBillDay = new Date().getDate()` is "today" frozen
     when the bundle was evaluated, so a tab left open past midnight
     offered yesterday. One builder now (`emptyBillRow(today)`), and
     the day is an argument rather than a moment closed over.
     Separately: the field holds two digits and `maxLength` is 2, so
     tapping it and pressing a number did nothing at all — the
     keypress was swallowed. `selectTextOnFocus` makes one tap and one
     digit enough. **SUPERSEDED in build 9**, deliberately: the field
     also accepted 50, which the engine clamped to 31 without saying
     so, and the fix for that is a control that cannot express 50. The
     due day is a 1-31 picker on both clients now — a wheel on the
     phone, a select on the web — so the prefilled-field problem is
     gone rather than worked around. `clampDay` stays as the engine's
     backstop, because the CSV importers also call it.
  2. **The payday control was under the keyboard.** On a 390x844
     screen that row ends 508pt down and the decimal pad leaves 457.
     It was never reachable without scrolling and the step gave no
     sign there was anywhere to scroll to. Every field on every step
     now reports its focus and the step scrolls it clear
     (`scrollToReveal`, checked without a device); picking a frequency
     puts the keyboard away, because it is the last typed answer on
     both steps that have one; and the payday row says "Change" and
     carries a chevron.
  3. **Groceries happen on a day of the week.** The rule started on
     whatever day setup was run, so a Sunday shopper who set up on a
     Wednesday got a Wednesday series for good. Seven chips, Sunday
     default, `firstWeekdayOn` — today counts, the same call
     `firstMonthlyOn` makes.
  4. **Setup never asked what goes INTO the accounts it collected.** A
     new step after the accounts step, and the same question on the
     Dashboard after one account is added. See the long note in
     `src/engine/setup.ts` for why it is a step of its own and why a
     contribution rides on its account rather than arriving as a
     separate list.
  5. **Every user-facing date is MM/DD/YYYY**, from
     `src/shared/dates.ts`. There were NINE private formatters and the
     raw ISO string went through wherever none of them was called —
     the phone's top bar said "verified 2026-10-14". Two deliberate
     exceptions, both argued in that file: the CSV export stays ISO
     (it is re-importable, it sorts as text, and MM/DD/YYYY is what
     Excel mangles), and chart axis ticks drop the year.
  6. **The phone's checking balance says it can be tapped.** It opened
     the sheet since build 6 and looked like a line of text. Surface,
     hairline border, "Update ›" — and none of it when offline, where
     the app is read-only.
  7. **The Budget's totals read as a block on the phone**, matching
     the web: tinted TOTAL IN and TOTAL OUT, a two-point rule above
     every total. The tints are the web's, flattened, because a phone
     cell is opaque.
  8. **The web's Saving/Debt amounts are gray.** This SUPERSEDES the
     2026-10-03 "white, not red" call — still not red, but white put
     them at the same weight as the item names and louder than the
     bills. `gray-400` is #9ca3af is the phone's `T.dim`, so the two
     clients now agree by number.
  9. **The transaction form can be swiped away**, and asks first if
     anything was typed. The guard lives on the screen rather than in
     the sheet, because the scrim, the back button and the swipe are
     all the screen's and a confirm that covers only Cancel is not a
     guard.
  10. **"Continue with Google" wears Google's branding** — the
      four-color G, the light theme by its numbers, approved wording.
      It was a bordered rectangle sitting under a real
      AppleAuthenticationButton.
  11. **Appearance left Settings.** The app is dark only, and a
      setting with no choice in it reads as a broken control. The
      shared About copy described it, so `AboutOnly` exists now — the
      per-block platform variant the 2026-09-24 audit asked for, built
      for the first line that needed it.
  12. **The key's junctions are filleted.** ~~Reverted in build 9~~ —
      see band G item 24; the artwork is build 5's again and a redrawn
      key is the owner's own project. The two generator bugs this
      found are still fixed and still worth the entry.

      Three strokes unioned by
      overlap met in four unfilleted concave corners; at 60pt, with
      iOS 26 tracing its own specular pass along the silhouette, a
      highlight that stops dead at a corner reads as a cropped bevel.
      Four computed arcs, and the icon check probes each old corner
      from both sides.

      Two things that fix broke and the script now catches: a wrapping
      group truncated the generator's non-greedy capture, so the
      layer shipped with an unclosed tag that Chrome repaired and
      actool refused; and that actool failure was being reported as
      "this machine has no Xcode", because the skip branch matched
      the word "actool" anywhere in the error. The check that exists
      to catch exactly that was swallowing it.

  **The audit after it: 136 mutations, 127 renderer tests, every test
  dying to at least one.** The first run reported THIRTEEN tests that
  nothing could reach and all thirteen were written that day — the
  fourth time that lesson has been learned here, so the 23 new
  entries went in rather than the lesson being written down again.
  The one survivor was not a missing test but a weak one: the date
  picker's dismissal guard, whose test only ever fired a dismissal
  with no date. The `!d` branch catches that on its own, so deleting
  the `type === "dismissed"` check killed nothing — and that check is
  the one that matters, because an Android cancel hands back whatever
  the wheel was showing. The test fires both shapes now.

  Built and uploaded to App Store Connect the same evening, from
  commit `99e1bf0`, runtime `0e61aaac…` — a new runtime, because the
  icon changed, so build 7 is superseded rather than updated.

- **1.0.0 (7) was built and submitted 2026-10-15.** The Sunday-priority
  setup fixes plus the ledger, form and Budget-order work, and two
  things from testing build 6 on a device: the icon's key back to
  build 5's size, and the scrub snapping back to the present on
  release.

  **THE SETUP BUGS ARE THE ones that mattered**, because every tester
  meets them first and two of them corrupted the forecast rather than
  just annoying somebody:

  1. Monthly bills from setup all charged on the day setup was run.
     `occurrenceDates` emits a rule's `startDate` verbatim as its
     first occurrence and only applies `dayOfMonth` from the second
     one, and `billRules` passed today. A bill whose day had already
     passed was therefore counted twice — once inside the balance
     setup asks for, once as a fresh charge. Rent had a quieter
     version of the same bug, hidden only because the anchor swallowed
     it.
  2. The first paycheck was assumed to be today. Paid this morning and
     the money is already in the balance, so the forecast runs a whole
     paycheck high; paid next week and every date is wrong. Setup asks
     now.
  3. Groceries were saved as a fixed bill despite the step asking for
     "a rough estimate". They carry `variable: true` now, which is
     what the Spending tab's whole comparison needs.

- **1.0.0 (6) was built and submitted 2026-10-14**, runtime version
  `957dfd71…`. It is the first build with the layered iOS 26 icon, and
  it carries every JS change from the same day in the binary — the
  rebuilt chart scrub, the Dashboard's three debt states and its add
  cards — so **no over-the-air update was published for it**: an
  update would have been byte-for-byte what is already inside.
  Build 5 stays on `cf6120cc…` and is superseded rather than updated,
  because the icon is a native change and native changes are exactly
  what the runtime version exists to keep apart.

- **1.0.0 (5) WAS TESTED ON A DEVICE, 2026-10-14.** Working, in the
  author's words: the native tab bar ("10/10"), haptics, the anchor on
  all four tabs, the read-only Budget, contributions with the right
  noun, the whole account manager (add, rename, reorder, delete, loan
  terms, asset kind, synced to the web), export, the six-screen setup
  flow with Back ("excellent"), the keyboards, and **both Google and
  Sign in with Apple on the device**. The fill/no-fill icon split
  "reads fine on glass" — keep it.

  Seven things came back, all fixed the same day and shipped over the
  air (no native change in any of them):

  1. **An ENGINE bug, so the web had it too**: deleting the newest
     checking reading left the deleted number as the anchor until a
     reload. Mutations now re-derive the anchor from the newest
     snapshot, which is what `assembleState` has always done. Two more
     paths had the same hole. A second bug fell out of it — a $0 seed
     dated today outranking a real back-dated reading. Both in the
     engine, both tested.
  2. Apple's signing key had **no services enabled** (see mobile item
     14), and a failed token exchange was invisible. Settings says so
     now.
  3. `apple_tokens` RLS confirmed, with the proving queries written
     into the SQL file.
  4. The web code box (ranked item 11).
  5. The anchor strip opens the Update balance sheet, from any tab.
  6. The accounts form asks for a balance on CREATE only.
  7. Sparklines 68pt -> 170pt, range still fitted.

- **1.0.0 (5) was built and submitted to App Store Connect 2026-10-13**,
  from this machine, non-interactively except for the one step that
  could not be. It is the first build with Sign in with Apple, the
  six-step setup flow, native tabs, haptics and `expo-updates`.
  Processing at Apple takes five to ten minutes; after that it appears
  in TestFlight for the internal group and **nothing about it has been
  seen on a device yet** — Liquid Glass, the tab icons, the setup flow
  on a real keyboard and the Apple sheet are all first looks.
- **Build numbers 3 and 4 are burned.** 3 failed at code signing (the
  App ID capability, above) and 4 was canceled once it was clear it
  would fail the same way. `autoIncrement` with `appVersionSource:
  remote` counts attempts, not successes.
- **The ASC App ID is `6822133130`, and it is deliberately NOT in
  `eas.json`.** Pinning it there makes `eas submit --non-interactive`
  work in one command — and it also **breaks over-the-air updates for
  every build that already exists**, which is a trap worth the space
  it takes to explain.

  The fingerprint runtime version hashes `eas.json` as a whole, submit
  profile included. Adding one bookkeeping field no native build has
  ever read moved the runtime version from `cf6120cc…` to
  `017b46f3…`, and build 5 — the only build in TestFlight — stopped
  being eligible for its own updates. Measured, by reverting the file
  and watching the hash come back.

  So the rule is: **submit config goes in at the same moment as a
  native change, never on its own.** A commit that already moves the
  fingerprint can carry it for free; a commit that does not, must not.

  **`EXPO_ASC_APP_ID` DOES NOT WORK — tested 2026-10-14.** With it
  set, `eas submit --non-interactive` still answers "Set ascAppId in
  the submit profile (eas.json) or re-run this command in interactive
  mode." So there are exactly two ways to submit:

  - **a pty with the cached Apple session**, which is what has been
    used for builds 5 and 6 and keeps `eas.json` clean. The only
    prompt is "Apple ID:", prefilled; one Enter, and the session in
    `~/.app-store` answers the rest with no password and no 2FA; or
  - **`ascAppId: "6822133130"` in `eas.json`**, which makes it one
    non-interactive command and moves the fingerprint — so it may
    only be added in a commit that is already producing a build, and
    the build produced must be the one that goes out.
- **1.0.0 (2) was installed on a real iPhone via TestFlight**, internal
  group "Team (Expo)", 2026-10-12. Google sign-in verified on the
  device with the native account sheet, and the emailed code verified
  on the same build.
- **EAS holds the credentials**: the distribution certificate and
  provisioning profile from the first interactive build, plus an App
  Store Connect API key named "[Expo] EAS Submit", Key ID
  **H69S428989**. So `eas build` and `eas submit` run non-interactively
  — with one exception, learned the hard way 2026-10-13.

  **An entitlement change needs an Apple login, once.** `eas build
  --non-interactive` does NOT sync capabilities: it printed "All
  credentials are ready" and built against a profile that predated
  Sign in with Apple, and Xcode rejected it. The fix is
  `eas credentials:configure-build -p ios -e production`, which logs
  into the Apple account (the cached session in `~/.app-store` was
  still good, so no password and no 2FA), syncs the capability onto
  the App ID and regenerates the profile. After that the build is
  non-interactive again. Budget one interactive step per native
  entitlement, not per build.
- **That key has Admin access and App Manager would do.** Low priority,
  and worth a note rather than a fix: the key can do considerably more
  than submit builds, and the blast radius of a leaked Admin key is the
  whole account. Narrow it when something else takes you into that
  screen.
- **Internal testers need an App Store Connect user account.** Family
  and friends therefore go in an EXTERNAL group, whose first build
  needs Beta App Review.

  **Test Information, ready to paste when that group is made:**
  Beta App Description — "Key Budget projects your checking balance
  forward from the rules you describe — your paycheck, your rent, your
  bills — and keeps that forecast separate from the balances you
  actually log, so the app never quietly blends what you planned with
  what happened." Feedback email: `support@keybudget.app`. Marketing
  URL and Privacy Policy URL: `https://keybudget.app` and
  `https://keybudget.app/privacy`.

  **Review notes, which are the part that prevents a rejection.**
  UPDATED 2026-10-13, because Sign in with Apple now actually ships
  and the setup flow replaced the guide as what a new account meets.
  Paste as is for build 3 and later:

  > No demo account is needed. Sign in with Apple, with Google, or
  > with a six-digit code emailed to any address you choose — all
  > three create or reach an account directly on the device. A new
  > account is taken through a six-step setup (pay, rent, bills,
  > groceries, checking balance, other accounts) and can skip it for a
  > three-step guide that does the same work one control at a time, so
  > the app's full function is available on the phone without visiting
  > the website. Account deletion is in Settings, at the root rather
  > than behind a submenu.
  > Bank connection is available only to invited users and isn't
  > available to reviewers; the app is fully functional without it.

  The last two lines were added 2026-10-30, owner's wording, because
  the App Store copy and privacy label now mention a bank connection
  and a reviewer who cannot reach it would otherwise ask to. REWORDED
  2026-11-16, the owner's call: no "beta" (it read as an unfinished
  feature, and since OTA 34 an account off the allowlist sees nothing
  of it on the phone). Was: "Bank connection is an invite-only beta for
  the developer's family and friends and isn't available to reviewers;
  the app is fully functional without it." This text lives only here:
  it has to be pasted into App Store Connect's App Review Information by
  hand.

  The standing rule that produced the old version still applies and is
  worth keeping: do not name a sign-in method before the build has it.
  A review note describing something the binary cannot do is a
  rejection of its own. Up to and including build 2 this note named
  only Google and the emailed code, correctly.

**Cloudflare**

- **`support@keybudget.app` is live**, routed to the author's Gmail by
  Cloudflare Email Routing, 2026-10-11. This is the App Store listing's
  support address and, later, the Google consent screen's. Worth
  knowing it is a forward and not a mailbox: replies come from the
  Gmail address unless something is configured to send as it.

**Platform behavior that is nobody's setting**

- **iOS one-time-code autofill DOES work with Gmail** — measured on the
  device 2026-10-11, the code appeared above the keyboard. This entry
  previously said the opposite, on the common belief that Apple only
  reads Mail.app; that was wrong and is corrected rather than deleted,
  because it is the kind of claim that gets re-asserted. The field still
  accepts a paste and strips whatever comes with it, which costs nothing
  and covers the cases autofill misses.

**Running Metro: `npm run mobile` from the repo root.**

`npx expo start` only works from `mobile/` — the root has no Expo in
it, and the error it gives is about a missing package rather than about
being in the wrong directory. Added 2026-10-11 after exactly that,
alongside `npm run mobile:ios`. Neither does anything `cd mobile` would
not; they exist so the wrong guess from the root is impossible rather
than merely documented.

**Vercel**

- `key-budget-app.vercel.app` is still a live origin and still in the
  Supabase redirect allow-list. Removing it is on the list: a second
  origin that can complete an auth redirect is a second thing to get
  wrong.

## 6. Migrations and conventions

All shape changes go through `engine/stateShape.js normalize()`, which runs on
every load and is **idempotent and deterministic** (fixed seed ids, never
`uid()`), asserted in the harness. Current migrations, oldest first:

1. item `tracker` field / preset `savings` → category.
2. `hasSeenOnboarding` absent + real data → treated as seen.
3. `trackerCategories` absent → legacy `roth/saved/brokerage/loans` seeded
   under the SAME ids (no item rewritten) for existing users; 3 fresh
   defaults for new accounts.
4. category `kind` absent → inferred (`loans` id / debt-sounding name → debt).
5. `accounts` absent → one checking account built from legacy
   `settings.checkInBalance/checkInDate`; items stamped with `accountId`;
   `accountSnapshots` seeded with that balance. (The Phase 1 mirror back
   into settings was retired in Phase 2; the legacy fields are stripped.)
6. `contributionLog` absent → `{}`. Deliberately NOT backfilled from ledger
   transactions: those are a forecast, and inventing a contribution history
   from a plan is exactly the error the feature exists to correct.
7. loan terms on a payment item → moved onto its debt category; item kept as
   a payment; a second configured item in the same category spawns its own
   category (`loan-<itemId>`); balance anchor seeded as `originalPrincipal`
   as of the payment's start only if the user never logged one.
8. `paidOverrides` → **dropped**, not carried (2026-10-02). Mark-a-bill-paid
   was deleted; the field is stripped from `parsed` explicitly, because
   `normalize()` spreads the parsed blob and would otherwise carry a dead
   field forward in every save forever. Nothing reads it, nothing is
   reconstructed from it, and no number changes except that bills a legacy
   state called paid now count in full — which is the point: they were
   already inside the verified balance, so zeroing them double-counted the
   anchor's job.
9. `overrides` absent → `{}` (2026-10-02). A brand-new field; nothing is
   backfilled, because an override is a deliberate statement about one date
   and no prior state could imply one.
11. snapshots sharing a date → **collapsed, later wins** (2026-10-02).
    Not a new rule: `upsertSnapshotByDate` in `mutate.ts` has enforced one
    balance per date on every write since that morning, and this applies it
    retroactively to data written before it existed. **An invariant living
    in a mutator can always be bypassed by data that predates the mutator.**
    Found by the entity backfill, not by the round-trip property, and the
    reason is worth keeping: duplicate keys survive happily in an in-memory
    array, so `assembleState` puts both back and the identity holds. Only a
    database primary key rejects them (Postgres 21000). This is the single
    best argument for the date-keyed entity id — it moves the invariant
    somewhere it cannot be bypassed at all.
10. per-owner containers holding nothing → **dropped** (2026-10-02).
    `monthlyActuals: { itemId: {} }`, `balanceSnapshots: { catId: [] }` and
    the rest: deleting the last entry under an owner left the owner behind,
    where it rode along in every save forever. Nothing in the app enumerates
    these maps by key, so an empty container is indistinguishable from
    absence to every reader — it was only ever distinguishable to a
    byte-comparison. **Found by the entity round-trip over a real blob**:
    `splitState` emits no row for an empty container, so `assembleState`
    could not put one back. Not one of the nine fixtures before it contained
    one, which is exactly why they missed it; the golden diff for this
    migration is additions only.

Conventions worth knowing before touching numbers:

- **Dates are LOCAL calendar dates, never instants.** Every `YYYY-MM-DD` in
  the app goes through `toISODate(d)` (`model.js`), which reads the Date's
  local components. `toISOString().slice(0, 10)` converts to UTC first and is
  always wrong here: west of UTC it rolls "today" over in the evening (after
  8pm Eastern the app believed it was tomorrow — wrong current month, wrong
  Dashboard "now", wrong projection endpoint), east of UTC it shifts a
  local-midnight date back a day. The harness asserts this timezone-
  independently and the suite is run across UTC−5 … UTC+14.
- **"Today" is the clock; the balance chain is anchored to the verified
  date.** Current month, Dashboard "now", contribution years, the variable
  spending window, and horizon labels use the real date. Which events count
  toward the checking projection is anchored to `accounts[0].balanceAsOf`.
- **Budget columns are whole calendar months**; event generation for the
  Budget runs to the end of the horizon's month (`endOfMonthISO`), so a bill
  due late in the last month isn't dropped.
- **Snapshot day semantics differ by kind, on purpose:** an *asset* snapshot
  is end-of-day (a same-day deposit is already in it; `progress.js` uses `>`);
  a *loan* snapshot is start-of-day (a same-day payment still counts;
  `loans.js`). The loan convention is what lets a migrated origination seed
  reproduce the previous projection to the cent.
- **Loan progress has two cases** (`computeLoanProgress`). Never above
  principal: `1 − owed/original`, unchanged. Ever above principal (interest
  outran payments, which an unsubsidized loan does from day one): the
  denominator becomes `peak` — the most that loan has ever been worth owing —
  and the numerator is measured from `bestOwed`, the lowest balance logged
  **on or after the peak snapshot**, which is what keeps the bar monotonic
  (a no-payment month of interest can't walk it backwards; the minimum only
  falls). The branch keys off `peak`, not today's balance, so crossing back
  under the original principal can't jump the bar backwards by swapping
  denominators. `bestOwed` was the all-time minimum until 2026-10-19, and
  that made the bar go UP when a new high was logged: the denominator grew
  while the numerator sat still (peak $2,302.73 / best $2,154.65 = 6.43%;
  log $2,400 and it read 10.22% for owing more than ever). A new
  high-water mark is a new starting line — it reads 0% from there. While
  owed > borrowed the card replaces "of $X" with `owed · borrowed · accrued
  interest`; that third figure is `owed − borrowed`, i.e. interest net of
  anything already paid, since payments made before the earliest logged
  balance aren't knowable.
- **Loan projections anchor to the last logged value** (+ interest − payments
  since) and self-correct on every log. Nothing invents a "today" snapshot.
- **"Contributed" is logged, never derived** (`computeLoggedContributions`,
  2026-09-18). It used to sum ledger transactions tagged to the category —
  but the ledger is a forecast, so that was *planned* contributions wearing
  the label of a fact, the same error as the projected line. Contributions are
  now logged one entry at a time and nothing else counts. An account with no
  entries reports `logged: false` and the card shows "—", never `$0.00`:
  zero-because-unrecorded and zero-because-you-contributed-nothing are
  different claims and must not look alike (a 401k deducted pre-paycheck is
  the motivating case). Entries carry `source` ("manual" today) and an
  optional `externalId`, which is the slot a Plaid/bank import drops into —
  imported contributions are the same shape, not a parallel system.
- **A deleted category orphans its transactions; it never reassigns them.**
  `generate.js` resolves an unknown category to `direction: "out"`, and the
  harness asserts a delete leaves every event, ledger row and budget column
  byte-identical. The subtle half was in the UI: a controlled `<select>` whose
  value matches no option falls back to `selectedIndex 0`, which is `Income`,
  so an orphaned OUTFLOW *displayed* as income and was one click from becoming
  it. EventForm now renders an explicit "Uncategorized (deleted)" option.
- **Assets have no projection, deliberately** (removed 2026-09-18). They used
  to carry "last snapshot + contributions since" as a dashed line and a
  "vs. projected" stat. For a cash account that's arithmetic the user can do
  in their head; for anything market-exposed it conflates market movement
  with transactions that were never recorded, so the variance described
  neither. The balance history already answers "is this growing the way I
  expect", and `computeContributionsByYear` is the honest companion stat.
  `computeCategoryHistory` is now just the sorted balance history — the
  removal went all the way into the engine so a card can't render a
  projection that no longer means anything.

  **The old asymmetry note no longer describes the UI.** It used to read
  "loans keep their projected line, don't tidy up by stripping both."
  Neither card draws a projection now: the amortization chart was removed
  from the loan card on the user's call (2026-09-28), because they didn't
  want it — not because the math stopped being sound. The asymmetry that
  remains is at the ENGINE level, and it is still intentional:
  `computeCategoryHistory` genuinely no longer computes a projection for
  assets, while `computeLoanHistory` still computes `expected` for loans and
  the harness still asserts it. That is deliberate — amortization is real
  math about a known quantity, the loan card's history list still shows
  `expected` per entry, and restoring the chart is a render change rather
  than a re-derivation. So: don't delete the loan-side math to "match" the
  asset side, and don't reintroduce an asset-side projection to "match" the
  loan side.
- **Nothing logged anywhere changes a forecast number** (2026-09-19). A
  variable item's logged monthly actual used to substitute into the event
  stream, split across that month's instances — so a $150 biweekly rule with
  $150 logged for a two-instance month rendered as two $75 rows, and editing
  the rule appeared to do nothing for that month. Removed: `makeEvent` always
  uses the rule's amount, and the even-split machinery went with it. The
  Ledger and Budget are the forecast and are built from rules alone, exactly
  like logged balances and logged contributions never write back either.
  `monthlyActuals` is untouched and is what the Spending tab compares against
  `computeMonthVariance`'s rule-derived expected. One consequence worth
  knowing: loan amortization reads payments from `buildAllEvents`, so it now
  amortizes the PLANNED payment rather than the logged one — reality for a
  loan comes from its logged balance, which is the anchor anyway.
- **Every web Spending card uses the same columns** (2026-11-11, the
  owner's report, web only). Each card's table was auto-layout, so it
  sized Month / Expected / Actual / Difference from its own contents, and
  Electric, Gas, Groceries and Discover Bill each put the numbers
  somewhere different. Now it is `table-fixed` with one `<colgroup>` in
  every card: Month takes what is left, and Expected (7rem), Actual
  (8rem, for the 6rem box) and Difference (7rem) are fixed, so the
  columns run straight down the page like one table. A 30rem minimum
  keeps Month readable; narrower than that the card scrolls sideways, as
  it already could. `scripts/drive_spending_columns.mjs` measures every
  card's header and row cells on the real page at 1100px and 640px and
  requires the same edges everywhere. It fails on the old markup. The
  phone's Spending tab is unchanged.
- **The Budget grid's starting-balance row is labeled with the account's
  name**, but the CSV export writes the fixed label `Checking` because
  `parseBudgetCSV` keys that number off the label. It also accepts the older
  `TD checking`, so exports taken before the rename still import.
- **Display preferences are per device, never in `state`** — the theme
  (`theme.js`) and the collapsed/expanded hero and debt section
  (`devicePrefs.js`: `hero-collapsed`, `debts-expanded`) live in
  localStorage. They never sync, never conflict between devices, and never
  count as a change worth writing to Supabase.
- **Color does three jobs and they do not overlap** (2026-10-06,
  `engine/palette.ts`). This REPLACES the role palette of 2026-10-03, which
  derived a hue from what the money was doing. Roles still exist and still
  decide things — red versus plain, which categories can carry a cumulative
  column, how the Budget sections — but **nothing derives a hue from a role
  any more.**

  | Job | Color | Means something? |
  |---|---|---|
  | Charts and brand | brass, one hue | no — rank, in the pie only |
  | Dashboard account cards | five cool hues by card POSITION | **no** — decoration that helps scanning |
  | Direction | green in, red out, plain for money kept | **yes**, and it is the only one |

  **Why the role palette came out, when it passed every check it was given.**
  It did pass: seven hues, all-pairs ΔE across four vision types, a CI gate.
  The failure was upstream of the numbers — asking color to carry a
  TAXONOMY at all. Seven hues is seven things to learn before the app means
  anything, and three days in, the person who commissioned it still could
  not read the Ledger. A chart in one hue says "these are shares of one
  total", which is the only claim a spending chart has to make; the label
  beside each slice already says which share. Note the shape of this one for
  later: a system can be internally correct and still be the wrong system,
  and no amount of validating the hues would ever have surfaced it.

  **THE PIE IS TOP FOUR PLUS OTHER, and that is a trade made on purpose.**
  Brass holds four distinguishable steps: measured ΔE2000 on the worst
  adjacent pair, seven steps came out 4.1–4.5 and four steps 8.1–10.9. On
  the author's own data that folds Groceries, Gas and Discover Bill into
  Other — a real loss of detail in the pie, accepted because four wedges
  you can tell apart beat seven you cannot. Bills and one-offs still break
  out by item, and Other still opens in the legend.

  **TWO FOLDS, NOT ONE, and getting this wrong was caught by looking at
  the rendered bar rather than the diff.** The engine folds at 8, which is
  the BAR's row count and is unchanged — the bar is the full view, every
  row sits beside its own label and its own length, and one flat brass has
  no ramp to run out of. The pie folds AGAIN, in the view (`foldForPie`),
  to four plus Other. Moving the single cap to 5 would have cut the bar to
  four rows as well, removing the view you turn to when the pie is too
  coarse — which is the only reason a coarse pie is acceptable. A chart
  toggle must change how much is DRAWN, never the data. `foldForPie`
  flattens any Other it is handed rather than nesting, so `children` is
  always one level deep and "Other (n)" counts real slices.

  **Card color is decoration, stated as such.** Assigned by card order,
  cycling, alternating light and dark steps so neighbors never sit close.
  It says nothing about the account. Loans take NO card color — gray line,
  no dot — so five loan cards look alike; acceptable because the Debt
  section collapses to one card by default and each card inside is
  labeled. Checking has never had a hue and still does not.

  **Red is money GONE — and the two tabs answer that differently on
  purpose.** The LEDGER reds every outflow, savings transfers and loan
  payments included: it is a running balance read down a column, and what
  matters there is that the money left the account. The BUDGET prints
  saving and debt rows in a MUTED GRAY: it answers where the month's money
  WENT, and "saved" and "spent" are genuinely different answers to that
  question. One rule was tried across both from 2026-10-06 and the Ledger
  half was reverted on 2026-10-08 after living with it — a plain $300
  beside a red $112 made the plain one look like it was not coming out.
  `isRetainedOutflow` is the Budget's rule only, and says so.

  The gray **supersedes the 2026-10-03 call of "white, not red"**
  (2026-10-15, after a device pass). Still not red. But white put those
  rows at the same weight as the item names beside them and louder than
  the bills, which is the opposite of what the distinction is for. The
  phone had drawn them in `T.dim` (#9ca3af) all along, and Tailwind's
  `gray-400` is the same value, so the two clients now agree by number.
  Light mode uses `gray-500`, because `gray-400` on white is not
  readable.

  **The gate enforces the thresholds under every vision type, with no
  exemptions.** Adjacent steps of the brass ramp >= 8.0, every pair of card
  colors >= 9.0, measured in ΔE2000 under normal, protan, deutan and
  tritan; every chart, card and direction color >= 3:1 on both surfaces it
  can land on. Monotonic L* on the ramp is asserted ON TOP of the ΔE floor,
  not instead of it: lightness is the one channel no dichromacy touches, so
  it is what guarantees the ORDER survives, which a ΔE number does not say.

  Measured 2026-10-06: brass ramp worst adjacent pair 10.9 dark / 8.1
  light; card set worst of ALL pairs 9.2 dark / 10.7 light; lowest contrast
  3.16:1. Direction measures 5.5 under deuteranopia, which is the classic
  red/green collapse and is legal only because color never carries it
  alone — the sign, the column and the label all repeat it.

  **The gate's instrument is itself under test.** `tests/cvd-reference.test.mjs`
  checks every pair the gate measures against coloraide 8.13 — three
  simulation models, and exact agreement with Viénot — and runs in
  `npm test`. It exists because the simulation was silently wrong for a
  day; see the decision log.

- **Where color appears at all.** Chart marks, the Dashboard's account
  lines and their label dot, and amounts (red/green). NOT on the hero,
  section headers, chrome, the tab bar, ledger row names, ledger column
  headers, calendar dots, the category manager, or the Budget's rows —
  every one of those carried a role hue until 2026-10-06 and none of them
  needed one.

- **RULE: any view that orders categories by value must not rest identity on
  color alone.** The relief is inline labels — the category's name next to
  its mark, not only in a legend. With one hue in the charts this is no
  longer a near miss to be managed but the load-bearing mechanism: the pie's
  ramp says rank and nothing else, so the label IS the identity.

  A related case, same rule: a mark too small to hold a label (a dot, a
  sparkline point) must not be the only place a fact is stated. Such a mark
  may indicate presence or density, but the identity behind it has to be
  reachable as text — a tooltip, a detail panel, an adjacent list. The
  calendar's day dot is the worked example, and since 2026-10-06 it is
  honest about it: secondary-text gray, claiming only "something happens
  here", with the day detail listing every transaction in words. Since the
  2026-10-17 rebuild there is ONE dot per day rather than one per
  transaction — the cell's room went to the balance, and "something here"
  is the whole of what a row of dots was ever able to say.

- **Colors are inline styles** (`pieFill`, `barFill`, `cardColor`), never
  runtime-built Tailwind class names — the JIT scanner can't see those.
- **A logged actual never changes a forecast number.** It is kept for the
  Spending tab's comparison and nothing else. (This bullet used to contrast
  actuals with "mark paid"; mark-paid was deleted 2026-10-02.)

## 7. Tabs and features (default order: Dashboard · Budget · Ledger · Spending)

Tabs are **underline-style**: no box, no border, the active one carrying a 2px
bottom accent and heavier weight (inactive tabs hold a transparent rail of the
same width so selecting one shifts nothing). This replaced a folder-seam
treatment — an active tab with `border-b-0` merging into a panel with a square
top-left corner — which only ever worked for three of the four tabs. Ledger,
Budget and Spending render an attached panel; the Dashboard renders free-
floating cards and so read as a boxed pill with nothing to connect to, and
needed a Dashboard-only top gap to stop the two colliding. An underline reads
the same whatever sits below it, so the special case is gone, the three panels
are now fully rounded, and the header carries one less bordered container.
`model.js` is also the wrong place to look for the tab list now — it is
`model.ts`.

Tabs are drag-reorderable on desktop (`settings.tabOrder`, persisted; the app
opens on the first one). HTML5 drag never fires from a touch drag, so phones
get plain tabs on purpose — a stray drag mid-scroll would be worse than no
reordering. `TABS` in `model.ts` stays the authority on which tabs exist and
`sanitizeTabOrder()` repairs a stored order on every load (drops a tab that no
longer exists, appends one added since, collapses duplicates), so adding a
fifth tab never needs a migration.

- **Ledger** — every projected transaction, dated, with a running checking
  balance; month headers; optional per-category cumulative columns
  (checklist picker); per-occurrence amount overrides (below);
  multi-select delete; per-item color override; projection horizon slider.
  **Every delete from the Ledger asks first** — the row's ✕ and the batch
  alike, in `ConfirmDialog` (2026-10-29, see the roadmap entry).
  **The Ledger projects at most 12 months** (`LEDGER_MAX_MONTHS`), against
  the Budget's 36: nobody plans transaction-by-transaction two years out, so
  most of the old range was dead slider. The cap is applied on READ, by
  `ledgerHorizonOf()`, not by migrating stored data — shortening a cap must
  not rewrite a horizon the user saved. Every reader goes through that one
  helper (the slider, `computeLedger`, the spending chart), so they cannot
  disagree about the window, and the next drag writes a value back in range.
  **Per-occurrence overrides.** `overrides: { [ruleId]: { [ISODate]: amount } }`
  — "Electric is $112 as a rule but $180 in July." This is FORECAST data (the
  user editing the plan, not importing an observation), so principle 1 is
  untouched. `makeEvent` substitutes the amount and flags the event
  `overridden`, which the Ledger and Calendar mark `· edited`: an amount
  that disagrees with its own rule looks like a bug without a marker.

  Clicking a Ledger row opens the edit form with the scope chosen UP FRONT —
  **This date** / **Every time** — not Google Calendar's edit-then-ask. Most
  of this form's fields (name, cadence, dates) mean nothing for a single
  occurrence, so asking afterwards would let someone change the cadence and
  then be asked "only this date?". Choosing first lets the form show the
  restriction instead of springing it: in occurrence scope only the amount
  is offered, Delete is hidden (it removes the whole rule, which is not what
  that scope means), and "Remove this date's override" sits with the amount
  it affects.

  **The default is This date**, and the reason is worth keeping because a
  future pass would flip it: the two mistakes are not symmetric. Defaulting
  to the rule means someone fixing one month silently rewrites every month,
  including ones already reconciled — quiet and hard to spot. Defaulting to
  the occurrence means someone meaning the rule fixes one month and notices
  next month. **The recoverable error is the one that should happen by
  accident.** A one-off row gets no control at all; it is already a single
  occurrence.

  Overrides are keyed by DATE and never remapped. Editing the rule — amount,
  name, anything — leaves them alone, which is the whole point: an override
  is a deliberate statement about that month. But moving the rule's day
  means it no longer LANDS on an overridden date, and that date reverts.
  That is never silent: `orphanedOverrideDates()` is checked before the save
  and the form names how many dates would stop applying, with a
  "Save anyway". The overrides themselves are kept, not deleted, so moving
  the rule back restores them. Remapping into the new day was rejected — it
  guesses at intent and has no meaning at all for weekly or biweekly rules.

  Rows carry no mark of their own: the role dot added 2026-10-05 came out
  again on 2026-10-06 with the rest of the role palette, and the column
  headers lost their hue at the same time. What role still decides on this
  tab is whether the Out amount is red. The **Cumulative columns** picker offers
  only categories this window actually steps, plus any already switched on
  — see the decision log. It sits directly above the table rather than in
  the toolbar: it is list-only and does nothing to the Planned spending panel,
  so placing it over that panel implied a relationship that isn't there. The
  horizon slider stays in the toolbar because it genuinely drives both.
  A **List / Calendar** toggle switches the rendering (`CalendarView.jsx`,
  per device via `devicePrefs`, `ledger-calendar`). **REBUILT 2026-10-17
  AROUND THE RUNNING BALANCE.** Each cell used to show the day's NET —
  "+2,400" on payday — which is true and is almost nobody's question. What
  people open a calendar for is where their checking balance LANDS on a
  given day, and that was the one thing the grid refused to say: the
  running balance was list-only, on the reasoning that a 7-column cell has
  nowhere to put it. It has room for one number, and this is the one.
  So a cell is now: the day, ONE neutral dot if anything happens that day,
  and the **projected end-of-day checking balance**. Net is gone from the
  grid and from the day detail, which now leads with "Balance after:" and
  the exact figure. The arithmetic is shared with the phone in
  `src/engine/calendar.ts` and the words in `src/content/calendar.ts`, so
  the two clients cannot drift; `buildCalendarMonth` walks the LEDGER'S OWN
  rows, so the grid and the list cannot disagree about a number either.
  Three dates, deliberately separate — see the file's header: **today** is
  the device's current date and is never derived from the anchor;
  **`balanceAsOf`** is where the forecast starts, and days before it are
  dimmed and carry no number; **the ledger horizon** is where it stops, and
  days after it are dimmed too. Today is a bold underlined number, the
  selected day is the cell's border and fill — two marks, never one.
  Opening the calendar selects today. ~~**NO WARNING TINTS**: a negative
  projected balance is a minus sign and nothing else, because coloring the
  low days turns a map of where the money goes into a verdict on it.~~
  **Reversed 2026-11-02 by the owner**; see ROUND THREE below.
  Cumulative columns and multi-select hide in calendar mode, being
  list-only concepts.
  **ROUND TWO, 2026-10-17 (OTA 2).** The first round was legible and
  flat. Now: the day number is the muted one and the BALANCE is in
  ink, because the balance is what the cell is for. A day that moves
  the balance reads bright and a quiet day reads dim, since a quiet
  day's number is carried over from the last day that moved. Under
  the balance, on days that moved, the step it made — signed and
  colored, with a true minus (U+2212) because it sits beside a plus
  in tabular figures. **The net is DERIVED FROM THE BALANCES EITHER
  SIDE, never re-added from the rows**: two numbers in one cell
  computed two ways is two numbers that can disagree, and this one
  sits directly under the other. A quiet day has `net: null` rather
  than 0 — zero and "nothing happened" are different sentences, and
  the cell says the second by staying empty.

  The dots are **one per direction**: red when something leaves,
  green when something arrives, both on a payday that also pays a
  bill. That is not a reversal of the no-warning-tints rule above —
  that rule is about the BALANCE, and it stands. Direction of flow is
  the red and green every amount in this app already wears, and it is
  a fact rather than a verdict. Identity still never rests on color:
  both clients' accessibility labels say "money in" / "money out" and
  "up $X" / "down $X" in words, and the web cell lists the items.

  **THE WEB CELL ALSO LISTS THE DAY'S ITEMS**, up to four by name and
  amount, then "+N more". It is three times the phone's width and was
  mostly empty; the phone's 49pt cell could not hold a name and does
  not try.

  **COMPACTED 2026-10-17 (OTA 5), WEB ONLY**, because a month plus
  the detail panel did not fit a laptop — measured at 1440x800, the
  panel ended **416px below the fold**. Four changes: the cell is
  `flex flex-col justify-start` (a button CENTERS its content
  vertically in Chrome, so the `align-top` it carried was a
  table-cell property doing nothing, and every quiet cell floated in
  the middle of a 132px box); `min-h` is what a quiet day needs, 48px,
  and a busy row grows past it on its own, which is how a grid row
  already works; the gaps between cells, above the weekday header and
  around the panel are all tighter; and **the net moved onto the
  balance's line**, which was worth ~11px on every busy row.

  **ROUND THREE, 2026-11-02 (OTA 20), both clients.** The owner's six
  items, all decided by him:

  1. **A legend**, one gray line under the grid: "Checking balance at
     end of day · future days are projected" (`CALENDAR_COPY.legend`).
     No dots in it; the day card explains those.
  2. **Zero is gray.** A $0 occurrence (one date edited to $0) showed a
     red "−$0.00", and a day whose ins and outs canceled showed a green
     "0". Both claimed a direction nothing moved in. `netTone` (whole
     dollars, the cell's precision) and `rowTone` (cents, the card's)
     in `engine/calendar.ts` decide it for both clients. A $0 row also
     **loses its sign** ("$0.00", via `rowSign`) and **lights no dot**:
     `hasIn`/`hasOut` now count only rows that move money. It is still
     listed. The labels say "no net change" for a zero day.
  3. **A balance below zero is red**, in the cell and in the card,
     projected or logged (`isOverdrawn`: a cent under counts). This
     reverses the no-warning-tints rule above: scrolling ahead, a
     projected overdraft has to stand out, and a minus sign in a grid of
     figures did not. The Ledger list is unchanged; it already did.
  4. **Phone: a tap brings the day card into view**, scrolling the
     Ledger's list by exactly the overflow and not at all if the card
     already fits (`mobile/lib/reveal.ts`; a card taller than the view
     brings its TOP in). The visible area is the screen's box minus
     `useTabScrollInset()`, the same number the content pads with, so
     the two cannot disagree. Only a tap reveals: opening the tab or
     paging a month never scrolls.
     **The card never shrinks within a month** (both clients): it keeps
     the tallest height it has had as its minimum, and paging months
     starts over. A fixed minimum would still shrink after any day
     busier than it, and the jump this fixes is exactly that: scrolled
     to the bottom, a busy day then a quiet one made the page shorter
     and pulled it down under the finger. **The web had it too**,
     measured at 64px on the fixture, so it got the same rule.
  5. README brought up to date (connected checking, the privacy page,
     the stack, current test counts).
  6. **"Balance after:" is now "Checking balance after:"**. Measured
     in SF Pro: the label is 134.2pt at 12pt and "-$123,456.78" is
     150.3pt at 22pt bold tabular, so with the 8pt gap the line is
     292.5pt in the 313pt a 375pt phone leaves inside the card. If a
     larger text size ever overflows it, the label truncates and the
     number never does.

  Covered by `tests/calendar.test.mjs` (tones, dots, reveal, copy),
  `mobile/__tests__/calendar-ink.test.tsx` (six of its seven fail
  against the old component; the seventh is the shared label) and
  `scripts/drive_calendar_ink.mjs` (11 checks, web, in a browser).

  **AMENDED 2026-11-02 (OTA 21), the owner's call after seeing OTA
  20:** the minimum height moved OFF THE CARD and onto the space the
  card sits in. On the card, a quiet day after a busy one drew a big
  empty bordered box, which looked broken. Now the card is exactly as
  tall as what it says, and a wrapper under it (`calendar-day-space`,
  both clients) keeps the page's length with invisible space. Same
  rule otherwise: the tallest this month, reset on a month change. The
  web drive checks all three: the page did not move, the quiet card
  is shorter than the busy one, and the space held the busy height.

  **`scripts/drive_calendar.mjs` failed on the 1st to the 3rd of every
  month**, found 2026-11-02. Its history checks need a logged day
  before the as-of date in the month on screen. The fixture logs on
  the 1st and dates the as-of two days back, so until the 4th there is
  none. Now the history half runs on the newest month that has one
  (this month from the 4th, last month before that) and pages back to
  today's month afterward. The dimmed-day checks stay on today's
  month, where they hold on any date.

  **AMENDED AGAIN 2026-11-02 (OTA 22), the owner's call after OTA 21:
  a tap moves the page to the best spot for the day's card, EITHER
  WAY.** Item 4 above only ever scrolled down, by the overflow, so
  going from a busy day to a short one left you scrolled down past a
  calendar that no longer needed it. The target now is the lowest
  scroll position at which the whole card is visible above the tab
  bar, zero if it fits with the calendar at the top, and a card taller
  than the view still aligns its top (`revealTarget`, moved to
  `src/shared/reveal.ts` because the web uses it too). The space under
  the card stays: it is what lets the move back up animate instead of
  snapping. Opening the tab and changing month still never scroll.

  **The web got it as well**, since it had the same leftover scroll
  once the space under the card existed: a click scrolls the window
  smoothly to the same target, with a 16px gap at the bottom like the
  phone's gap above its bar.

  **A bug found on the way, on both clients:** the reveal was armed by
  a flag and fired by an effect keyed on the picked day. Tapping the
  day ALREADY picked changed nothing, so the effect never ran and the
  flag stayed armed, to fire on the next month change, which must
  never scroll. Both now count taps instead, so every tap fires once
  and nothing else does. Caught by the web drive, whose busiest day
  was today; pinned by a phone test that fails against OTA 21.

  **AMENDED A THIRD TIME 2026-11-03 (OTA 23), the owner's call after
  OTA 22: the space under the card is held ONLY WHILE THE PAGE
  MOVES.** It kept the month's tallest height for good, so after the
  glide you could scroll down into a big empty area under a short
  card. Now a tap holds the space at the height it had just before
  (so the page does not shrink under the finger, and the move up
  still animates), and lets go once the scroll settles. The page then
  ends just below the card. The card itself is still only as tall as
  its content. Paging a month lets go too, and still never scrolls.

  - **Settled**, web: `scrollend` where the browser has it, otherwise
    (and as a backstop) scrollY unchanged for 150ms. Phone: the list
    reached the target, or has not moved for 200ms (a finger took
    over). Both cap at 1.5s, so the space is always let go. A tap that
    needed no scroll lets go at once.
  - **A newer tap supersedes an older one**, hold and all: the first
    tap's scroll ending does not release the second's.
  - **Letting go cannot move the page.** At the target the card's
    bottom sits on the visible bottom, and what is under it is the
    page's own padding: on the phone exactly the tab inset, on the web
    `main`'s `pb-16` (64px), the same on every tab. So the page is
    never past the new end.
  - `revealCard` hands the calendar a `settled` callback:
    `reveal(box, settled)`.
  - **Tests:** `drive_calendar_ink.mjs` now has 22 checks. Midway
    through the glide the space still holds the busy height. Once
    settled it hugs the card, the page is still at the spot, and all
    that is left to scroll is the page's own padding less the 16px
    gap. Two of those checks fail on the OTA 22 code. On the phone
    there are four jest tests: the hold at the tap, the release on
    settled, a superseded tap not released by the first one settling,
    and no hold without a list. The phone's settle timing itself can
    only be seen on a device.

  `scripts/measure_calendar.mjs` is the measurement, and it checks
  three months rather than one, because "it fits" is a claim about
  the worst case somebody will actually meet:

  | case | result at 1440x800 |
  |---|---|
  | a typical five-week month | **fits, 43px to spare** |
  | ...with a five-item day | **fits, 2px to spare** |
  | a six-week month | **73px over** |

  **A SIX-WEEK MONTH CANNOT FIT, and that is arithmetic rather than a
  missing optimization.** 403px of the viewport is spent above the
  grid — the app header, the action row, the account strip, the tabs,
  the toolbar and the Planned spending panel — and the detail panel
  is ~90px. That leaves ~307px for six rows: 51px each, which is
  exactly a quiet row with nothing in it. Any month where one day has
  a transaction is over. The lever is above the calendar, not inside
  it: hiding the Planned spending panel in calendar mode would return
  ~51px, most of a row. Not done, because that is a product call
  about a panel somebody may want beside the grid.

  **ROUND THREE, 2026-10-17 (OTA 3).** Three changes, and the first
  one is a rule.

  **PAST DAYS SHOW LOGGED HISTORY AND NOTHING ELSE.** They were blank
  before the anchor, and they could have been filled by running the
  rules backwards — the result would be fiction. A rule says what is
  SUPPOSED to happen; the past is what did. So a past cell holds one
  checking snapshot the user actually recorded, or nothing.

  **THE CELL IS JUST THE NUMBER**, exactly like every other cell. It
  wore a small "logged" tag for one round and that came straight back
  out (owner's call, same day): a second thing to read in a 49pt box,
  in a grid whose whole job is to be scanned. **The distinction lives
  in the detail panel**, which says "Logged balance:" rather than
  "Balance after:" — a different sentence, not the same one about a
  different number — and in both clients' accessibility labels, for
  anyone who cannot see the grid at all. `calendarMonths` reaches back over the snapshots
  too, or the months holding the history would not be reachable at
  all. **WE NEVER SHOW INFERRED HISTORY** — owner's rule, and the
  test that holds it asserts a past day a monthly rule WOULD have hit
  is still blank.

  `dim` now means "nothing real here" (outside the forecast AND
  nothing logged) and `outsideForecast` means what `dim` used to.
  Three fields, each saying one thing, because a past day with a
  reading is outside the forecast and must not be faded.

  **EVERY BALANCE IS IN THE SAME INK**, busy day or quiet. Round two
  dimmed the quiet ones and that read as two kinds of balance; the
  dots and the +/− line are what tell a quiet day from a busy one.

  **THE WEB CELL LISTS FOUR ITEMS**, not three. At three, a day with
  four spent a line saying "+1 more" instead of showing the fourth —
  strictly less information in the same room.

  `buildCalendarMonth` takes ONE OBJECT now. Four of its seven
  arguments were ISO date strings, so swapping the anchor and today
  type-checked cleanly and produced a calendar wrong about which day
  is which — the exact bug the three-dates note exists to prevent.

  The phone's cell number is shortened — "2,545", "12.3k", no sign and no
  cents (`cellAmountCompact`); the web's is "$2,545" (`cellAmountFull`).
  MEASURED, not guessed: the deployment target is iOS 16.4, so the
  narrowest device is 375pt (iPhone SE 2nd gen / iPhone 8; nothing 320pt
  gets past iOS 15), the cell is `floor((375 − 32) / 7)` = 49pt and 43pt
  usable. In SF Pro with tabular figures at 11pt the widest string the
  formatter can produce for a real balance, "-9,999", is 36.6pt, and the
  absurd billion-dollar "-1000m" is 42.9pt. At 12pt the second overflows.
  The formatter ROUNDS BEFORE IT BANDS, which is not a detail: the other
  way round gives "100.0k" at $99,950 and "1000k" at $999,600 — seven
  characters in a cell measured for six.

  **AMENDED 2026-11-07, the owner's call: the phone's cell BALANCE has a
  dollar sign, like the web.** "$2,864", "-$10", "$12,345", "-$1,234",
  whole dollars (`cellBalancePhone`). It is the same string as
  `cellAmountFull` below $100,000; from $100k up it is the short form
  with a sign ("$250k", "$1.3m"). The red/green +/- line underneath is
  unchanged: `netAmountCompact`, no dollar sign. That line is now the
  only thing using `cellAmountCompact`.
  THE TEXT SHRINKS, IT IS NEVER CUT OFF: one line,
  `adjustsFontSizeToFit`, `minimumFontScale` 0.75. The measurements
  were taken again in SF Pro, 11pt, tabular figures (macOS NSFont, the
  same face; it reproduced the old 36.6pt and 42.9pt exactly). The text
  room is 41pt on a 375pt phone: 49pt, minus 3pt padding each side,
  minus a selected cell's 1pt border each side.
  - "$2,864" is 38.3pt and fits as is.
  - "-$1,234" is 43.5pt and draws at 0.94.
  - "$12,345" is 45.3pt and draws at 0.91.
  - "-$99,999" is 50.5pt, the widest, and draws at 0.81 (about 8.9pt).
  - In full digits, "-$1,234,567" is 67.9pt and would need 0.60
    (6.6pt), which nobody can read. That is why the short form starts
    at $100k ("-$999k" is 39.3pt).

  `tests/calendar.test.mjs` checks the strings, and checks that every
  shape of 7 or more characters the formatter can produce has a
  measured width that fits at the 0.75 floor. A new shape fails until
  someone measures it. `mobile/__tests__/calendar.test.tsx` checks the
  dollar sign in the cell, the bare +/- line, and the fit props.

  **AMENDED 2026-11-07, the owner's call: on the PHONE the legend under
  the grid ("Checking balance at end of day · future days are
  projected") is white (`T.text`), not gray.** Its size (10) and
  position are unchanged. `calendar-ink.test.tsx` checks it. The web
  legend is gray: `99b5edc` made it white too, and the owner reverted
  that the same day. `CalendarView.jsx` is exactly what it was before
  `99b5edc`.

  **AMENDED 2026-11-11, the owner's call, PHONE ONLY: a swipe turns the
  month, and the month follows the finger.** The grids for the months
  before and after are drawn either side of the one shown, off screen,
  on one strip. A sideways drag pulls the next month in beside this one
  as the finger moves. Let go past a fifth of the width, or flick
  (0.3pt/ms), and it slides the rest of the way in 280ms; otherwise it
  slides back. Past the first or last month the grid moves a third as
  far as the finger and comes back. The ‹ › arrows slide the same strip
  the same way. The title, the picked day (the 1st) and the card change
  when a slide lands, as the arrows did on the tap. Details:
  - THE STRIP IS POSITIONED BY MONTH, NOT BY SLOT. Month i sits at
    i × width and the strip is moved to −i × width. When a slide lands
    and the neighbors are redrawn around the new month, the strip is
    already in the right place, so nothing has to be reset. A reset
    would leave one frame where the reset and the redraw disagree, which
    is the flicker.
  - A drag only counts when it is past 12pt and mostly sideways
    (|dx| > 1.5 × |dy|), so taps stay taps and up/down scrolling stays
    with the Ledger's list. The grid takes the touch in the capture
    phase, because a cell has already taken it.
  - The grid's height follows the strip, so a 6-week month sliding in
    beside a 5-week one grows the grid as it comes. Height is layout, so
    this runs on the JS driver, not the native one.
  - The off-screen months are hidden from VoiceOver and can't be
    touched. The arrows are still how VoiceOver changes month.
  - Two quick arrow taps go two months: a slide still in flight lands
    at once, and the next starts from there.
  The rules are pure, in `mobile/lib/monthSwipe.ts`.
  `mobile/__tests__/calendar-swipe.test.tsx` drives the real
  PanResponder with hand-made touches and checks where the grids are on
  screen: following the finger, sliding back, landing, a flick, the
  rubber band at the first month, a vertical drag left alone, the arrows
  animating to the same place, two quick taps, and the height. Checked
  in the react-native-web harness at 375pt: mid-drag November and
  December were side by side 150pt along, the slide eased into place,
  and December stayed at x=0 across the landing, so nothing jumped. Not
  checked on a device (the simulator still hangs).

  **AMENDED AGAIN 2026-11-11, the owner's call, PHONE ONLY: one direction
  per drag.** Reported on iOS: once a sideways swipe had started, the
  Ledger also scrolled up and down as the finger drifted. Asked for:
  lock into the horizontal swipe until the finger is up and the month
  lands, and let the list scroll only when the drag starts out vertical.
  Two causes, two fixes (note 7 in `mobile/components/CalendarView.tsx`):
  - The Ledger's list is a native UIScrollView, and its pan runs on its
    own whatever the JS responder decides; `onPanResponderTerminationRequest:
    false` never stopped it. So CalendarView now reports `onSwipeLock(true)`
    when the swipe takes the grid, and `onSwipeLock(false)` only once the
    finger is up AND the slide has landed (or slid back). In between, the
    Ledger sets `scrollEnabled={false}` on its list (which cancels the pan
    iOS had started) and the calendar does the same to its own ScrollView.
    On the lock the Ledger also puts the list back where it was when the
    finger went down (`onTouchStart` records it), undoing the few points
    iOS slid it before the swipe passed the 12pt slop. Arrow taps never
    lock.
  - The direction is decided ONCE per touch, at the first move past 12pt
    either way (`dragAxis` in `mobile/lib/monthSwipe.ts`), and cleared
    when the next finger goes down. Before, the grid asked again on every
    move, so a scroll that wandered sideways could be taken over mid-drag.
    Now a drag that starts vertical is the list's for good.
  Tests: `mobile/__tests__/ledger-swipe-lock.test.tsx` mounts the real
  Ledger in calendar view and swipes it with the real PanResponder: the
  list and the calendar's ScrollView are locked from the grant through
  the drift and the release until the month lands, the list is scrolled
  back to where the touch began, a short swipe unlocks once it has slid
  back, a vertical-first drag that turns sideways never takes the grid or
  locks anything, and the arrows don't lock. `calendar-swipe.test.tsx`
  adds the `dragAxis` rules, the vertical-first drag, and the
  `onSwipeLock` sequence. Five of these fail on the old code. Not checked
  on a device (the simulator still hangs); jest's ScrollView is a
  stand-in, so that `scrollEnabled={false}` cancels the live UIKit pan is
  UIKit's documented behavior, not something these tests saw.
  Caps are 3 below `sm`, 5 above; below `sm` the cell also drops the net,
  which does not fit a ~45px cell, and shows it in the day detail instead.
  A **Planned spending** panel sits above the table (`SpendingMix.jsx`,
  collapsed by default, remembered per device): the window's projected
  outflow broken down by category, as a pie or a horizontal bar — same data
  (`computeSpendingByCategory`), two renderings, the choice also per device.
  It reads `buildEvents`, the list the table renders, so it follows the
  horizon slider. Forecast only, and the panel says so: income is excluded,
  and it never touches `monthlyActuals` or any logged value. An actual-
  spending breakdown belongs on the Spending tab and is a different chart.

  **On iOS it opens and closes, it does not pop (2026-12-06, the owner's
  report: "too abrupt"; PHONE ONLY, the web is unchanged).** The body
  used to mount and unmount in one frame, so the card and every Ledger
  row under it jumped by the body's whole height.
  `mobile/components/SpendingMix.tsx` now:
  - measures the body once it is mounted and eases a clip's height
    between 0 and that measurement (open 280ms, ease-out; close 220ms,
    ease-in-out), so the rows below slide;
  - fades the body with the height;
  - turns the chevron 180° instead of swapping glyphs;
  - eases height changes inside the open card too, such as opening Other
    (220ms);
  - keeps the body mounted until it has finished closing, then unmounts
    it, hidden from VoiceOver and taps from the moment it starts to
    close.

  It uses core `Animated` (JS-driven, like CalendarView's month slide),
  not Reanimated, so nothing new is needed in the native build. Reduce
  Motion skips the animation. The header is a button with
  `accessibilityState.expanded`.
  - **Tests:** `mobile/__tests__/spending-mix.test.tsx`, 6 tests, all
    failing on the old card: closed means no body; opening is partial
    at 100ms and full after; closing shrinks before unmounting; reopening
    mid-close turns around; Other eases; Reduce Motion opens at once.
  - **Checked by rendering:** the card went through react-native-web in
    Chrome at 375pt (a scratch harness, not in the repo), sampled every
    frame. The first Ledger row moved down in one direction with no
    jumps, over ~280ms opening, ~220ms for Other, and ~220ms closing,
    and the opacity followed. Not checked on a device.

  **Two more on iOS, same day (the owner's request after OTA 37; web
  unchanged).**
  1. **Press and hold to open.** On the CLOSED card a press squeezes the
     card in as it is held, slowly at first (ease-in) so a touch that
     becomes a scroll barely moves it. At 400ms (`HOLD_MS`) it is at 3.5%
     and "goes through": one `feel.selection()` tick, and **it opens right
     then, with the finger still down**, springing back out to full size
     as it does. Letting go afterwards does nothing more. (OTA 38 opened
     on RELEASE; the owner didn't like that, and OTA 39 opens at the
     tick.) A quick tap still opens it
     with no tick. A press the list cancels for a scroll springs back
     unopened. An open card has no long-press handler at all, so any
     press closes it exactly as before. (Superseded 2026-12-09: a hold
     closes it too. See "Hold to close" below.) The squeeze is a transform on the
     native driver, on the panel, separate from the clip's JS-driven
     height. Reduce Motion skips the squeeze.
  2. **Folding Other scrolls back.** Folding shortened the card by Other's
     rows while the list kept its offset, so the page was left deep in
     the Ledger. Now the card tells the Ledger (`onFoldOther`) how much
     it is about to shrink, at the moment the fold's new height is
     measured. The Ledger measures the card and scrolls so the whole
     folded card is in view, while it shrinks. It uses
     `revealIfHidden` in `src/shared/reveal.ts`: the calendar's rule
     (lowest position that shows the whole card, top first if it is too
     tall), but nothing moves when the folded card is already wholly
     visible. Both lists track their offset for it: the list view gained
     a ref and `onScroll`.

  - **THE RELEASE TRAP (OTA 39).** Opening mid-hold made the card open,
    and an open card has no long-press handler. Pressable decides AT
    RELEASE whether a release was a tap, by whether `onLongPress` is
    still attached (`Pressability.js`: `isPressCanceledByLongPress`).
    With the handler gone, lifting the finger fired `onPress` and closed
    the card the hold had just opened. `holding` keeps the handler on
    from the tick until that finger lifts.
    - RNTL's `userEvent.longPress` calls the handlers directly, so it
      passed with the bug in place.
    - Three tests now send the raw responder events with Pressable's
      real long-press timer: a hold opens at the tick and stays open
      through release, a short press opens and closes, and a long press
      on an open card closes it on release. The first fails with the
      trap put back.
    - Two earlier assertions on `props.onLongPress` read the host view,
      which never carries it, so they asserted nothing. They are
      removed.
  - **Tests:** six more in `mobile/__tests__/spending-mix.test.tsx`:
    - a hold ticks once at go-through and opens on release, not before;
    - the real Pressable long press opens it once;
    - a quick tap opens with no tick;
    - a canceled press neither opens nor ticks;
    - an open card has no hold and closes on a long press;
    - folding Other reports the shrink, and opening Other doesn't.

    Five `revealIfHidden` checks were added to `tests/calendar.test.mjs`.
  - **Checked by rendering** in the react-native-web harness: held for
    700ms, the card squeezed from about 120ms, reached 0.965 at about
    480ms, held there, opened on release, and sprang back to 1.0. Folded
    with the page scrolled to 482 (the fold button at the top of the
    screen), the page came back to 0 with the whole card in view. Folded
    in plain view, nothing moved. The haptic is not observable there,
    and none of this has been checked on a device.

  **Six more, 2026-12-09 (the owner's request; OTA 40 for the phone,
  deployed for the web).**
  1. **iOS, hold to close.** The open card squeezes and ticks the same
     way and CLOSES at the tick, finger still down; a tap still closes
     it. `onLongPress` is now always attached, which also retires
     `holding`: with a handler there on every press, a release after a
     long press is never also a tap, open or closed.
  2. **iOS, the header caret.** It was the "⌄" glyph, which the font
     draws near the bottom of its line, so it sat low beside the words.
     It is now a drawn chevron (`Caret`, react-native-svg, the web's
     path `M6 9l6 6 6-6`), centered on the words open or closed. In the
     harness its center now sits on the label's center (55.5 and 55.5);
     the glyph's was about 3pt below.
  3. **iOS, the Other row.** The label was `flex: 1`, which pushed the
     caret out to the amount. The label now shrinks to its words, the
     caret (drawn, 12pt) follows it, and a spacer pushes the amount
     right. The whole row, bar included, was already inside the
     Pressable; it now also takes half the 8pt gap above and below
     (`hitSlop`), dims while pressed, and is a VoiceOver button with
     `expanded: false`. The "Fold back into Other" row does the same.
     OPEN STILL REPLACES THE OTHER ROW (the double-counting rule above),
     so folding is that row, not the Other row itself.
  4. **Web, folding Other scrolls back,** as iOS has since OTA 38:
     `SpendingMix.jsx` counts folds and, after the folded card has laid
     out, runs `revealIfHidden` against the window (16px clear of the
     bottom, as the calendar) and scrolls smoothly. A fold in plain view
     does not move the page.
  5. **Web, the Other row's hover.** The row stops at `max-w-3xl`; the
     button around it was `w-full`, so on a wide window its hover ran to
     the card's edge. The button is now `w-[calc(100%+0.5rem)]
     max-w-[calc(48rem+0.5rem)]` (the half rem is its `-mx-1 px-1`
     overhang), so the highlight ends where the bar and amount end, and
     the row inside is as wide as its siblings'.
  6. **Web, the whole bar toggles.** The header button was as wide as
     its words and caret. It is now the whole bar (`w-full`, the padding
     moved into it), so a click anywhere on it opens and closes the card.

  - **Tests:** `spending-mix.test.tsx` has 18 (was 15). The open-card
    tests now hold to close: through the handlers (closed at the tick,
    pressOut changes nothing, taps still toggle with no tick) and through
    Pressability's raw responder events (closed at 500ms with the finger
    down, still closed after release, one tick). New: three holds in a
    row toggle three times; Other's caret is the label's next sibling;
    a press on the Other row itself opens it and the fold row folds it.
  - **Checked by rendering.** iOS, in the react-native-web harness: the
    carets as above; a click on Other's bar far from its label opened
    it; a click at the far end of the fold row folded it; held on the
    open card, the body was gone at about 690ms with the button still
    down (released at 810ms), and it stayed closed. Web, at 1400px wide:
    the header button is the card's full 1350px; a click 30px from its
    right edge opened it and one in its middle closed it; the Other
    button spans 33..809 against bars at 37..805 (it used to span the
    card); folded with the card's top 206px above the window, the page
    came back to show all of it. Not checked on a device.

  **The fixed buckets always break out by item; tracker categories never
  do.** These are not two kinds of the same thing. A tracker category is a
  bucket the user created and named deliberately, so grouping by it is the
  whole reason it exists. `bill` is the DEFAULT bucket — where anything the
  user didn't categorize lands — so drawing it as one slice is grouping by
  "uncategorized", which carries no information at 40% any more than at
  100%. So `ALWAYS_BY_ITEM` (`bill`, `oneoff`) is replaced by its own
  transactions as slices — `bucket: "item"`, carrying `parentBucket`,
  `parentLabel` and `shade`/`shadeCount` — unconditionally. Same-named
  events inside a bucket sum, so three months of rent is one slice, not
  three.

  Unconditionally, and that word is load-bearing: there is no threshold and
  no caption, so the chart cannot change shape as the horizon slider moves.
  `Uncategorized` is deliberately NOT in the set — it is not a default
  landing place, it only holds transactions whose category was deleted, and
  seeing that lump whole is exactly what sends you off to re-file them. The
  breakout happens BEFORE the 8-slice fold, so folding still applies
  afterwards and the slices still sum to the total.

  **The fold is openable, and opens differently per view.** Past
  `MAX_SLICES` the tail still folds into "Other", but the fold now KEEPS its
  members (`children` on the slice, each with its percent of the window), so
  "Other" is no longer the one slice you can learn nothing from — the same
  complaint as a single "Fixed bills" wedge, one layer down. Clicking it:

  - **Pie: the wedge never changes.** Seventeen wedges would be unreadable
    and 1-2% slivers unhittable, so the expansion happens in the LEGEND
    beside the pie. The expanded rows carry their own colors with no wedge
    to point at, which the legend says once ("All inside the gray wedge")
    rather than per row; segmenting the wedge is more machinery than it is
    worth.
  - **Bar: the rows expand in place**, full list with amounts and
    percentages. A longer list is the bar's advantage.

  Open, the "Other" row is REPLACED by its children rather than sitting
  above them — the same $2,350 as a summary row and again as its parts read
  as double-counting — so the fold needs its own way back, a
  "Fold N back into Other" control under the expanded rows (**web,
  2026-11-11, the owner's call: just the caret, no text.** The words are
  the button's `aria-label`, so a screen reader still says them, and its
  `title`, so a mouse sees them on hover. Its padding keeps the target
  bigger than the 12px caret. `scripts/drive_fold_caret.mjs` opens Other
  on the real page and checks the control shows no text, is named, and
  still folds.) Both views still
  show the same data; they already differ in how much of it is drawn versus
  listed. "Other" stays last in both while closed: it is a remainder, not a
  peer, which is why it keeps its position even when it outranks named
  slices by amount. The open/closed state is component state, NOT
  `devicePrefs`: it is a drill-down you open to answer a question, not a
  layout preference worth remembering. Raising `MAX_SLICES` instead was
  rejected (it makes the default pie unreadable to fix an occasional
  problem), as was a tooltip listing the contents (tooltips do not exist on
  touch, and this app is used on a phone daily).

  Color in this panel is brass and nothing else (2026-10-06). The PIE
  ramps by RANK over four wedges plus a gray Other; the BAR gives every
  named row the same brass, because the bar keeps every row and a ramp
  would start lying at the fifth. The ramp runs AWAY from the surface in
  each mode — light steps on the dark card, dark steps on the white one —
  which is why the two arrays run in opposite directions. Item slices are
  no longer tints of anything, so the color rule applies at its strictest:
  every item slice carries its parent's name inline ("Rent · Fixed bill")
  in the legend, the bars and the tooltip, because that label is now the
  only thing distinguishing it.

  A cumulative column opens to fit its own category name (`colVars` in
  LedgerView drives `--col-w`): the column is `nowrap` + `overflow:hidden` so
  it can animate open from zero width, and a fixed width silently clipped
  "Student Loan AA" and "Student Loan AB" to an identical "Student Loan".
  `text-overflow: ellipsis` is the backstop so a future overflow is visible
  rather than silent. The item column shows the transaction's own name and
  nothing else.
- **Budget** — monthly grid: income (starting point, take-home = every
  RECURRING income landing that month whatever it is called, checking,
  other income = everything that arrives once), fixed/recurring,
  saving/debt clustered by category, one-offs, totals, cumulative net.
  Reorder rows by arrows or drag (never across a section/cluster). Its own
  horizon slider, still the full 36 months — a monthly grid two years out is
  genuinely useful where a transaction list is not.

  **The month row does NOT stick on the web (2026-11-07).** OTA 28's
  commit (`5b4fb74`) froze it by turning the table's box into a scroller
  of its own, capped at the window's height. The owner reverted that the
  same day, and `BudgetView.jsx` is exactly what it was before
  `5b4fb74`. Pinning the month row is phone only.

  The grid scrolls horizontally with the month column pinned (`STICKY_COL`),
  and three separate things had to be true for that to work (2026-09-29; all
  three were broken):
  1. **The scroller carries no horizontal padding.** It used to be the card
     itself, padding and all — and that padding stays *inside* the scrollport,
     so columns slid through the strip to the left of a cell pinned at
     `left: 0`. The scroller now bleeds to the card's edges (`-mx-3 sm:-mx-4`)
     and the pinned column supplies that inset itself.
  2. **The pinned cell is opaque.** The tinted total rows used
     `dark:bg-*-950/30`, so in dark mode numbers showed straight through the
     cell that was supposed to hide them. The pinned copy of each tint is
     flattened against the dark surface (`#0d1f22`, `#21141e`); the row's own
     tint stays translucent, since nothing scrolls under a whole row.
  3. **The right edge is a pseudo-element, not a `box-shadow`.** Chrome does
     not paint `box-shadow` on a cell inside a `border-collapse: collapse`
     table — it was tried and silently dropped. `position: sticky` makes the
     cell a containing block, so an `after:` strip hangs outside its right
     edge with no extra wrapper.
- **Dashboard** — the reality layer: hero net position (verified checking +
  last logged asset balances − last logged loan balances, with an explicit
  "N not logged yet" count), collapsible and remembered per device; a card
  per checking account, asset category, and loan; Recharts history charts
  with hover. Card order is Checking → "+ Add account" → asset cards → the
  debt section. Asset cards show ONE line — the balances you logged — plus
  contributions (this year / all time). Loan cards show logged outstanding,
  percent-paid-off bar, terms, planned vs. paid this month, and keep their
  dashed amortization line. Both card kinds carry "Edit", which is also where
  delete lives — a primary action shouldn't be buried in Settings → Categories
  (that path still works). Deleting is confirmed with the number of
  transactions tagged to the category (`countTaggedItems`), because those are
  SCHEDULED transactions in a forecast: they survive, uncategorized, and
  silently removing them would change the forecast without saying so.
  **The debt section collapses to a single card** (`DebtSection`, collapsed by
  default, remembered per device). Collapsed, one root card carries both the
  overview — total owed from `computeDebtSummary`, then every loan as a
  compact scrolling list — and "+ Add loan", top-right. Expanded, that same
  root card swaps its content for the add card and the loan cards fan out
  after it with a staggered enter/exit. The expand/collapse control sits
  bottom-RIGHT in both states ("Show N loans ›" / "‹ Minimize"), so it never
  moves between them, and its chevron points the way the cards travel. The root card is always first
  in the debt run and never moves, so toggling doesn't shuffle the grid under
  the cursor. "+ Add loan" while collapsed expands the section too — a new
  category takes `max(order)+1`, so it lands last. With no debt categories at
  all the root card is simply the add card, no expand control. "+ Add account" and "+ Add loan" cards create an asset or
  debt category through their own setup form (`setupAsset` / `setupLoan`) —
  never the transaction editor, and setup never creates a transaction. An
  opening balance entered there is logged as the category's first snapshot.
  Settings → Categories still creates the same categories, minus the balance.
- **Spending** — actual vs. budgeted per month for items flagged
  "Track actual vs. budgeted" (any cadence; loans too).
- **Global:** + Add transaction (modal), Quick entry (inline, keeps going),
  Quick Setup wizard (once per account, reopenable), **About** (a 12-section
  walkthrough of every feature — still `components/Tutorial.jsx` on disk,
  sidebar on desktop, chip row + full screen on mobile) with the guided
  tour launched from it, account strip
  (read-only balance + Confirm-gated update that also snapshots), Settings
  (a short list of SECTIONS, each with a Manage button opening its own
  screen with "← Back to Settings": per-device theme inline, the category
  manager, Account — address, provider, member-since, sign out — and last,
  visually separated, the danger zone: wipe and delete, both with full
  confirmation), Import (Budget-grid CSV, per-transaction
  CSV with tolerant recurrence detection, or a full JSON backup restore that
  downloads a safety copy first), Export (Ledger/Budget CSV, full JSON backup).

## 8. Verification

- `npm test` — `tests/engine.test.mjs`: ~250 assertions over the engine,
  including every migration (before/after identical ledger and budget
  output, idempotency, determinism), amortization, budget math, CSV
  round-trips, backup validation. Pure Node; no framework.
- `npm run lint` — ESLint (flat config). `react/prop-types` is off by
  decision (JS project, no PropTypes); everything else is signal.
- **CI** (`.github/workflows/ci.yml`) runs lint → test → build on every push
  and pull request. Vercel deploys `main`.
- **Reading a round-trip failure.** A hash mismatch is alarming and usually
  is not what it looks like, so triage it by what ELSE failed:
  - Hash mismatch **with identical ledger AND budget output** = something
    semantically dead, not numerically wrong. Residue, key order, an empty
    container — the projections are computed from every number in the state,
    so if they agree, no number the user can see has moved. This diagnosed
    migration 10 in one line.
  - Hash mismatch **with the projections also differing** = a real value
    changed; find it before doing anything else.
  - Either way, diff by PATH and print paths only, never values: a real blob
    is somebody's finances and the diff output is the thing most likely to
    get pasted somewhere. One path was all it took both times.
- `node scripts/probe_shapes.mjs` — shape-only census of every stored row:
  key names, counts, which migrations apply on load, which era it was
  written in, and the round-trip verdict, computed in memory with nothing
  written to disk. Run this BEFORE exporting anyone's blob: a row that
  round-trips has already told you everything an export would, and an
  export is somebody's complete financial history on a laptop.
- `node tests/real-blobs.test.mjs` — the pre-migration gate. Needs
  `.blobs/` from `scripts/export_blobs.mjs`; skips cleanly without it.
  Verified against synthetic blobs 2026-10-02: a clean one passes all
  checks, and one shaped like real duplicate-date snapshot data fails on
  the round-trip, the key collision, the duplicate date (named), the
  anchor, and both projections.
- UI changes get a browser pass (a throwaway harness against fixture data,
  light/dark, desktop/mobile) before commit; the harness is never committed.
  **Exercise the real entry point, not the component in isolation.** A
  per-occurrence edit shipped with its form verified standalone and its
  routing never clicked: `LedgerView` stripped the occurrence date off the
  row id before the handler saw it, so every "this date" edit silently
  rewrote the whole rule (2026-10-02). The form was flawless and the
  feature was broken. JSX wiring has no automated coverage in this repo by
  decision, which makes the browser pass the only guard there is — so it
  starts from a click on the actual surface, and the harness asserts what
  the handler RECEIVED, not just what the form renders.

### A harness landmine: two `fireEvent.changeText` calls destroy the renderer

Found 2026-10-10 while adding auto-submit to the sign-in code field.

**The rule: in `mobile/__tests__`, drive every text field with
`userEvent.type`, `userEvent.paste` or `userEvent.clear`, never with
`fireEvent.changeText`.**

The second `fireEvent.changeText` against a controlled `TextInput`
detaches the tree. Nothing fails at that moment — the test doing it
passes. The NEXT test's `render()` returns null, and every query in it
fails with "unable to find an element", so the failures all land in
tests that are correct and the broken one is green. Eight failures were
attributed to a feature that worked.

Reproduced on a four-line component with a `useState` and a `TextInput`
and no app code in it, so it is the harness — some interaction of
React 19, `@testing-library/react-native` 14 and `jest-expo` — and not
any screen. `userEvent.type` types key by key and survives it;
`userEvent.paste` is the single-event case.

Why it had never bitten: nothing in `ledger.test.tsx` or
`sheets.test.tsx` types twice in one test. Audited on the day — zero
`fireEvent.changeText` calls in either file.

This is the third instance of the standing shape in this repo, and the
worst of them: **a verification tool that fails somewhere other than the
fault.** The fixture server that reported a working Vite as down, the
mutation runner that called every mutation a survivor, and now a test
harness that blames the next test. In each case the tool was trusted
because it was green, and in each case the fix was to reproduce the
tool's own behavior on something with a known answer.

### The mutation runner could not clean up after itself (2026-10-20)

Twice in a week an interrupted `mobile/scripts/mutate.mjs` left a
source file mutated on disk — once `components/TransactionSheet.tsx`
with `if (false)` where a mode check had been. Both were caught in
`git status` before a commit, which is luck rather than a process.
Three separate faults, and only the first was the obvious one:

1. **Importing the file ran it.** The whole runner was top-level
   code, so `import("./scripts/mutate.mjs")` — typed once to check
   whether the preflight was happy — started all 338 mutations. It is
   `main()` now, called only when `process.argv[1]` is this file, and
   `--preflight-only` answers that question in a second while writing
   nothing.

2. **The signal handlers could not fire.** This is the one worth
   remembering. Handlers were added first and *looked* right; a real
   interrupt was then driven at a real run, and the file was still
   mutated two minutes later. Node runs a signal handler when the
   event loop next turns, and the loop was `execSync` from the first
   mutation to the last — **it never turned**, so SIGINT sat queued
   until the run it was meant to stop had finished. Every test run is
   `await`ed now, which is what actually fixes it; the handler also
   kills the in-flight jest instead of orphaning it.

   The standing shape again, from a new angle: a safety mechanism
   that is present, reviewed, and inert. Nothing but driving the real
   interrupt would have found it — **prove the guard can fail before
   believing it works.**

3. **SIGKILL is uncatchable, so there is a journal.** `.mutate-restore.json`
   (gitignored) is written before a file is mutated and deleted after
   it is put back. If it exists at startup the last run died badly,
   and the next run repairs the tree before doing anything else.
   Verified by `kill -9`-ing a real run and watching the next one
   restore the file.

The loop also restores in a `finally` and then **re-reads the file to
confirm it matches**, stopping the run if it does not. A restore that
silently did not happen is the failure the whole section exists to
prevent.

### A harness landmine: a synthetic PanResponder drag that measures zero

Found 2026-10-15 while testing swipe-to-dismiss on the sheet.

PanResponder does not read the gesture off the event. It keeps its own
state and accumulates `dy` as a running sum of
`currentCentroidY − previousCentroidY`, both read out of
`event.touchHistory.touchBank`. So a synthetic touch whose `previousPageY`
equals its `currentPageY` reports a gesture that went nowhere: the first
version of the drag helper moved the finger 200 points across three
moves and `gestureState.dy` came back 0, and the dismissal never fired.

Two things a synthetic touch needs, and both are easy to get wrong:

- `previousPageY` must be the PREVIOUS move's position, not this one's.
  The sparkline's helper gets away with repeating the current position
  because that component reads `nativeEvent.locationX` directly and
  never looks at `gestureState`.
- `mostRecentTimeStamp` must increase. PanResponder ignores a move it
  has already accounted for, so a fixed clock makes every move after
  the grant a no-op — which is the same landmine recorded for the
  scrub test on 2026-10-14, hit again from the other direction.

The shape is the standing one: **a verification tool that fails
somewhere other than the fault.** The helper was wrong and the
component looked broken.

### A harness landmine: `JSON.stringify(screen.toJSON())` can be circular

Found 2026-10-15, the first time a rendered tree held a React element
inside a prop — `SymbolView`'s `fallback`, on the sign-in screen's
Apple mark.

A tree snapshot is plain data until a prop value is itself an element.
That element carries `_owner`, a FiberNode, and the fiber graph loops
straight back, so `JSON.stringify` throws **"Converting circular
structure to JSON"**. The test that broke was asserting Google's four
hues by searching the serialized tree, and nothing about Google's
button had changed.

The fix is a replacer that drops `_owner`. Worth knowing because the
failure names a test that is still correct and a component that is
still fine.

### The gap under the sheet: a percentage that lost its reference

Reported from a device on build 8 and MEASURED here on 2026-10-15, by
rendering both trees with `react-native-web` (React Native's own style
semantics compiled to CSS) at 390x844 and reading the card's rect.

Build 8 wrapped the hosted sheet in an `Animated.View` so the whole
thing could be dragged. The card inside it is `maxHeight: "88%"`, and
a percentage resolves against the OWNER's height:

- Before: the owner was the scrim — the full screen — so the cap was
  88% of 844 and it clipped the card from the TOP. Its bottom stayed
  pinned to the screen's bottom. Gap below: **0**.
- After: the owner was the wrapper, which has no height of its own.
  The wrapper sized itself from the card's UNCONSTRAINED height, then
  the card was capped at 88% OF THAT — and shrank inside a parent
  that kept the space. The missing 12% became empty scrim at the
  bottom, with the tab bar showing through it.

Measured gap below the card, by content height:

| content | no wrapper | with wrapper |
|---|---|---|
| 400pt | 0 | **34pt** |
| 700pt | 0 | **70pt** |
| 1200pt | 0 | **130pt** |

The rule in general: **a percentage dimension is only as good as its
owner's.** The failure is silent, it does not look like a layout
error, and it gets worse the more content there is.

Build 9 removes the structure rather than the wrapper: the transaction
form is a system page sheet (`presentationStyle="pageSheet"`), so
there is no scrim, no card inside a card, and no percentage to
resolve.

### "Your data had changed on another device" — about our own tap (2026-10-21)

The web keeps the server's version string and, on focus, asks whether
the row moved while it was away; if it did, it adopts the server's
copy and says so. `hasPendingSave()` is what keeps it from firing on
our own edits — but that function only knows about writes **this tab
is sending**. A balance pull, a connect and "Use bank balance" change
the row from an **edge function**, so between asking and re-reading
there is a write of ours outstanding that the tab has no record of.
The banner duly announced the user's own tap as another device.

A banner exists to explain a swap you did not cause. Attached to one
you did, it teaches you to ignore it — which costs you the next real
one.

The counter lives in `src/shared/plaidApi.ts`, with the calls, so a
caller cannot forget: `pullBalance`, `finishLink` and `disconnect`
each claim it for the length of the request, and a client extends the
claim over its own reload, which that module cannot see. **One
counter, two holders** — not two predicates that have to agree. It is
a count and not a flag, because two overlapping pulls would otherwise
have the first one's finish release the second one's claim, and it is
released in a `finally`, because a claim left standing by a thrown
call would silence the banner for the rest of the session.

### A one-off described as a rule (2026-10-21)

The phone's scope sheet offered "Edit every BMV — Changes the rule,
and so every date it generates" on a one-time charge, and warned that
deleting it would remove "every date it generates". There is one
date.

The ACTIONS were right: a one-off gets `edit-rule` and `delete-rule`
because the whole item is the one occurrence. Only the WORDS were
wrong — `labelFor` had one sentence per action and no idea whether
the row repeated. It now takes `recurring`, which decides the
sentences and nothing else.

What let it ship was a comment. `scopeActions` said "A ONE-OFF HAS NO
SCOPE. It is already a single occurrence, so it **skips the sheet
entirely** and opens straight into the editor" — which was false, and
false in exactly the way that stops anyone checking the sheet's copy
for a one-off. The comment is corrected in place and says what it got
wrong, because the next reader is the person who would otherwise
trust it again. The web was already right: its scope control needs
`initial?.cadence` to appear at all, and its delete confirm reads
"Delete this item?" for a one-off.

## 9. Maintenance rules (standing — apply to every commit)

1. **This spec matches the code.** A change that makes it wrong updates it in
   the same commit.

   **DELETING a feature is the half that gets missed, so it gets its own
   step: grep for its name across the docs and the copy BEFORE you commit,
   not after.** Adding a feature makes you write about it, so the doc
   update rides along for free. Removing one makes you delete code, and the
   sentences describing it live in four other files that go on reading as
   though they were maintained. Grep the removed noun and the removed verb
   (the British spelling of "color", "color picker", "Savings columns",
   "mark paid") across
   `PROJECT_SPEC.md`, `README.md`, `src/components`, `src/engine` comments
   and `mobile/`. Every stale line the 2026-10-05 sweep found was a
   removal or a rename; not one was an addition.
1a. **American spelling everywhere** — UI copy, comments, this file, commit
   messages. Not a style preference: the code already says `color`,
   `normalize`, `gray-500`, so British prose beside it meant the same word
   was spelled two ways in one file, and a reader could not tell which was
   the identifier. Swept 2026-10-08 (124 instances of the British spelling
   of "color", plus eleven other forms, across 32 files); it had never been
   done before, because nothing had ever said to do it. Enforced since by
   `scripts/check_spelling.mjs`, which runs in `npm test` — the sweep had
   started decaying within the week, in prose written the same day.

   One trap, hit on the first pass: a blind stem replacement rewrote
   a real package name inside `mobile/package-lock.json`
   and would have broken the install. Generated files are out of scope, and
   a sweep like this gets read before it gets committed.
1b. **The Oxford comma in all user-facing text**, web and iOS: a list of
   three or more gets a comma before its "and" or "or" ("income, bills,
   saving, and debt"). That covers screens, forms, setup, the tour, About,
   the privacy and landing pages, and accessibility labels, which
   VoiceOver reads aloud. Code and comments are out of scope. The owner's
   rule, swept 2026-11-23: 14 lists in 10 files. A list whose last item
   is itself a pair ("every logged balance and contribution") gets no
   comma inside that pair. The sign-in emails' templates live in the
   Supabase dashboard, not in this repo, so the sweep could not reach
   them.

2. **README.md stays current** for a public audience. Its screenshots are
   the SAME generated set the landing page uses (`public/screenshots/`,
   `npm run screenshots`) — there is no second hand-made set to forget. The
   old `docs/screenshots/` was exactly that second set, and it sat eight
   months stale behind a README that looked maintained.
3. **Engine behavior gets harness coverage** in the same commit; the harness
   lives in `tests/` and runs in CI.
4. **The in-app About page matches shipped features**
   (`src/components/Tutorial.jsx` — the file kept its old name, the UI did
   not); update it in the same commit as any feature change. A stale
   explanation is worse than none. This rule covers in-app copy generally,
   not just that file: a feature that is REMOVED has to be swept out of the
   sentences describing it, which is the half that keeps being missed.
5. **Verify the thing the USER touches, not the thing you built.** Three
   failures in one week were the same failure wearing different clothes:
   a form verified standalone while its routing was never clicked, so the
   feature was broken and the component perfect; a scripted edit asserted
   as text but never as behavior, so it shipped looking applied; and an
   end-to-end check that only ever supplied well-formed input, so it
   proved the arithmetic while the form was unusable. The rule that covers
   all three:
   - **Start from the real entry point.** A click on the actual surface,
     not the component in isolation.
   - **Assert every replacement**, and when the edit is behavioral assert
     the behavior — `grep` proves the text changed, never that the code
     does what the text says.
   - **Feed it the wrong input too.** Blank fields, half-filled rows,
     values in the wrong box. A harness that only supplies correct input
     is testing arithmetic, not the product.
   - **Look at the output.** For anything visual, render it and read what
     is actually there. Describing a palette from its inputs is how
     "bills gold, savings blue" shipped as brown and navy.
   - **An in-memory replay cannot model a database.** A save was
     "verified" against a synthetic commit and shipped broken, because
     the one thing the replay could not reproduce was that a DATABASE
     REMEMBERS DELETED KEYS. If the thing under test persists, test it
     against something that persists — a fake server enforcing the same
     constraints is enough, and it reproduced the bug in one run.
   - **Prove the check can fail.** The first attempt at type-checking the
     JS files reported zero errors because those files were not in
     `include` at all. A green result from a check that never ran is
     worse than no check: introduce a known-bad case and watch it go
     red before believing a green.
   - **Then check that the number is the RIGHT number.** A check that can
     fail and a check that is correct are two different claims, and the
     second one is the one that got skipped: the palette gate's dichromat
     simulation was driven red on purpose, passed that, and had been
     reporting values three to four times too severe the whole time. Any
     check that MEASURES rather than merely asserts needs a known answer
     from somewhere else — an independent implementation, a published
     value, a hand calculation — and that comparison belongs in the test
     suite, not in the afternoon it was written.

   `scripts/fakeSupabase.mjs` is the phone's version of the same idea: a
   recording stand-in the simulator is pointed at with
   `EXPO_PUBLIC_SUPABASE_URL`, so the app runs completely unmodified —
   real sign-in, real store, real `planWrite` — and every write that
   leaves the device is readable at `/__log`. Stubbing the provider
   instead would replace the wiring, which is the thing under test.
   **Known gap, 2026-10-08:** there is no way to drive a TAP on the
   simulator from here — `osascript` lacks assistive access and neither
   `idb` nor `cliclick` is installed — so the last mile is a human
   finger. Granting Accessibility to the terminal, or installing
   `idb-companion`, would close it.

   `scripts/fixtureApp.mjs` exists so the first bullet costs nothing:
   `openFixtureApp()` boots the real bundle through the real auth gate
   and the real `loadState`, holding an invented account, and hands back
   a page you can click. Use it rather than reaching for the author's
   signed-in browser.

6. **Nothing is named after one real person's finances**, and a gate
   enforces it rather than a habit. A placeholder, an example, a test
   fixture or a comment names a KIND OF THING — never a brand, never
   an account somebody actually has, never a real amount. The sweep
   that caused this rule is band G item 24a; what it found is the
   point, because none of it was malicious and none of it was noticed
   for weeks.

   `scripts/check_personal.mjs` greps every tracked file for the terms
   in **`.personal-terms`**, which is **gitignored and local to each
   machine** — a committed list of things that must never be committed
   would be the thing it is preventing. `.personal-terms.example`
   documents the format: one term per line, `#` comments, blank lines
   ignored, case-insensitive plain substrings (so prefer the longest
   unique form — a short term like "key" matches half the repo).

   Two places run it: the **pre-commit hook** over the STAGED files
   (`npm run hooks:install`, alongside the pre-push spelling gate) and
   **`npm test`** over everything tracked. **A machine with no
   `.personal-terms` skips it and says so** — CI, a second machine and
   anyone who clones this have nothing to protect, and a check that
   fails there would just be turned off.

   The failure names the file, the line and the TERM, and deliberately
   **does not print the matching line**: copying it into a terminal, a
   CI log and a screenshot of the failure is most of the way to
   committing it anyway. **Git history is not rewritten for what is
   already there** — owner's call, 2026-10-16: low risk, not worth it.

   `tests/personal-gate.test.mjs` drives the real script as a process
   with a temp list, through `PERSONAL_TERMS`, because the way a gate
   like this rots is the way nobody notices: it starts exiting 0 for
   everything and reads green for ever. It asserts both directions,
   the CI skip, the scoping the hook uses, and that the failure does
   NOT print the matching line.

   It earned its keep three times before it shipped. The first real
   run found the bank name still sitting in two lines of this spec's
   own item 24a, which the 2026-10-15 sweep had missed; then it found
   the owner's real balance used as the illustration in
   `.personal-terms.example`, and then the bank name used as the
   illustration in the same file. Both of those were written while
   documenting the rule against them — which is the best argument for
   a gate there is, and why nothing in that file is real.

7. Data-shape changes are migration-safe: **idempotent always**,
   **deterministic for any state that carries data**, asserted before/after
   on legacy-shaped fixtures, never fabricating values the user didn't enter.
   `tests/migrations.test.mjs` is the standing guard — every migration path
   with a golden snapshot; a new migration adds a fixture there in the same
   commit.

   The determinism guarantee is scoped on purpose. A state with NO items is
   not deterministic across processes, and correctly so: `normalize()` seeds
   a brand-new account with `defaultTrackerCategories()`, which mints fresh
   `uid()`s. That is seeding, not migrating — there is no prior data whose
   identity must be preserved. Migrations proper use fixed ids
   (`seed-checking`, `seed-loan-<catId>`, `loan-<itemId>`) precisely so two
   devices migrating the same legacy state produce byte-identical results.
   Don't "fix" the seeding path to be deterministic and don't chase it as a
   failure: the harness asserts idempotency everywhere and determinism only
   where it is a real guarantee.

   **A new migration will diff the golden file for every item-bearing
   fixture. That is the harness working, not breaking.** The response is to
   read the diff, confirm every change is what the new migration intends and
   nothing else moved, then regenerate with
   `node tests/migrations.test.mjs --update` and commit the new golden file
   alongside the migration. Never regenerate first and read after — the whole
   value of the snapshot is that you had to look.

   **The harness pins BOTH `Math.random` and the clock. Do not simplify
   either back out.** `uid()` is random, so a freshly seeded account would
   get new category ids every run; `blankState()` derives both horizons from
   `todayISO()`, and a state with no `checkInDate` gets an account dated
   today. Unpinned, the golden file expires on its own — it went red three
   days after being written, with no code change (fixed 2026-09-28). That
   failure mode is worse than having no snapshot at all: a test that cries
   wolf on the calendar teaches everyone to run `--update` without reading
   the diff, which is exactly the habit this guard exists to prevent. Only
   `new Date()` with no arguments is frozen, so every date string in the
   fixtures still parses normally.

8. **A BATCH SHIPS AS AN OTA UPDATE, NOT A BINARY** — owner's call,
   2026-10-17, and the default for everything from here. A new build
   is for a change that needs one: a native module, an app.json
   plugin, an icon, a permission, a dependency with native code. The
   free EAS build allowance is finite and a review cycle costs days;
   a JS-only change reaches every phone on the same runtime in
   minutes.

   **GENERATE THE FINGERPRINT BEFORE AND AFTER THE WORK, and compare
   them.** `npx expo-updates fingerprint:generate --platform ios`, run
   from `mobile/`. The runtime version is what pairs an update with
   the builds that can run it, so an update published against a
   runtime nothing is installed on reaches nobody and says nothing
   about it. **If an item would move the fingerprint, stop and say
   which one before doing it** — that is the item that turns the
   batch into a build.

   Publish with `npx eas update --branch production --message "…"`.
   The channel is `production` (eas.json), and build 13 and later are
   on runtime `78c21cd112c8724cfb309601209499bcef5c6f02`.

   **THE PHONE SAYS WHICH COPY IT IS RUNNING**, at the foot of
   Settings: the version and runtime on one line, and the JS on the
   next — "bundled with this build" until an update is applied, then
   its date and the first eight characters of its id. Without that,
   "is the fix on my phone yet" has no answer. See
   `mobile/lib/version.ts`.

## 10. Roadmap

### Connected checking via Plaid — BALANCE ONLY. Decided 2026-10-20.
### Server side AND UI BUILT 2026-10-20. SQL run and functions DEPLOYED
### 2026-10-20. SANDBOX END-TO-END PASSED 2026-10-21, web and iOS.
### Production keys stay unused until the pre-production list below is done.

Opt-in, per account, off by default. Plaid team "Key Budget" exists;
sandbox first, Trial plan being applied for (10 connections).

**WHAT IS BUILT:** `supabase/plaid.sql` (seven tables, the RLS, the
Vault functions, the collision rule as a SECURITY DEFINER function,
and the purge hook) and four edge functions — `plaid-link-token`,
`plaid-exchange`, `plaid-balance`, `plaid-disconnect`. On the client:
`src/content/connect.ts` (every user-facing word),
`src/shared/connect.ts` (every decision, as pure functions both
clients call) and `src/shared/plaidApi.ts` (the four calls). The UI
on both: the toggle and connection block in Settings, the consent
screen, all five pill states, the Refresh/Log manually sheet, and
the "want this automatic?" line on the balance form.

**DEPLOYED AND PROVEN, 2026-10-20.** The SQL is run: the owner
confirmed `vault.decrypted_secrets (id uuid, decrypted_secret text)`,
proof queries 3a, 3b and 4 all pass, he is in `plaid_beta`, and
`drain-plaid-removals` is scheduled at `43 * * * *`. All four
functions are deployed to `kjcvtpmorftjyejjskwm`, with
`--no-verify-jwt` on `plaid-exchange` alone.

**THE COLLISION RULE HAD NEVER FIRED ONCE, found 2026-10-20 by
running the test.** $250 typed at 9:20 PM was $100 again by 9:25.

**ONE WORD CAUSED IT.** `upsertSnapshotByDate` updated an existing
row with `{ ...s, amount }`, which kept whatever `source` was already
there. Logging over a pulled reading therefore left the row stamped
`plaid` — a row the user had just written, claiming to have come from
their bank. Two things followed from that one word:

- the Checking bar said "synced 8:46 PM" beside a number the user had
  typed, attributing their figure to Plaid;
- `plaid_write_balance` declines only where the existing row is NOT
  plaid, so **the guard never matched and the rule never fired.**

**IT WAS READING A FIELD THE MANUAL PATH NEVER SET.** The rule, the
SQL, the tests and the design were all right about what should
happen; the one thing nobody had checked was whether a manual log
actually said it was manual. A rule whose precondition is never
satisfied is indistinguishable from no rule at all, and it passes
every test that does not run the real sequence.

The fix is three words in `mutate.ts` plus the same treatment for
editing a reading — correcting the bank's number, only to have the
next pull put it back, is the same defect wearing a different hat. A
NON-amount edit (re-dating, say) does not reauthor it.
`tests/connect.test.mjs` now runs the owner's sequence step for step
and was checked against the real bug before being believed.

**"USE BANK BALANCE" IS THE COUNTERPART, and the reason manual-wins
can be strict.** Without it, changing your mind about a number you
typed means waiting for tomorrow's pull, which makes the safe default
the frustrating one. It is on both clients' balance sheets, offered
ONLY when there is an override to drop, and **it makes no Plaid
call** — the figure is already on `plaid_accounts.last_available`,
and charging a billed request to undo somebody's own typing would be
absurd. It is the same rule rather than an exception to it: manual
wins because the user's intent wins, and this is the user saying
otherwise.

**ONE CONNECT, TWO BILLED PULLS.** The connect flow pulled as soon as
the Item existed and the app's own pull-on-open fired three seconds
later when it noticed a connection had appeared. Both read
`last_synced_at`, both saw it empty, both called Plaid. Fixed on both
sides: the client does not ask twice, and `plaid_claim_pull` makes
the staleness test and the write that satisfies it ONE statement, so
a second caller matches no row and is told the balance is fresh.
Reading and then writing cannot be made safe by being careful. That
is also what makes "one pull serves every device" true when two
phones open in the same second rather than approximately true.

A claim writes `now()` up front, so every path out that is not a
successful pull calls `plaid_release_pull` — otherwise a failed pull
leaves the Item looking synced, which is the exact lie the
`login_required` status exists to prevent.

**THE WEB SAYS THE WHOLE STAMP, THE PHONE SAYS THE SHORT FORM**
(owner's call after seeing both): `synced 10/20/2026, 8:46 PM` and
`logged 10/20/2026, 9:20 PM` on the web, `synced 8:46 PM` and `logged
today` on the phone. A browser has the room, and a short time on a
tab left open since yesterday is ambiguous in a way it never is on a
phone you just picked up. Same five states, same `pillStateOf`; only
the rendering differs. **The Dashboard card is untouched** and still
reads "as of".

Showing the moment of a manual override needed one new field,
`BalanceSnapshot.loggedAt`: `date` is the day the reading is a
statement ABOUT and is the row's key, which cannot tell you what time
somebody typed it.

**THE WEB BAR NOW OPENS THE SAME THREE DOORS AS THE PHONE** when
connected — Refresh now, Log manually, Use bank balance, and the last
sync — so the web finally has a Refresh at all.

**THREE BUGS FROM THE FIRST SUCCESSFUL CONNECTION, 2026-10-20.**
Connect worked end to end on web — First Platypus ••0000, $100.00
pulled, visible on the phone too — and three things were wrong.

**1. THE SNAPSHOT WAS DATED IN THE SERVER'S DAY.** Connected at 8:46
PM Eastern on the 20th; the snapshot said the 21st. The pull stamped
`new Date().toISOString().slice(0, 10)`, which is the UTC date, and
UTC had already rolled over. **Not cosmetic:** the snapshot date is
the forecast's anchor AND the primary key of the row
(`<accountId>:<YYYY-MM-DD>`), so one day out puts the reading on the
wrong day in the Ledger and the Calendar, and makes it lose a
collision with a manual log it should have won.

The client now sends its IANA zone with **every** pull, including
pull-on-open, and `plaid_items.time_zone` remembers the last one a
real device reported so the roadmap's server-initiated pulls have an
answer. **A ZONE AND NOT A DATE**, which is a security property
rather than a style choice: the snapshot date is the anchor, so a
client that could name the date could move the whole forecast. The
worst an IANA name can yield is today ± 1, which is the true range
anyway, and `Intl` validates the name by throwing on a bad one. An
unknown zone falls back to UTC — a balance on the wrong day is a bug,
no balance at all is a worse one.

**2. THE DISPLAY WAS HALF-CONVERTED, which is worse than not
converted because it looks converted.** Both clients built "last
synced" as `fmtDate(iso.slice(0, 10))` plus a local clock — the UTC
DATE beside the LOCAL TIME. 8:46 PM Eastern rendered as "10/21/2026,
8:46 PM": tomorrow's date next to tonight's time. `fmtInstant` in
`src/shared/dates.ts` is now the one way to render an instant, and it
is named for the thing the rest of that file is not: everything else
there takes a date-only string with no zone, which must never go
through a Date constructor.

**3. THE PILL AND SETTINGS HELD TWO ANSWERS.** Settings kept its own
copy of the connection, so connecting updated that block while the
Checking strip on every tab went on saying "as of" until the app was
restarted. The phone had the same bug from the same cause and it was
not reported — `Connected.tsx` had private state beside the shared
store in `lib/connection.ts`. Both now read the one store; on the web
Settings tells App to re-read. **One fact, one place** — the same
rule the two clients already follow for copy.

Also: connecting takes five to seven seconds (an exchange, three more
Plaid calls, then the first pull) and showed a blank gap. Both
clients now name the wait — "Opening your bank…", "Saving the
connection…" — and the web draws a skeleton the size of the block
that is coming, so the page does not jump when it lands.

**AND THEN IT FAILED ON A TYPO, the same evening.** With CORS fixed,
Link ran all the way through — First Platypus Bank, only the checking
account offered, and **Plaid's own screen said "contact details and
account and balance info" with no routing numbers, so `identity` did
exactly what it was chosen for.** Then
`/item/public_token_exchange` came back `NOT_FOUND`.

**`NOT_FOUND` FROM PLAID MEANS THE URL DOES NOT EXIST, not the token.**
The endpoint is `/item/public_token/exchange` — a slash, not an
underscore. The error reads as "that token is gone" and sent the
first guesses at token expiry, hosted-vs-web mismatch and the
environment, none of which were wrong with anything.

**THE CHECK THAT SETTLES IT NEEDS NO CREDENTIALS**, and is now the
rule before adding an endpoint: Plaid answers an unauthenticated POST
with `MISSING_FIELDS` when the path exists and `NOT_FOUND` when it
does not.

    curl -s -X POST -H 'Content-Type: application/json' -d '{}' \
      https://sandbox.plaid.com/item/public_token/exchange

All seven paths were run through that loop on 2026-10-20; six were
right and one was not. `tests/edge-functions.test.mjs` now pins all
seven as literals, the same way the dictated copy is pinned, because
they are external facts no local test can derive.

**A HANDLED FAILURE IS A 200 NOW, not a 502.** supabase-js turns any
non-2xx into a thrown `FunctionsHttpError` whose body the caller has
to go digging for — so the page said "502" while the one useful word,
`NOT_FOUND`, sat in the function log. Every function answers
`{ ok: false, code }` with a 200 when the request was understood and
did not work, and both clients now show the code. The people who can
see this feature at all are on an allowlist the owner wrote, so a
bare code on screen costs nothing and saves a round trip through two
log viewers.

**NO ORPHANED ITEM, EVER — THE NET GOES UP BEFORE IT IS NEEDED.**
The window: the exchange succeeds, so Plaid now believes this app has
standing access to somebody's bank, and then the Item row fails to
store, or the function is killed between the two. The access token
existed only in that function's memory. Plaid has a live Item, we
have no record of it, and nothing will ever remove it — nobody can
clean up what nobody knows about.

Per-branch cleanup does not close it, which is what the first version
did: every `if (error)` can queue a removal and **a process that dies
has no branch to be in.** So `plaid-exchange` queues the removal one
line after the exchange returns, before anything else is attempted,
and CANCELS it once the Item and token are stored. If the happy path
does not reach its last line for any reason, the drain removes the
Item within the hour.

The drain leaves rows alone for ten minutes (`SETTLE_MS`) so it
cannot remove a connection the user made a second ago and watch it
vanish in front of them.

**CORS — THE WEB'S FIRST CONNECT FAILED ON IT, 2026-10-20.** Every
edge function in this project had been written for the phone, which
is not a browser and sends no Origin, so no preflight had ever had to
succeed. `OPTIONS /functions/v1/plaid-link-token` came back with no
`Access-Control-Allow-Origin` and the web could not start Link.

**THE TELL IS WORTH REMEMBERING:** the function logs showed BOOTS and
`plaid_api_log` stayed empty. The browser never sent the POST, so
nothing server-side noticed anything was wrong — a failure that is
completely silent on the server and completely fatal on the client.

`supabase/functions/_shared/cors.ts` is the fix: an allowlist
(`keybudget.app`, `key-budget-app.vercel.app`, `localhost:5173`),
echoed rather than wildcarded, with `Vary: Origin` whether or not the
origin matched. **No wildcard** — `*` cannot carry credentials
anyway, but the real reason is that these functions mint Link tokens
and remove bank connections on behalf of whoever's JWT is attached.

Three things that are easy to get wrong and are each tested:

- **The preflight runs BEFORE the method check.** `OPTIONS` is not
  `POST`, so a handler that checks the method first answers 405 to
  the preflight and the real request is never sent.
- **Every response carries the headers, not just the preflight.** A
  browser that is allowed to ask still discards an answer without
  them, so `responder(req)` binds each reply to its request's origin
  and a CORS-less reply is something you would have to go out of your
  way to write.
- **`plaid-exchange` needed it too**, which is easy to talk yourself
  out of: it is "the webhook function", and a webhook is not a
  browser. But the WEB posts the public_token to it directly
  (`finishLink`), and leaving it out would have moved the failure
  from the FIRST step of connecting to the LAST — after the Item
  already existed at Plaid and this app had no record of it. Plaid's
  own webhook sends no Origin and takes the no-header path, so it is
  unaffected.

`key-budget-app.vercel.app` IS A LOAN. It is a live origin today, so
omitting it would be the same bug somewhere else — and it is already
on the list for deletion (§10, item 27). **That item now has a second
line to delete**, and `tests/cors.test.mjs` asserts the list exactly,
so removing the domain without removing the entry fails the build.

Verified against the deployed functions, not just in a test: all four
answer `OPTIONS` with 204 and the echoed origin, a disallowed origin
gets no header at all, and the real POST responses carry it too.

**THE SECRETS ARE PROVEN PRESENT WITHOUT PRINTING ONE**, and the
reasoning is worth keeping because the obvious check does not prove
it. `plaid-balance` with an anon bearer answered **our** 401
`{"error":"not signed in"}` rather than the gateway's error shape —
and `readConfig()` runs BEFORE the auth check and refuses an
unrecognized `PLAID_ENV`, so reaching that line at all means all
three secrets arrived and the environment is one of the two it
accepts. `plaid-exchange` with no auth at all answered 200
`{"ignored":"no public_token"}`, which proves the same thing from the
other side and that its JWT verification really is off.
`plaid-link-token` with no auth answered the GATEWAY's
`UNAUTHORIZED_NO_AUTH_HEADER`, which is how you can tell verification
is still on for the other three.

**WHAT IS NOT PROVEN FROM HERE:** anything on Plaid's side. Whether
Identity is enabled on the account, whether the sandbox credentials
work, and whether Link opens are all answered by the end-to-end and
by nothing before it.

**CONNECTING PULLS IMMEDIATELY**, added the same day while writing
the end-to-end steps and noticing the hole: `plaid-exchange` stores
the Item but does not fetch a balance, so without this the first
number waited for the next app open — a feature whose whole promise
is that the balance keeps itself current, doing nothing visible at
the moment you connect it. Both clients call `plaid-balance` with
trigger **`open`**, not `refresh`: a brand new Item has never synced
so the staleness check passes on its own, and the connection does
not cost one of the four daily refreshes.

**THE DECISIONS LIVE IN ONE PURE MODULE**, `src/shared/connect.ts`,
and that is why the two clients cannot disagree about the five pill
states, about who may see the toggle, or about when the hint
appears. `tests/connect.test.mjs` asks those questions without a
renderer. The one place the clients genuinely differ is layout: the
web draws `$X · as of 10/17` on one line and the phone cannot,
because the anchor strip was measured at 260pt and the date was
given its own line — so `PILL_SUFFIX` is the half after the dot and
`PILL` is the balance plus it. A test asserts that the web's line IS
the phone's half, so the two can never drift into two wordings.

**THE GUIDING PRINCIPLE, the owner's, 2026-10-20: TWO FIRST-CLASS
PATHS.** Manual entry is the core product and stays complete and
great on its own. Connecting a bank is an optional extra, described
with the honest truth about what it involves. **Nothing may imply
that connecting is expected, recommended or better** — there is a
test for that, in `tests/connect.test.mjs`, which greps the whole
copy surface for the words a sales pitch uses.

**THE PRODUCT RULE THAT CONSTRAINS EVERY OTHER DECISION: checking
only, balance only, and the Transactions product is NEVER requested.**
Not "not used" — not requested, so there is nothing to leak, nothing
to subpoena and nothing to answer for on the privacy questionnaire.
`/link/token/create` asks for `products: ["balance"]` and nothing
else, and the only read endpoint is `/accounts/balance/get`.

**A pulled balance is an ordinary balance snapshot.** Written as of
the pull date into the same `balanceSnapshots` the Log balance sheet
writes to, so the Ledger, the Calendar and history need no knowledge
of Plaid at all. `BalanceSnapshot` grows `source` and `externalId`
exactly as `Contribution` already has them (§4) — the precedent is
there and the shape should not be invented twice.

**THE SAME-DATE COLLISION — the manual log wins.** Decided
2026-10-20. And the implementation detail that was not obvious when
it was being discussed as a policy: **`budget_entities` keys
snapshots by date**, so a pull and a manual log on the same day are
not two rows to arbitrate between — they are ONE ROW, and somebody
has to lose. The rule therefore lives in SQL, as one statement
(`plaid_write_balance`), so a manual log written in the same second
cannot be lost between a read and a write.

A ROW WITH NO `source` IS MANUAL — every snapshot written before this
feature existed — so the condition is
`coalesce(data->>'source','manual') = 'plaid'`. A tombstone also
wins: if the user deleted that date's snapshot, a pull does not
resurrect it.

Both rows are stored and both are visible in history, each labeled
with its source. For the forecast anchor on that date, the manual
entry is the one that counts. Three reasons:

1. **The principle is already written down.** `overrides` says "an
   override is a statement about a date". A snapshot is the same kind
   of thing. A manual log is the USER's statement about a date and a
   pull is the APP's; the user's own statement outranks the app's on
   the same day.
2. **The reverse rule discards something a person deliberately
   typed, silently.** The common case is not hypothetical: you log a
   balance in the evening knowing a check has not cleared, the app
   opens at 11pm and pulls, and your number is gone with no event
   anywhere to tell you. "The bank is more authoritative" is true
   about the bank's ledger and false about what you know.
3. **It is self-correcting and costs at most one day.** Tomorrow's
   pull has a newer date and takes over with nothing to undo.

The case against, recorded because it is real: a bank balance is a
measurement and a typed one is a memory, and on average the
measurement is better. If the owner weighs that higher, the rule
becomes "newest by wall clock wins" and the change is confined to the
anchor selector.

**AVAILABLE is the balance, and the only one a user ever sees.**
Decided 2026-10-20. It already nets pending holds, which is nearer to
what the next two weeks can spend; "current" and "available" are a
distinction banks make and people do not, and showing both invites
the question "which one is my money". `last_current` is stored on
`plaid_accounts`, where no UI can reach it, because the day a number
looks wrong the first question is "wrong compared to what".

**PULL TIMING.** No schedule. On app open, web and iOS, if the last
pull is older than `BALANCE_STALE_AFTER_HOURS = 12` — one constant,
checked PER ACCOUNT server-side, so one pull serves every device the
owner is signed in on. Plus "Refresh now".

**The manual cap: 4 per account per day, with a 60-second
debounce** (decided 2026-10-20), and the button saying "Refreshed just now" rather than
failing silently. Worst case is then 2 automatic + 4 manual = 6 calls
per item per day, about 180 a month, which is a number worth knowing
before a bill arrives rather than after. Both numbers are single
constants.

Every Plaid call is logged server-side — user, timestamp, and trigger
(`open` | `refresh`) — so "pulls per user per month" is a query and
not a guess.

**LATER, NOT NOW:** plan-aware pulls the morning after a scheduled
paycheck or a large bill.

**WHICH PLAID PRODUCT, AND WHAT PLAID'S OWN SCREEN THEN SAYS.**
Researched 2026-10-20 against Plaid's docs, because the consent copy
has to match it exactly.

`balance` **cannot** be in the Link `products` array — Plaid's own
words: "the Balance product does not require explicit initialization
and will automatically be initialized when any other product is
initialized" — and the array must not be empty. So exactly one
product is named purely to get Balance switched on, and no endpoint
of that product is ever called.

Plaid's Data Transparency Messaging then lists that product's data
scopes on **Plaid's own consent screen**, before the user ever sees a
bank login:

| products | what Plaid's screen shows |
|---|---|
| `["identity"]` | Account and balance info · Contact info |
| `["auth"]` (Instant Auth / Instant Match) | Account and balance info · Contact info · **Account and routing number** |

Plaid's own scope descriptions: *Account and balance info* is
"account name, type, description, balances, and masked account
number"; *Contact info* is "account owner name, email, phone, and
address"; *Account and routing number* is "account number and
financial institution routing numbers".

**SO THE SETUP IS `products: ["identity"]`, not `auth`.** It is a
strict subset, and the scope it drops is the one that matters most —
an account and routing number is what moves money. We call neither
`/auth/get` nor `/identity/get`; the point is what the USER is shown,
and the only honest way to shorten that list is to ask for less.
`PRODUCTS` in `supabase/functions/_shared/plaid.ts` is one constant,
and the bullet marked PLAID-SCOPES in `src/content/connect.ts`
changes in the same commit if it ever moves.

**THE CONSENT SCREEN'S HARDEST SENTENCE** is the second bullet, and
the first draft of it was false: "Plaid only asks for your checking
balance" would have made Plaid's own screen — which names contact
info — look like the lie. It now says Plaid's access is wider than
ours, in those words.

**THE ENDPOINT LIST IS CLOSED.** `PLAID_ENDPOINTS` in
`_shared/plaid.ts` is the only door to Plaid in this codebase, and
`/auth/get`, `/identity/get` and `/transactions/*` are not in it. The
claim "we never receive your transactions" is checkable rather than
promised.

**PLAID PORTAL (my.plaid.com) IS NAMED IN TWO PLACES** — the consent
screen and beside Disconnect — because disconnecting ends OUR access
and does not touch Plaid's copy. Plaid's own help center is explicit
that disconnecting an app "stops future data sharing but leaves
existing data in place". A screen that omits this quietly implies
Disconnect is the end of it.

**SECURITY. TWO LOCKS ON THE TOKEN, NOT ONE** — the owner's call
2026-10-20, and the right one. RLS answers "can a client read this
row". **Encryption at rest answers the question RLS cannot**: what a
database backup, a disk image, a logged statement or a mistaken
`select *` by something holding the service role actually contains. A
Plaid access token is a standing credential against somebody's bank,
and it is the one value in this project where "behind a policy" is
not the same as "safe".

So `plaid_tokens` holds **no token** — it holds a Supabase Vault
secret id. The ciphertext is in `vault.secrets`, the key is not
readable from SQL, and the only path back to plaintext is
`plaid_read_token()`, a SECURITY DEFINER function revoked from
`public`, `anon` and `authenticated`. The removal queue works the
same way, and the ciphertext is deleted on a successful
`/item/remove` while the row stays, so "did we actually remove this"
keeps an answer.

**WHY A FUNCTION AND NEVER A PLAIN INSERT:** Supabase logs statements
by default, so `insert into vault.secrets (secret) values
('access-sandbox-…')` would write the token to the logs in clear.
`vault.create_secret()` exists to avoid exactly that, and every write
goes through it.

**STILL TO CONFIRM ON FIRST RUN:** the file is written against the
documented `vault.decrypted_secrets (id, decrypted_secret)` and has
not been run against the project yet. `\d vault.decrypted_secrets`
settles it, and the three proof queries are at the foot of
`supabase/plaid.sql`.

Tokens are never sent to a client, never logged, never in
an error message. Account deletion's purge calls `/item/remove` and
deletes the token row. `ITEM_LOGIN_REQUIRED` and its relatives raise
a reconnect prompt (Link update mode) rather than letting the balance
quietly go stale — a stale number that looks live is worse than no
number.

**WHERE THE CREDENTIALS GO:** Supabase **Edge Function secrets**, set
from the CLI (`supabase secrets set PLAID_CLIENT_ID=… PLAID_SECRET=…
PLAID_ENV=sandbox`, or `--env-file`) or in the dashboard under Edge
Functions → Secrets. Never in the repo, never in `app.json`, never in
any `.env` that gets bundled into a client, and never pasted into a
chat. `supabase secrets list` confirms the names without printing the
values.

**WEBHOOK FORGERY, AND THE ONE THING STILL OWED.** Hosted Link
reports a finished session by webhook, which arrives unauthenticated.
The handler treats the body as A TRIGGER AND NOTHING ELSE: nothing in
it is stored, the `link_token` is looked up in `plaid_link_sessions`
(a row only this app could have written), and the answer is then
asked of PLAID via `/link/token/get`. Someone who guesses a
link_token can cause us to ask Plaid a question about our own
session; they cannot tell us the answer. **Still owed before
production: Plaid's own `Plaid-Verification` JWT check**, which is
the proper answer to a forgery that costs us a call. Written down
rather than quietly skipped.

**IOS CAN SHIP WITHOUT A NEW BUILD — Plaid Hosted Link, verified
2026-10-20.** `react-native-plaid-link-sdk` is native code and needs a
binary, and the owner is out of builds until the monthly reset. Hosted
Link is Plaid's own answer for "the SDKs cannot be used": Link runs on
a Plaid-hosted page in a browser. **`expo-web-browser` is already a
dependency of build 13**, so opening that page adds no native input
and the fingerprint does not move.

The one real consequence: Hosted Link has NO frontend callback. The
`public_token` arrives server-side, via the `SESSION_FINISHED` webhook
and `/link/token/get`. That suits this feature rather than hurting it
— the app has nothing to do with the token anyway, and when the
browser sheet closes the client simply re-reads its own connection
state. It also means the missing Universal Links work (§10) does not
block this.

Plaid's own position is that the native SDKs convert better and feel
better, so the plan is: **Hosted Link now, the native SDK on the next
binary, with the server side identical either way.** Everything behind
`/link/token/create` is shared, so the swap is the opening gesture and
nothing else.

**iOS MUST FULLY SUPPORT AN ACCOUNT CONNECTED ON THE WEB** from the
first release of this, independently of where Link can be opened: the
Checking pill shows the connection and last sync, Settings shows bank
name / last sync / Disconnect, and pull-on-open and Refresh now both
work because both are server-side. Only the initial Connect needs Link
on the device.

**PRIVACY PAGES AND APP STORE LABELS — listed, not submitted** (the
owner submits):

- ~~`src/components/Privacy.jsx` — a "Connected accounts (optional)"
  section~~ **DONE 2026-10-30**, approved by the owner as drafted
  pending a voice pass; see the roadmap entry of that date. It was to cover: what is requested (checking balance), what is never
  requested (transactions), that credentials go to Plaid and the bank
  and never to this app, that Plaid is the processor, and that
  disconnecting deletes the connection immediately.
- The same page needs Plaid named as a sub-processor, with a link to
  Plaid's end-user privacy policy.
- A data-retention line: how long a disconnected item's row survives
  (proposal: deleted at disconnect, not tombstoned).
- **DONE 2026-11-21** (published with the listing; see "App Store
  Connect / TestFlight"). App Store Connect → App Privacy: **Financial Info → Other Financial
  Info** becomes collected, linked to the user, used for App
  Functionality only; **not** used for tracking. "Purchase History" and
  "Payment Info" stay NO — balance is neither.
- Third-party partner disclosure: Plaid, as a service provider.
- **DONE 2026-10-21: Plaid's `Plaid-Verification` JWT check**, which
  was the one item on this list that was code rather than paperwork.
  See the section above.
- The App Store description and any screenshot copy that says the app
  never connects to a bank has to stop saying it.

**TWO OF THOSE SENTENCES WERE LIVE, and are gone (2026-10-21).** The
landing page said "Free. No bank connection, ever — it never asks for
one" and the privacy page said "It never connects to your bank, so
there are no logins, account numbers, or card details at risk." Both
were true when written and became false the day Connect shipped to
the allowlist. The landing line is now the owner's "Free. No bank
connection required." — the promise that survives, because the
manual path is still complete and still the default. The privacy
paragraph now says connecting is optional and off unless you turn it
on, that all it reads is the checking balance and never transactions,
and that the bank login goes to Plaid and the bank rather than here.

`tests/connect.test.mjs` greps both pages for the three retired
phrases, because a false privacy claim is the worst kind of stale
copy and the obvious page was not the only one carrying it. **The
full "Connected accounts (optional)" section above was still owed** (written 2026-10-30) —
this was the correction, not the rewrite.

**The consent screen's Continue button was orange** (`bg-amber-500`),
the only button in the web app wearing a color the app does not have.
It is now the app's own gold, the two steps of the icon's hue that
the wordmark and the landing CTA already use: `#8e670b` on light,
`#eebb4d` on dark.

**"Off by default" came out of the toggle's sub-line (2026-10-21),**
on the owner's instruction: it was a fact about the switch the reader
is looking at, which can see for itself. The line is now
`CONNECT_TOGGLE_SUB` in `src/content/connect.ts`, because it had been
written out in both clients and the owner's one-line edit was
therefore two edits, either of which could have been missed.

**THE PILL, EXACTLY AS DICTATED 2026-10-20.** Text only, no icon.
Five states, and what they have in common is that the balance is in
the same place and reads the same way in all of them — the
connection is a detail about where the number came from, never a
different kind of number. There is a test for that too.

| state | pill |
|---|---|
| not connected | `$X · as of 10/17` |
| connected, fresh | `$X · synced 8:14 AM` |
| connected, manual log today | `$X · logged today` |
| connected, pulls failing | `$X · synced [last good date/time]` |
| needs reconnect | `$X · Reconnect` (gold) |

Tap when connected opens a sheet: Refresh now / Log manually / last
synced time. "Logged today" rather than "synced today" is the
collision rule surfacing: the number on screen is the one the user
typed, and claiming a sync would be claiming the wrong number.

**OTHER DECISIONS, 2026-10-20:** one linked checking account per user
— enforced by `plaid_items_one_per_user`, which is an INDEX and not a
table shape, so savings or brokerage later is `drop index` and
nothing else. Disconnect keeps every balance already pulled, as
ordinary history. Bank name appears only in Settings (Account page on
web, account info at the top of Settings on iOS). Beta allowlist: any
TestFlight tester who asks, up to the ten Trial slots, added by hand
with the insert written out at the top of `supabase/plaid.sql`.

**THE ALLOWLIST IS NOT A BETA FLAG AND DOES NOT COME OFF AT LAUNCH**
(2026-10-20). Plaid's Trial terms limit live connections to people
the owner personally knows, so Connect stays allowlist-gated through
the public App Store release and comes off when the plan does, not
when the app ships. It is checked in every edge function, not only at
the toggle: a feature gated in the UI alone is not gated. Everyone
else sees an ordinary, complete, manual app — which is the guiding
principle holding rather than a consolation.

**THE PER-ITEM FEE IS REAL, 2026-10-20.** Asked before production,
answered from Plaid's own docs: a product in the REQUIRED `products`
array is billed at Item creation under the one-time fee model
"regardless of how many API calls are made for it" — so **Identity
costs its per-Item fee even though `/identity/get` is never called.**
The escape in Plaid's docs does not apply here: `optional_products`
and `additional_consented_products` are not billed until used, but
`products` must contain at least one entry and `balance` cannot be
one, so something always lands in the billed array.

Balance itself is billed **per successful request**, which makes the
recurring cost the one to watch rather than the connection fee.
Worst case under the current constants is 2 automatic + 4 manual =
6 calls per item per day, about **180 a month per connection** —
and Plaid does not publish rates, so the real number arrives with
Production access. Both knobs are single constants in
`_shared/plaid.ts`: `BALANCE_STALE_AFTER_HOURS` (12) and
`MAX_MANUAL_REFRESHES_PER_DAY` (4). If the per-call rate makes 180 a
month uncomfortable, raising the staleness window is the cheaper
lever than lowering the cap, because the automatic pulls are the
ones the user never asked for.

**WHAT NAME PLAID LINK SHOWS THE USER:** `client_name` from
`/link/token/create`, which this app sends as **"Key Budget"** (Plaid
substitutes "This Application" only above 30 characters). So Link
reads correctly in sandbox today regardless of the dashboard saying
"Individual account". **The dashboard profile is what Plaid Portal
shows** when someone manages the connection there — and this app's
own consent screen sends them to Plaid Portal, so leaving it as
"Individual account" would point users at a page that does not name
the app they are managing. Fix it in the dashboard before production;
it is not blocking sandbox.

**THE SANDBOX END-TO-END, which is the acceptance test:** toggle on →
consent → connect → pull on open writes a snapshot → disconnect
removes the item → toggle off cleans up every token.

**IT PASSED ON WEB, 2026-10-21.** Owner's run, in order: manual $250
→ bar reads `logged 10/21/2026, 12:47 AM` → `last_synced_at` forced
back 13 hours → pull at 04:48:59 → **the manual figure survived**
(snapshot 250, source manual) → Use bank balance → $100, synced, and
**no Plaid call** → Refresh now → a real pull at 04:52:04 →
Disconnect → `plaid_items`, `plaid_tokens` and every `plaid_%` Vault
secret empty, `/item/remove` ok → toggle off → the plain `as of` bar
and Update balance are back, with both pulled balances kept as
ordinary history. One pull per open; the double pull is gone.

### Sign-in tokens left in the address bar (2026-11-23, web) — FIXED the same day, and the web moved to PKCE

The owner's report: after Google sign-in, the bar stayed on
`keybudget.app/app#access_token=...&refresh_token=...`, where
`detectSessionInUrl: true` should have cleaned it up. The app's own
code never touches the URL (`main.jsx` only redirects `/` in
standalone mode), so it was supabase-js 2.115 itself. Both causes were
reproduced in headless Chrome:

1. **Success cleans up badly.** `_getSessionFromURL` clears the tokens
   with `window.location.hash = ''`. That leaves `/app#`, and
   assigning the hash PUSHES a history entry. The token URL then sits
   one Back press away and in the address bar's suggestions.
2. **Failure doesn't clean up at all.** The hash is cleared only after
   a successful `/auth/v1/user` check. On any error the URL is left as
   it was: an expired token, a network failure, or the token URL
   reopened later from those suggestions with its access token
   expired. With `type=bearer` and a 403 from `/user`, the full token
   string stayed in the bar.

**The fix, two parts:**

- **PKCE** (`flowType: "pkce"` in `src/supabase.js`). Google and the
  email link now come back as `/app?code=...`. The code is one-use and
  worthless without the verifier this browser stored when sign-in
  began. The client trades it for the session and removes it with
  `replaceState`. Tokens never appear in a URL. Nothing in the Supabase
  dashboard changes: the redirect URL is still `/app`, and the email
  templates' `{{ .ConfirmationURL }}` handles PKCE.
- **A cleanup for every outcome** (`src/authUrl.ts`, wired in
  `src/supabase.js` as `landing`). Once the client has read the URL,
  every sign-in parameter is removed with `replaceState`, so nothing is
  added to history. That covers implicit tokens, the PKCE `code` and
  `sb_flow_id`, and `error`, `error_code` and `error_description` in
  either the query or the fragment. It runs whether the sign-in
  worked or not. The URL is read before the client is created, because
  the client starts reading it on construction. Other query parameters
  and fragments are left alone.

**One behavior change, on purpose.** An email sign-in link opened in a
DIFFERENT browser no longer signs in, because that browser has no
verifier. Before, it signed in whichever browser the mail app picked,
which is the case the 6-digit code exists for (see SignIn.jsx). The
sign-in screen now says so: "That sign-in link didn't finish in this
browser. Try again here, or enter the 6-digit code from the same
email." A sign-in that came back with an error says "Sign-in didn't
finish. Please try again." Before, a failed return showed a silent
sign-in page. An old implicit token URL is refused by the PKCE client,
cleaned, and gets the same message. It does not sign in.

iOS is untouched: `mobile/lib/supabase.ts` has its own client, with
`detectSessionInUrl: false`.

**Tests:**
- `tests/auth-url.test.mjs`, in `npm test`, 25 checks:
  - what counts as a sign-in result;
  - what is removed and what is kept;
  - the error text;
  - the messages;
  - that the client uses PKCE, reads the URL before it is created, and
    cleans with `replaceState`, never by assigning the hash.
- `scripts/drive_auth_url.mjs`, run by hand like the other drives:
  real Chrome, Supabase faked at the network, a fresh profile per
  case, 21 checks:
  - a PKCE code is exchanged, the bar is `/app`, and history does not
    grow;
  - an old token URL is cleaned without a history entry and does not
    sign in;
  - a code with no verifier is cleaned, never exchanged, and gets the
    6-digit-code message;
  - a refused code is cleaned;
  - errors in the query and in the fragment are cleaned;
  - unrelated parameters stay;
  - pressing Google sends `code_challenge` with `S256`, still to `/app`.

  Against the old code, 14 of the 21 fail.

**Not fixable from here:** token URLs from before this fix are still in
the browser history of anyone who signed in with Google on the web.
Deleting the `keybudget.app/app#access_token=` entries from browser
history removes them. Signing out of the web app ends that session, so
the refresh token in such a URL stops working.

### The Budget's row drag: the bar is where the row lands (2026-11-22, web) — FIXED the same day

The owner's report, web only: a row could not be moved to the very top
or the very bottom of its group, the drop bar did not always show where
the row landed, and dragging was not smooth. iOS is untouched (it has
no drag-to-reorder).

**Why each happened.** The bar and the drop were two separate answers.
The bar was a thicker TOP border on whichever row the pointer was over;
the drop split that row at its middle. So in the lower half of any row
the bar sat above it and the row landed below it. Only rows were drop
targets, so letting go above the first row (the section header) or below
the last (the next header or TOTAL OUT) did nothing. Most of the
not-smooth came from that border: thickening a row's top pushed every row
below it down mid-drag, which moved the rows under the pointer and
re-targeted the drop. It also flickered, because `dragleave` fires every
time the pointer crosses from one cell to the next. And every
`dragover` set state, which re-rendered the whole grid.

**Now there is one answer, in `src/engine/rowDrop.ts`.** A group of n
rows has n + 1 slots: 0 above the first row, n below the last.
`slotAt` picks the slot by how many row middles the pointer is below,
clamped to the group, so anywhere above it means the top and anywhere
below it means the bottom. `slotLine` is where the bar goes for that
slot, and `moveForSlot` is the move. A slot either side of the dragged
row would change nothing, so it gets no bar and no move.

`BudgetView.jsx`:
- The drop target is the whole Budget card, not the row. A drag still
  can't leave its group (a section, or one Saving/Debt cluster), because
  the only slots are that group's gaps.
- The bar is a single absolutely positioned element moved with
  `transform`, so it never changes a row's height.
- Pointer moves update a ref and the bar's style once per animation
  frame. Only the faded dragged row is React state, so a drag doesn't
  re-render the grid.
- On drop, the bar is first settled on that exact position, so the move
  is the one the bar shows, not one a frame old.

**Tests.** `tests/budget-drop.test.mjs`, in `npm test`, 23 checks:
- the slot math;
- an exhaustive check: groups of 1 to 6, every dragged row, every pointer
  height, 4,032 drags, each landing between the two rows the bar was
  drawn between through the real `reorderList`, with a bar shown exactly
  when the order changes;
- the first and last positions reached from beyond the group;
- a render check: one hidden bar, a `data-row-key` on each draggable row,
  the old border gone, and nothing draggable without `onReorderDrop`.

Also checked once in headless Chrome against the fixture app (not kept
as a script):
- real Puppeteer drags moved the last bill to the very top, the first
  to the very bottom, and a drop on the lower half of a row put it below
  that row;
- 66 in-page drags over the bills, from every row to heights from
  above the group to well below it: every row landed with its edge on
  the bar.

### "Someone else changed this" with nobody else there (2026-11-11, the owner's phone) — FIXED the same day

Reported: November's actual for Electric (161.29) entered on the
Spending tab, Done pressed, and the conflict popup said the change
wasn't saved. No other device had the app open. Reload showed 161.29.
The bank had synced at 10:08 and this was 10:14. Found first and held
for the owner's go; fixed the same day once he gave it (see **The fix**
at the end).

**Cause: one Done saved twice, and the second save conflicted with the
first.** The actual's field in `mobile/app/(tabs)/spending.tsx` calls
`save` from both `onSubmitEditing` and `onBlur`. On iOS the Done key
fires submit and then blur, so two `commit`s start in the same moment.
Both read the same state, so the store (`mobile/lib/store.ts`) plans
the same write twice from the same baseline and version map:
- A first actual for a month is a new row, so both plan an insert. The
  first lands. The second gets 23505, and tries to revive a deleted row.
  None exists, because the row is live, so it reports `conflict`.
- An actual that already had a value goes the same way, through the
  version-guarded update: the first bumps the version, so the second
  matches zero rows.

Reproduced with a throwaway jest test: the real store against a fake
`budget_entities` with the server's version and revive rules. Submit
then blur gave one written insert, one 23505, one zero-row revive, and
the popup. Blur alone gave one insert and no popup.

**The bank sync is not the cause.** `plaid_write_balance` writes only
`accountSnapshot` rows, never an actual's. The phone also re-reads its
state after its own pull writes.

**Was the entry at risk? Not as it went: the first write landed, which
is why Reload showed it. But Dismiss would have put it at risk.** The
failed second commit rolls the screen back to the state before the
edit. The store, though, has already taken the first save's state as
its baseline. Any later edit is then diffed against that baseline, and
the actual is missing from the screen's state, so it plans a TOMBSTONE
for it. The repro shows it: popup, Dismiss, then an October actual
typed in, and November's row was deleted. Reload avoids this by
re-reading everything.

**The fix (four parts, phone only):**
- **Commits queue** (`StateProvider.commit`). They run one at a time,
  and each applies its change to the latest state when its turn comes,
  not to the state the screen held when it was asked. A repeat of a
  change that already landed plans no writes. This covers any two
  commits asked for together, not just this field.
- **The field saves once.** `onSubmitEditing` is gone from the Spending
  actual; Done blurs the field, and the blur saves.
- **A conflict has only Reload.** `SaveFailure` shows no Dismiss for a
  conflict, and Android's back acts as Reload. Dismiss stays for a
  dropped connection, where the store's picture is still right.
- **The store refuses to write after a conflict until the next load**
  (`stale` in `lib/store.ts`). A save planned from a picture the server
  has moved past is how the deletion happened, so it can't run even if
  some future screen asks for one.
- Also: the Spending box now shows the saved value whenever that value
  moves (a Reload, or a failed save rolled back). It used to keep the
  typed draft, so after Reload it showed a number the server didn't have.

`mobile/__tests__/save-conflict.test.tsx` runs the real store against a
stand-in `budget_entities` with the server's version and revive rules,
and asserts what reached it: Done saves once with no popup; two commits
asked for together make one write; two different edits in a row make an
insert and an update; a real conflict (another device bumped the row)
shows Reload only, the store refuses a write until Reload, and after
Reload the box shows the server's value and saving works again. The
first four fail on the code before the fix.

### First connections: why they save through recover, and six fixes (2026-11-17, production)

**What was found (2026-11-16, report only).** The last two real
connections (Capital One on 11/3, USAA on 11/15 local / 02:20 UTC 11/16)
both saved through `recover`. From `plaid_api_log` and
`plaid_link_sessions`:
- **iOS had no "app catches success" path at all.** The phone opened
  Hosted Link with `openAuthSessionAsync(url)` and no completion URI,
  so the browser never closed itself; the user closed it, the app learned
  nothing from that, and recover ran. Recover was in practice the normal
  iOS path.
- **Plaid has never sent production a SESSION_FINISHED or
  ITEM_ADD_RESULT.** Every inbound webhook ever logged: production got
  `LINK/EVENTS` only (11/3 22:22:09, 11/16 02:20:17), which shows
  delivery works; sandbox on 11/6 got a verified SESSION_FINISHED that
  saved the Item. USAA's session has `item_reported_at` null. Whether
  one arrived AFTER recover had closed the session can't be known: the
  webhook answered "unknown session" before logging anything.
- **Three billed `/accounts/balance/get` in 30 seconds**, where one was
  meant: (1) 02:20:37 recover, the save's own read (12.5 s for USAA);
  (2) 02:20:42 open, started about 02:20:30, because the Item row had
  been written at 02:20:25, before that read, so the app's pull-on-open
  saw a bank that had "never synced", reached Plaid, found no account
  row (written 02:20:37) and threw the answer away; (3) 02:21:06 open,
  because (2) then gave its claim back with `plaid_release_pull`, which
  set `last_synced_at` back to null over the stamp the save had just
  written.
- Recover also ran at 02:18:47 and 02:19:28, mid-Link (iOS's sign-in
  prompt and the OAuth trip to the bank both bring the app to the
  front). Recover then closed any session whose Plaid answer showed an
  exit and no Item, which in an OAuth flow (several link sessions under
  one token) can be the session about to produce the Item.

**The six fixes, on the owner's go, in his order:**
1. **A give-back can't wipe a newer sync.** `plaid.sql` §9a adds
   `plaid_claim_pull_at` (returns the exact time it wrote) and
   `plaid_release_pull_at` (puts the clock back only `where
   last_synced_at = p_claimed_at`). plaid-balance uses them and falls
   back to the old pair on a database without §9a.
2. **No pull while a save is in progress.** plaid-exchange reads the
   balance BEFORE writing the Item, so the Item appears only with its
   balance, already synced when the snapshot will be written (the
   caller's zone known); otherwise unsynced, for the client's pull. A
   snapshot that fails to write puts the Item back to unsynced (only if
   nothing wrote since). Because the claimed session is closed and the
   Item not yet written during those seconds, recover now reports a save
   in progress as `ALREADY_EXCHANGING` with `pending_until` (evidence: a
   successful `/item/public_token/exchange` for the user in the last 2
   minutes and no Item), so Settings says "Finishing…" rather than
   "Connect your bank". And Settings' `ask()` now re-reads the
   connection whenever recover is no longer finishing, so a bank the
   webhook saved (recover: NO_OPEN_SESSION) shows instead of Connect.
3. **The account is checked before a pull is spent.** plaid-balance
   answers `no_account` before claiming or calling Plaid.
4. **Webhooks for closed sessions are logged.** `(inbound) <type>/<code>`
   with `session_closed`, `session_expired`, `session_unknown` or
   `no_link_token`, so a late SESSION_FINISHED is visible from now on.
5. **Recover never closes a session while Link may still be open.** An
   exited, Item-less session is left open (not counted as finishing)
   until it is over an hour old (Hosted Link's URL lives 30 minutes by
   default, plus a session started late in that window). SESSION_FINISHED,
   Plaid saying the whole flow is over, still closes it at once.
6. **Plaid redirects back into the app.** Plaid's Hosted Link docs
   (plaid.com/docs/link/hosted-link, /docs/api/link#linktokencreate),
   read 2026-11-17: `completion_redirect_uri` is where Hosted Link
   redirects "upon completion of the Link flow"; it fires on success AND
   exit ("you cannot assume that receiving this URI means a successful
   connection"); a custom scheme is fine ("any value you'd like, as long
   as it isn't a reserved one"); and "unlike the `redirect_uri` value,
   this URI does not need to be registered with the Plaid Dashboard".
   The docs recommend ASWebAuthenticationSession on iOS, which is what
   `openAuthSessionAsync` uses. `is_mobile_app` was NOT set: it requires
   an https `redirect_uri` registered in the Dashboard (a Universal Link)
   and the app has none. So plaid-link-token adds
   `completion_redirect_uri: "keybudget://plaid-done"` when the phone
   sends `return_to_app: true`, and the phone opens the browser with that
   URI as its callback, so the browser closes itself when Link is done.
   An app without the OTA sends no flag and gets Hosted Link as before,
   so the function and the OTA can ship in either order. What the docs
   do NOT say: whether this makes SESSION_FINISHED arrive sooner, or at
   all, in production; nothing says the redirect changes webhook timing.
   Recover stays the backstop. Not seen on a device or against
   production Plaid yet.

**Tests.** `tests/plaid-exchange.test.mjs` runs the real plaid-exchange,
plaid-link-token and now plaid-balance handlers against a fake database
and a fake Plaid, one section per fix (16 of the new checks fail on the
old functions). `mobile/__tests__/connected.test.tsx`: the webhook-saved
bank shows after NO_OPEN_SESSION, and the browser opens with the
completion URI after a mint carrying `return_to_app` (both fail on the
old phone code). `tests/edge-functions.test.mjs`: the server's and the
app's completion URI match and use the app's scheme; §9a is in
plaid.sql and service-role only.

**To make it live:** run plaid.sql §9a in the SQL editor (just that
block; the functions fall back without it, so the order is not
critical), then deploy plaid-exchange (`--no-verify-jwt`), plaid-balance
and plaid-link-token. OTA 35 carries the phone half.

### Capital One, lost after Plaid and rescued with minutes left (2026-11-03, production)

**What happened.** A tester (iOS build 13, OTA 23) connected Capital
One over OAuth through Hosted Link at about 22:20 UTC and finished
every Plaid step. Back in Settings the toggle was on and the screen
said "Connect your bank" again, even after a full restart. She tapped
it twice more (sessions at 22:22:42 and 22:24:10, both abandoned
before the phone-number step). `plaid_items` was empty and there was
no `/item/public_token/exchange` anywhere in `plaid_api_log`. Recover
had run four times, answered ok, and exchanged nothing.

**Three defects, all in `plaid-exchange`:**

1. **Recover asked about the user's NEWEST open session only.** Each
   retry became the newest, so recover asked about an empty one,
   closed it, and never asked about the 22:20 session that held the
   Item. Those are the four `/link/token/get` rows.
2. **Only `link_sessions[0]` of Plaid's answer was read.** An OAuth
   bank sends the user away to the bank and back, so one link token
   can carry more than one session, and the Item need not be in the
   first.
3. **Any empty answer closed the session for good**, in both the
   webhook and the recover paths. An answer read before Plaid had
   written the result was final. This is the likeliest reason the
   ITEM_ADD_RESULT webhook did not save it either.

**Rescued, without a second Link or a second slot.** The fix was
deployed as v15 at 22:33 (`--no-verify-jwt`, as always for this
function). The owner reopened only the 22:20 session in SQL, and the
tester brought the app back to the foreground. Recover found the Item
and exchanged it at 22:34:42, about 16 minutes before the public
token expired. Capital One, status ok, balance pulled. **One slot
spent, which is the correct number.**

**The fix (v15):**
- **Recover asks every open, unexpired session, newest first** (up
  to five), and exchanges the first that has an Item.
- **`_shared/linkResult.ts` reads the whole answer:** every session
  entry, every `item_add_results` entry, and the older
  `on_success.public_token`.
- **A session closes without an Item only when Plaid says the user
  exited and no entry has one.** Anything else is "not yet" and stays
  open: recover answers `ITEM_NOT_READY`, and the webhook leaves it
  for recover.
- **The session is claimed atomically** (`used_at` set where it was
  null) only once there is a token to exchange, so ITEM_ADD_RESULT,
  SESSION_FINISHED and recover cannot all exchange it. If the
  exchange itself fails the claim is released, so the session stays
  recoverable until its link token expires.

**Tests:** `tests/plaid-exchange.test.mjs` (in `npm test`, 31 checks)
bundles the deployed `index.ts` unchanged and runs real requests
through it, with only the database, Plaid's HTTP call, the caller and
the signature check faked. It covers:
- tonight exactly: three open sessions, the Item in the oldest, and
  the token in its second entry;
- an empty early answer (webhook, SESSION_FINISHED and recover) not
  closing the session, and the next recover connecting;
- an exit still closing it;
- the webhook path finding a token in a later entry;
- the webhook and recover exchanging only once between them;
- a failed exchange giving the session back.

Against the old function the first case fails: it never finds the
Item.

**THE SAME NIGHT, TWO FOLLOW-UPS (owner's calls):**

**1. The double pull after recover.** `/accounts/balance/get` ran at
22:34:46 (trigger recover) and again at 22:34:52 (trigger open). The
first was the exchange's own read of the account, whose balance it
threw away. The second was the client's pull-on-open, which then
wrote the snapshot. Both are billed. **The exchange now keeps that
balance:** it writes it as the first snapshot, through the same
`writeBalance` as plaid-balance (moved to
`_shared/balanceWrite.ts`), and marks the Item synced
(`last_synced_at`, `time_zone`). So the open pull that follows finds
it fresh, and `plaid_claim_pull` makes no call.
- **Only with the caller's time zone.** The web's finish and recover
  now send `timeZone`. A webhook has none, and a snapshot's date is
  the forecast's anchor, so a webhook-finished connection leaves the
  first balance to the client's pull, as before.
- The client's "open" pull after connecting stays. It costs no Plaid
  call when the exchange saved the balance, and it is the fallback
  when it could not.

**2. "Finishing your connection…" instead of "Connect your bank".**
Showing Connect over an unfinished session is what invited the two
retries. Now, while recover reports a session still open and under
30 minutes old (`pending_until`, from the newest open session's
`created_at`), Settings on both clients:
- says FINISHING ("Finishing your connection…" and "You don't need to
  connect again", in `src/content/connect.ts`);
- draws no Connect button;
- keeps asking: when Settings opens, when the app or tab comes back,
  and every 20s while Settings is open (`FINISHING_POLL_MS`).

When the time is up, or recover finds nothing open, Connect comes
back. A session the user backed out of is closed by recover, so it
does not hold Connect. A lost reply keeps the last answer rather than
flipping to Connect. `pendingUntilNow()` carries the phone's
cold-start answer to a Settings screen opened later.

**Known cost, accepted:** a user who swipes the in-app browser away
without exiting Plaid leaves a session with no exit recorded, so
Connect stays hidden for up to 30 minutes. That is the price of never
offering a second Link over a first that may still land.

**A failed web save no longer says "try again" while it is finishing
(amended, same day).** When `finishLink` failed after Plaid finished,
the web said "...couldn't finish saving it (CODE). Nothing was kept —
try again." directly under "Finishing your connection…", since the
failed save leaves the session open for recover. Now the failure asks
recover at once (the save may already have landed) and keeps only the
code. The line is chosen when drawn:
- while finishing: SAVE_SLOW, in gray: "Your bank connected, but
  saving it is taking longer than usual. We're still finishing it,
  you don't need to connect again.";
- once the session has run out with nothing found:
  `saveFailedText(code)`, the old red "try again" line, beside Connect.

Both are in `src/content/connect.ts`. Web only: the phone never calls
`finishLink`. `drive_finishing.mjs` gained both cases (8 checks), with
a stubbed `window.Plaid`; the fixture now answers plaid-link-token
and a web `public_token` exchange (`plaid.exchange`). The old
component fails the "still finishing" check.

**Tests:**
- `tests/plaid-exchange.test.mjs` is now 42 checks. Added: the
  balance kept, one balance call, the Item synced; no snapshot
  without a zone (webhook); `pending_until` for a young open session,
  none past 30 minutes, none with nothing open, none after an exit.
- `mobile/__tests__/connected.test.tsx`: five cases. Finishing hides
  Connect; Connect with nothing unfinished; Connect after it runs
  out; a foreground lands the bank; polling every 20s.
- `scripts/drive_finishing.mjs` (6 checks, web, by hand): Finishing
  and no Connect, a tab coming back landing the bank, and Connect
  back once it runs out. The fixture gained `plaid.noItem` and
  `plaid.recover`.

### Plaid never opened, and Settings said it was finishing (2026-11-03, sandbox, the owner's phone)

**What happened.** The owner (his own sandbox test account, sandbox allowlist,
iOS build 13, OTA 24) tested an OAuth bank. He tapped Connect once and
then Continue. Settings showed "Opening your bank…" with a spinner, and
nothing else ever appeared: no browser, no Plaid. After he left and
reopened Settings, it said "Finishing your connection… Your bank is
connected at Plaid", with Connect hidden. That was false.

**Why it hung (diagnosed from the code; the session row and the API
log were not readable from the repo).**
- plaid-link-token writes the `plaid_link_sessions` row before it
  returns the URL. Since a row existed, the token was minted and the
  phone reached `WebBrowser.openAuthSessionAsync`.
- Continue closes the consent sheet (a UIKit page sheet) and starts
  Link in the same tap. Sandbox mints a token quickly, so Plaid's
  browser was presented while the sheet was still sliding away.
  ASWebAuthenticationSession anchors to the key window. Presented
  mid-dismissal, it can show nothing, and its completion never fires.
- `openLink` had no try/catch and no time limit. A browser call that
  never returns, or throws "already open", left the spinner up for good.

**Fixes (phone):**
- `openLink` waits for the sheet's `onDismiss` before presenting the
  browser. `NativeSheet` gained `onDismissed`, with an 800ms fallback.
  The wait runs alongside the token request.
- Any auth session left hanging by an earlier attempt is dismissed
  first, so iOS does not refuse the new one.
- **10 seconds at most** (`LINK_OPEN_TIMEOUT_MS`). If the browser has
  not come back by then, the spinner stops and Settings says "Plaid
  didn't open. Nothing was connected." with **Try again** (`DIDNT_OPEN`).
  The watchdog never closes a browser that might be up: if Plaid is in
  front, the message is drawn behind it, and the flow carries on when
  the browser returns. A throw from the browser shows the same message
  at once. A newer attempt makes an older one's late answers stale
  (`attempt` ref), so a token minted after giving up opens nothing.
- A reconnect that does not open gets an alert instead, because there
  is no Connect row to put the message in.

**Wording:** "Opening your bank…" is now "Opening Plaid…" (`OPENING`,
in `src/content/connect.ts`). It is Plaid that opens; the bank comes
later, inside Plaid. The reconnect label and the web's label use it too.

**"Finishing" now needs evidence (server, plaid-exchange).** It
replaces "any open session under 30 minutes old" with real evidence
that the bank connected (`hasEvidence`, `_shared/linkResult.ts`):
- Plaid's /link/token/get has a public token for the session; or
- Plaid says the session completed (`finished_at`, no exit); or
- an ITEM_ADD_RESULT webhook arrived for it. The verified webhook now
  sets `plaid_link_sessions.item_reported_at`, a new column in
  `supabase/plaid.sql`.

`pending_until` runs from the newest session with evidence. A public
token whose exchange failed also counts, as does ALREADY_EXCHANGING,
since recover retries both. An open session with none of these answers
`NO_RESULT`: Connect shows right away. The session stays open, so
recover still finds it if it lands after all.

`item_reported_at` is read apart from the other columns
(`_shared/linkSessions.ts`). A database without the new column loses
only that one kind of evidence, and recover keeps working.

**The 10-minute reservation (plaid-link-token).** An unfinished session
used to reserve Connect for ten minutes (ALREADY_STARTING), so after
the hang even a working Connect would have been refused. Now only an
in-flight session with evidence holds it, which is checked through
/link/token/get. The abandoned session is not closed. The phone treats
an ALREADY_STARTING answer as "finishing": it asks recover rather than
showing "Couldn't start".

**Cost, accepted:** a second Connect in another tab, while a first
Plaid is open in which nothing has finished yet, now mints a second
token. If both finish, the safety net removes the second Item, but on
production that is a spent slot. It needs two tabs on the web; the
phone's browser is modal.

**Deployed 2026-11-05:** plaid-exchange v17 (`--no-verify-jwt`) and
plaid-link-token v11 (JWT on). The owner also added the
`item_reported_at` column. The sandbox OAuth retest passed: Platypus
OAuth Bank connected and saved on the first try.

**Clearing the stuck state.** Once the new plaid-exchange is deployed,
the owner's session has no evidence, so Finishing goes away by itself.
To close it now: in SQL, set `used_at = now()` on his open
`plaid_link_sessions` rows. It is sandbox, and Plaid never opened, so
nothing can be lost.

**Tests:**
- `tests/plaid-exchange.test.mjs` is now 55 checks:
  - no evidence: no Finishing, and the session stays open;
  - opened but nothing finished: no Finishing;
  - each kind of evidence counts: a webhook, a completed session, a
    public token whose exchange failed;
  - `pending_until` runs from the evidence session;
  - with no `item_reported_at` column, recover still connects;
  - the real plaid-link-token handler: an abandoned session does not
    hold Connect, while a completed one, a public token and an
    announced Item each do.

  The old functions fail 6 of these.
- `mobile/__tests__/connected.test.tsx`, six cases:
  - "Opening Plaid…";
  - the browser waits for the sheet;
  - the timeout gives Try again, and Try again opens it again;
  - Try again ends a hung browser;
  - a browser that throws says so at once;
  - NO_RESULT shows Connect.

  The old component fails 5 of them. The browser and the timeout are
  mocked (1.5s in the test).

### The page scrolled behind every modal (2026-11-03, web)

Owner's report: with Settings → Account open, the mouse wheel and the
trackpad scrolled the page behind the modal. It was every modal, not
just that one: none of the web's sixteen `fixed inset-0` scrims (in 17
files: Settings, Account, the event form, Update balance, the confirm
dialog, the setup modals, ConnectedAccount's confirm, Wipe and Delete,
the error boundary's dialog, the tour's scrim, ...) locked anything.

**FIXED ONCE, IN ONE PLACE.** Every scrim is now `<ModalBackdrop>`
(`src/components/ModalBackdrop.jsx`), which takes the old div's
classes and adds `fixed inset-0` itself. The lock is
`src/shared/scrollLock.js`:

- `overflow: hidden` on `<html>` while any modal is open: wheel,
  trackpad, keyboard and (iOS 16+) touch all stop, and the page keeps
  its position.
- **Counted, not on/off.** A confirm stacked on Settings (Wipe all
  data) is two backdrops; closing the top one leaves the page locked.
  The first lock saves the page's state, the last unlock restores it.
  Settings → Account swaps one modal for another in a single render,
  which unlocks and relocks in the same frame, invisibly.
- **No layout shift:** the scrollbar's width (`innerWidth −
  clientWidth`) is paid back as padding on `<body>`. Zero on overlay
  scrollbars, so nothing is added there.
- **Exact restore:** on the last close, the inline styles we replaced
  are put back and the page is `scrollTo`'d to where it was, with
  `behavior: "instant"`, in case focus or a resize nudged it.
- A layout effect, so the lock lands before the modal's first paint.

The modal's own side is two `:where([data-modal])` rules in
`src/index.css`, zero specificity so a panel's own classes win: any
panel is at most the window's height and scrolls itself (most already
said `max-h-[90vh] overflow-y-auto`; Confirm, Update balance, Wipe,
ConnectedAccount's confirm, the error dialog and the contribution
prompt did not, so on a short window their bottom used to be cut off),
and `overscroll-behavior: contain`, so reaching a panel's end does not
pass the rest of the gesture on to anything behind it.

**THE TOUR'S SCRIM LOCKS TOO.** It is a full-window `fixed inset-0`
with a background like the rest, and scrolling under a dimmed page
reads as broken. Its stops change tabs; none of them scroll. If a stop
ever needs the user to scroll, its scrim stops being a ModalBackdrop
and the gate below has to be told why.

**SO A NEW MODAL CANNOT FORGET:** `tests/modal-lock.test.mjs` (in `npm
test`, 14 checks) fails on any `fixed inset-0` with a `bg-` class
outside ModalBackdrop.jsx. The only bare `fixed inset-0` left are the
invisible click-away layers under three dropdowns (ExportMenu,
AccountStrip, the Ledger's column menu). Those are not modals, and the
page keeps scrolling under an open menu. The same suite drives the
lock's count against a stand-in document: stacked modals, the gutter,
the restore, a stray extra close.

**In a browser:** `scripts/drive_modal_lock.mjs` (25 checks, by hand)
scrolls the Ledger to 300px, opens Settings in a 520px-tall window,
and wheels over the scrim and the panel. Settings scrolls to its end
and past it while the page stays at 300; PageDown and End don't move
it either. Then Wipe all data on top, wheel, Cancel: still locked.
Then Settings → Account (the report), wheel, close: back at exactly
300, no padding left, and the wheel scrolls the page again. The page
shows a real 15px scrollbar, and `main` does not move sideways when
it goes. (`openFixtureApp` gained `scrollbars: true`: Puppeteer passes
`--hide-scrollbars` by default, which would make that check pass for
nothing.) **With the lock switched off, 12 of the 25 fail.**

`drive_calendar_ink.mjs` failed 3 checks on 2026-11-03, for a reason
unrelated to this change. The $0 row was put on "today", which that
day also had a fixture bill. Its "first free day" was tomorrow, which
is where the drive puts the Tuition overdraft. It now finds two free
days, two or more days out, in one month. All 18 pass. Every other
drive passed unchanged.

Web only; no OTA. The phone's modals are React Native `<Modal>`s
and sheets, presented over the screen by iOS, so nothing behind them
gets the gesture.

### The full mutation run crashed the Mac twice (2026-10-30/31)

Started after the batch below, at `6d44a5d`, with 514 mutations:
first on six shards, then on four under `nice`. **Both runs took the
owner's Mac down**; macOS logged a JetsamEvent (memory pressure) and a
disk-writes report. Each shard is a jest run and, for the
drive-backed mutations, Vite and Chrome as well. **Neither run left a
result**, because `mutate_all.mjs` merges only once every shard has
finished.

What it left was one mutated `lib/edit.ts` in each shard worktree.
Each was restored from its own `.mutate-restore.json` with
`recoverJournal()`, checked clean against the commit, and the
worktrees removed. The main tree was never touched; a worktree is
exactly the isolation it was built for.

**The standing rule now, the owner's:** no mutation run without his
explicit go, and never more than two shards. `mutate_all.mjs` defaults
to 2 and REFUSES `--shards` above it, so a bare invocation is no
longer the dangerous one. The 21 new mutations and 6 repointed ones
written for this batch (`6d44a5d`) are committed and pass preflight,
but **have not been run.**

### The bank stops being asked on every focus, and the balance re-reads itself (2026-10-30)

Four owner reports about one strip, fixed together because they are
one mechanism.

**1. "syncing…" ON EVERY RETURN, web and (since OTA 17) iOS.** A
return asked plaid-balance, and the client could not know until the
answer whether a pull would happen, so it said "syncing…" for every
ask. **`plaid-balance` now returns `next_pull_in_seconds`** — the
remaining 12-hour window by the SERVER's clock, from
`nextPullInSeconds` in `_shared/plaid.ts` — on the fresh answer, the
cap and a pull. `pullBalance` records it as a deadline on two device
clocks (`deadlineFrom`), and a focus or foreground does NOT ASK AT
ALL until `pullDue` says so. **Either clock can end the wait**: the
wall clock can be wrong, and performance.now() may not advance while a
laptop sleeps, which is the overnight tab the window exists for.
Skipping needs both to agree it is too soon. A cold start always asks
(a new process has no deadline), a failed call forgets the deadline,
and an old server that sends none leaves every return asking — so the
worst a clock fault can do is delay a pull to the next launch. This
reverses the 10-26 "no client clock is ever consulted" on the owner's
instruction, with the reason it was written still answered: the
client never compares its clock to a server timestamp, only measures
a duration the server gave it.

"syncing…" now means a pull is really likely: a return that asks only
does so once the deadline has passed. A swipe on the phone always asks
(somebody asked) and says "syncing…" only if a pull is due. **Deployed:
`plaid-balance`, 2026-10-30, by CLI**; it boots and refuses an
unauthenticated call.

**2. "as of 10/27" on an iOS cold start, before "synced 7:50 AM".**
For the second before the connection row arrived, the pill drew the
MANUAL label on an account with a bank. `pillStateOf` takes a sixth
argument, `connecting` — the row has not been read yet on an account
with connected features on — and answers "syncing". Both clients pass
it. Once the read is done it is false again, and an account with the
feature on but nothing connected reads "as of" like any other.

**3. "synced 7:50 AM" BESIDE $818.50, on a phone that had pulled.**
The Ledger did not recompute until a swipe showed $3,065.69. A mounted
test of the obvious path (cold start, pull writes, state reloads)
PASSED against the old code, so that was not it. What fits every
symptom is a pull the phone never heard the end of: the server wrote,
the reply was lost, `wrote` stayed false, and the next ask read a
moved `last_synced_at` while the server said "fresh". The stamp moved;
nothing re-read the state. **`syncMoved(before, after)`** now forces a
re-read whenever `last_synced_at` advances, by any route — this
device's lost reply (one select on our own table after a failed pull
says whether the server wrote anyway), another device's pull, or one
found on the way back. `load()`'s result is renamed `reload` from
`wrote`, because that is what it now means.

**THE PHONE NOW HAS A MOUNTED TEST OF THIS, `mobile/__tests__/connected.test.tsx`**
— the counterpart of the web's drive_connected. The server is stood in
for the way the real one behaves: a pull writes into the rows
loadState reads, and only a re-read shows it. Eight cases: the
cold-start reload, "syncing" while the row is being read, "as of" once
it knows there is nothing, the lost reply, another device's pull found
on return, no ask inside the window (not even our own table), an ask
once it lapses, and a silent swipe. **Six fail against the old
client**; the two that pass either way are the positive controls.
`scripts/drive_connected.mjs` gained a section: five tab returns
inside the window ask nothing and never draw "syncing", and the first
return after the server says "due" asks. Against the old App.jsx: six
asks and a "syncing" flash.

**4. THE BROWSER FIXTURE THOUGHT IT WAS TOMORROW.** drive_connected
failed four checks at HEAD, before any of this: `fixtureApp.mjs` took
"today" as the UTC slice of `now`, so after 8 PM Eastern its
stand-in for plaid-balance looked for tomorrow's snapshot row, wrote
nothing, and answered "written" anyway. Found at 10:17 PM. It reads
`todayISO()` now. The calendar's Greenwich bug, in the harness.

**THE COPY IN THE SAME BATCH, all the owner's wording:**

- The privacy page's "Connected accounts (optional)" section, approved
  as drafted pending a voice pass, with the "What I collect" bullet
  replaced by: "If you connect your bank: your checking balance, the
  account's name and last four digits, and your bank's name. More on
  that below." Every sentence was checked against `plaid.sql` and
  `plaid-disconnect` before it was shown to him; the paragraph on the
  two records that outlive a connection (`plaid_api_log`'s user id,
  `plaid_item_creations`' bank name) is there because the page's own
  "your data is deleted with it" is only true with it said.
- **"removes Key Budget's access right away" was not true when Plaid
  is unreachable** — the token is queued and retried hourly. The
  consent bullet and `DISCONNECT_NOTE` now say "ends Key Budget's
  access at once, or keeps trying every hour if Plaid can't be
  reached". `TOGGLE_OFF_CONFIRM` had the same gap and now says the same
  thing ("disconnects <bank> at once, or keeps trying every hour if
  Plaid can't be reached"), on the owner's yes, 2026-10-31.
- **`BETA_NOTE`** where the toggle would be, for everyone not on the
  allowlist, on both clients: "Bank connection — in a small private
  beta for now. Everything else works by hand, exactly as it does
  today." Drawn only once the allowlist answer is in, so an allowlisted
  account never flashes it. Deliberately not "coming soon": App Review
  reads that as a placeholder.
  **AMENDED 2026-11-16, the owner's call, PHONE ONLY: the phone shows
  nothing at all off the list.** No "Connected features" label, no card,
  no beta note: `Connected.tsx` returns null when `canSeeToggle` says no,
  so Settings goes from Account straight to App. Allowlisted accounts are
  unchanged. The web still shows `BETA_NOTE`. The App Review note
  says reviewers can't reach bank connection, which is still true (it
  was reworded the same day to drop "beta": see Review notes). Tests: `mobile/__tests__/connected.test.tsx` mounts it off
  the list, waits for the allowlist answer, and finds no label, no note,
  no "beta" and no Connect (fails on the old code); the allowlisted case
  now also checks the section label is still there.
  `tests/connect.test.mjs` checks the phone no longer draws the note.
- **Editing one date of a recurring item** (`OCCURRENCE_EDIT`, both
  clients): "Edit this instance only." and "Current recurring amount:
  $232.04". The paragraph about name, category, cadence and dates
  belonging to the rule is gone.
- The review notes gained the beta sentence, and §5a's providers line
  is corrected (Apple IS on; OTP length is 6).
- **No confirm** for clearing a Spending actual or removing a date's
  override, on the owner's call.

**"RULE" IN USER-FACING TEXT, listed for a later copy pass** (the
owner is not a fan of the word). Code identifiers and comments
excluded.

- Web: `Landing.jsx:50` ("Describe your money as rules"),
  `WipeData.jsx:40` and `DeleteAccount.jsx:73` ("Every recurring
  rule, one-off and per-date edit"), `ImportCSV.jsx:152, 180, 207`
  ("N recurring rules", "deletes every existing recurring rule"),
  `SpendingView.jsx:36` ("the rule's amount"), `BudgetView.jsx:59`
  ("as you add recurring rules"), `EventForm.jsx` — the Every time
  helper ("Changing the rule for X"), the orphan warning ("Moving the
  rule…", "revert to the rule's amount") and its Delete ("Delete this
  rule and all its dates?"), `LedgerView.jsx:267` (the empty state's
  "a recurring rule (rent, a paycheck…)"), and `deletePrompt`'s batch
  bodies ("One of them is a recurring rule…", owner-dictated
  2026-10-29).
- iOS: `Settings.tsx:66, 228` ("Every rule, one-off…", "every
  rule"), `ExportSheet.tsx:89` ("Everything: rules, categories…"),
  `ScopeSheet.tsx:46, 49, 52, 55, 81` ("keeps the rule's amount",
  "Changes the rule", "Reset <date> to the rule", "Removes the rule"),
  `TransactionSheet.tsx:146` ("Changes every date this rule
  generates"), `(tabs)/spending.tsx:49` ("the rule's amount"),
  `(tabs)/index.tsx:119` (the toast "… reset to the rule").
- Shared, `src/content/about.ts`: lines 54, 104, 107, 132, 184, 222,
  223.

### The Ledger's ✕ deleted a whole rule on one click (2026-10-29)

Owner's report: the row's ✕ deleted immediately, and on a recurring
row it deletes the RULE — `onDelete(baseId(id))` strips the occurrence
date, so the ✕ beside one October rent takes every rent there is. The
most destructive single click in the app, and the only delete on the
web with no second step.

**Every Ledger delete now asks, in `src/components/ConfirmDialog.jsx`.**
Words dictated by the owner, written as `deletePrompt(items)` in
`src/content/transaction.ts` so they are a pure function of what is
about to go:

| what | asks |
|---|---|
| a rule | "Delete Rent?" / "This removes every date it generates." |
| a one-off | "Delete Truck service diagnosis?" |
| a batch | "Delete 4 items?", plus how many are rules if any are |

The batch used to confirm inline ("Yes, delete · Keep"); it now goes
through the same dialog, so the batch and the single ✕ cannot ask
different questions. "Delete 4 items?" alone hides the one fact that
makes it worse than it sounds, which is why the count of rules is
said.

**Cancel is focused**, so Enter or Space pressed without reading loses
nothing; Escape and a click on the scrim cancel; Delete is the expense
red and the only way through.

**THE OTHER WEB DELETES, checked the same day.** Already two-step and
left alone: the event form's Delete, Dashboard history rows,
the asset and loan modals, the category manager, Wipe data. The Budget
and the calendar have no delete of their own (a Budget row opens the
event form). Two that remove without asking, reported rather than
changed because neither is a ✕ and both are undone by retyping:
clearing a Spending month's actual and blurring deletes that month's
logged figure, and the event form's "Remove this date's override" drops a
date's override. Quick entry's ✕ is the undo of something added
seconds ago and should stay one click. **iOS is unchanged:** it
already confirms through the action sheet.

**Proven:** `tests/web-forms.test.mjs` checks every prompt shape and
renders the dialog; `scripts/drive_delete.mjs` (17 checks, by hand)
clicks a rule, a one-off and a batch of three in Chrome, and checks
that Escape, Enter-on-Cancel, a scrim click and Cancel each delete
nothing. Against the old LedgerView it fails on the first click: Rent
was gone before anything was asked.

### A black screen from one `.trim()` (2026-10-28, production)

Reported from real use: clicking an existing one-off in the Ledger
("Truck service diagnosis") blanked keybudget.app to a black page, and
so did clicking any row in the Budget. Recurring occurrences still
opened. Live from b4937e7 (10-26) until this commit.

**THE CAUSE WAS ONE TYPE.** b4937e7 gave EventForm a `WHY_NOT.event`
check that runs ON RENDER and calls `.trim()` on the amount. The form
seeded that field with `initial.amount`, and a saved item's amount is
a NUMBER — so the first render of any existing item threw. An
occurrence edit survived only because `occAmount` was already
`String()`-wrapped. A Budget row opens the rule by id with no date,
so it took the same path as a one-off and died the same way. Every
check of this form read its SOURCE (the web has no renderer harness),
and source cannot tell you what type a field holds.

**THREE FIXES, each sufficient alone, because the bug got through two
layers that should each have stopped it:**

- The validators coerce (`String(typed ?? "")`), all four of them. A
  validator that runs on render is the last thing that should be able
  to crash a form.
- EventForm keeps `amount` a string, like every field it types into.
- **`src/components/ErrorBoundary.jsx`** around the root and around
  every modal and form App.jsx mounts (nine of them). The black page was
  not the bug; it was what the bug looked like with nothing to catch
  it. A form that throws now shows "Something went wrong opening this"
  over an app that is still there, and Close returns you to it.

**PROVEN IN BOTH DIRECTIONS.** `tests/web-forms.test.mjs` (in `npm
test`) RENDERS EventForm — esbuild compiles the JSX and
react-dom/server runs it — for an existing one-off, a Budget-row rule,
an occurrence, a new item and an amount of zero. It fails ten checks
with the fix reverted. `scripts/drive_edit.mjs` (9 checks, by hand,
Vite + Chrome) clicks a one-off in the Ledger and Rent in the Budget.
With the fix reverted and the boundary kept it shows the fallback with
the app still standing; with both reverted it reproduces production:
no `main`, no `nav`, nothing to click.

**iOS WAS NOT AFFECTED, so no OTA.** Every phone sheet stringifies
its amount before it reaches state (`draftOf`, `draftOfCategory`,
`LoanSheet`, `TransactionSheet`'s `occAmount`), and LogBalance and
ContributionPrompt start blank. The coercion is in the shared
validators, so the phone gets it with its next build regardless.

**The standing lesson:** a check that reads source is evidence about
text, not about behavior. This form had a source grep that confirmed
the new `disabled={submitted}` — and nothing that ever opened it.

### The owed mutations, and what writing them found (2026-10-26)

The backlog named six places with behavior and no mutation:
`FormSheet`, `useDiscardGuard`, the four sheets converted to it, the
web calendar's compaction, `FIELD_TEXT`, and setup's reorder.
Thirty-one mutations now cover them. Writing them turned up four
things worth more than the mutations themselves.

**A mutation can edit a comment and nothing else.** The one aimed at
`presentationStyle="pageSheet"` matched that phrase in NativeSheet's
own comment FIRST, rewrote the prose, left the component untouched,
broke nothing, and survived — and a survivor is reported as a
behavior nothing tests. The tool was manufacturing work by accusing
a working test of being decoration.

`ambiguous()` now refuses, up front and fatally, any mutation whose
target matches more than one place in its file, with the same
reasoning as a target that has moved: a mutation that may be editing
prose is not evidence either way. It found **twelve**. All twelve
happened to be landing on code, so no past run was wrong — but that
was luck, and one of them was landing on the WRONG code: "the payday
row stops saying it is a control" was hitting the DATE row, which is
tested, while the day row it names was not. Widening the anchor
surfaced a genuinely unverified behavior that had been reported as
caught for weeks.

**Two of the twelve were duplication I had just written.** The
collapsed debt card's percentage copied the peak arithmetic out of
`computeLoanProgress`, and `adoptBillOrder` copied `reorderList`'s
renumbering. Both are now one function (`paidOff`, `renumber`). The
mutation runner found both, which is not what it is for and is the
second time this week it has been the thing that noticed.

**The browser fixture was not robust to the date.** `drive_calendar`
died on 26 October waiting for a cell that said "money in": the
paycheck is biweekly and the anchor two days back, so late in a
month every payday can fall before it. The fixture now carries a
refund and a household expense dated TODAY — the one date guaranteed
to be inside the month the calendar opens on and at or after the
anchor — and the grid-shape checks moved to NEXT month, which is
always whole and always entirely forecast. A settle wait that was
keyed on the data is keyed on the rendering instead.

**The compaction needed measuring, not reading.** Moving the net
back to a line of its own changes one className, and every DOM check
in the drive passed with it undone. The drive now measures: the net's
box and the balance's box must overlap vertically, and a quiet cell
must still be under 80px. Written as an overlap rather than equal
tops because the two sit on a shared baseline at different sizes.

493 mutations.

### How far along each loan is, on the collapsed card (2026-10-26)

A small bar per loan, between the name and the balance, with the
percentage beside it — both clients. A list of balances says what
is LEFT and nothing about movement, which is the half people
actually want from a debt.

**The same figure the expanded card shows, from the same
function.** `paidOffPercent` was lifted out of
`computeLoanProgress` and is now called by `computeDebtSummary`
too. Two implementations of "percent paid" would be two answers
waiting to disagree in front of somebody who can open one card and
see the other — and the two cases that make it non-obvious (a loan
that has ever been above its original principal is measured from
its PEAK, and from the best it has reached since) are exactly the
kind that get copied wrong.

**No bar for an unconfigured loan.** With no terms there is no
original principal, so there is nothing to be a percentage OF. An
empty bar would read as "none of it is paid", which is a claim
nobody has made. Same for a loan nobody has logged: null, never
zero.

**The percentage is in the accessibility label too.** The bar is
the only thing on the row carrying it visually, and a bar is
nothing to a screen reader.

The web hides the bar below the `sm` breakpoint, where the row has
room for a name and a figure and nothing else.

### The last three forms that went dead without saying why (2026-10-26)

LogBalance, ContributionPrompt and the web's EventForm grayed Save
out on a validation failure and said nothing. A dead button with no
explanation is, to the person looking at it, indistinguishable from
an app that is broken — it is the thing people tap twice and then
give up on. The phone's transaction and category sheets already
validated on press; these were the last three that did not.

**Save always responds and names what is wrong.** It is still
disabled WHILE SAVING, which is not a verdict on what was typed: it
is one write in flight, and tapping twice would be two.

**Nothing is said until Save has been pressed.** A red line over a
form nobody has typed in yet is worse than the dead button it
replaces.

**The reasons live in `content/logBalance.ts` as `WHY_NOT`**, one
function per form, each returning `null` when there is nothing
wrong — so a form cannot disable its button on one rule and refuse
the press on another. Two predicates that have to agree are one
that will not.

Three things the old silence was hiding:

- **An overdraft is a balance.** A negative number has always been
  valid and still is; so is zero.
- **A contribution of nothing is not a contribution.** Zero was
  declined without a word, which is the worst of the three: the
  number is there, the button looks pressable, nothing happens. It
  now says "Enter an amount more than zero."
- **An occurrence override of zero is real** — "this month it was
  nothing" — and is accepted.

The event form names the FIRST thing missing, not every one. A list
of everything wrong with a form you are halfway through is a
scolding.

### Two guardrails before anybody else connects (2026-10-26)

Plaid's Trial is **ten production Items ever**. `/item/remove` does
not give one back and two Items for one bank count twice, so every
connection anybody makes is permanent against that number. One is
spent. Six testers were about to be let near the other nine.

**1. Disconnect is not undo.** After disconnecting, no NEW
production Item for that person for `RECONNECT_COOLDOWN_DAYS` (30).
Disconnect-then-reconnect spends two of ten to end up where you
started, and nothing in the product said so. Connect now explains
why and names the date it unlocks — a refusal with no end date is a
dead end.

**Update mode is untouched**, and the branch returns before either
guard reaches it. Repairing a connection that is asking to be
signed into again creates no Item, costs no slot, and is exactly
what somebody in this position should be doing.

**2. The last slot is the owner's.** When `PLAID_SLOTS_RESERVED`
(1) or fewer remain, nobody but the owner may make a new
connection: "Connected checking is full during the beta." The last
slot is the only way to repair a connection that update mode
cannot, and running out silently is the failure with no recovery on
this plan.

Counted out of `plaid_item_creations`, the ledger nothing deletes
from — **live Items are the wrong question**, because removal does
not give a slot back.

**Sandbox is exempt from both**, on both sides. A sandbox Item
costs nothing, and a cooldown on the test account would make this
feature untestable.

**Where the disconnect date lives: `plaid_beta.last_disconnected_at`,
not `plaid_removals`.** That table is a QUEUE and rows leave it when
the removal succeeds; a fact that has to outlive the drain cannot
live in it. `plaid_beta.is_owner` is set by hand, like `env`, for
the same reason — it is a decision about a person.

**Both decisions are PURE FUNCTIONS in `_shared/plaid.ts`**
(`cooldownUntil`, `betaIsFull`), and that is not tidiness. The edge
functions cannot be run by the suite — they are Deno and one talks
to a bank — so a decision left inline can only be checked by
reading the handler as text, and three mutations walked straight
through exactly such checks on the day this was written: the
comparison was inverted and the text was still there. Moved out,
they are asked real questions.

**The refresh cap was already keyed by the person**, not the Item —
`plaid_api_log` counted by `user_id` all along, so disconnecting and
connecting again never handed anybody a fresh four. Now pinned by a
test so it stays that way. The DEBOUNCE is per Item and should be:
one pull serves every device, so two phones opening in the same
second must not both call a bank.

**IN EFFECT SINCE 2026-10-31.** The owner ran §5c (both columns,
`is_owner` on his row, and the check: exactly one row comes back,
his). Both functions were then redeployed, and each answers OPTIONS
with 204 and an unauthenticated POST with 401. **First testers
allowlisted 2026-10-31:** three people, added by the owner (step 4
below), connecting in production.

**THE STEPS, EXACTLY, written out 2026-10-30 at the owner's request,
before he allowlists anyone.** In order — the functions read the
columns, so the columns come first:

1. SQL editor, **as one run**:
   ```sql
   alter table plaid_beta add column if not exists last_disconnected_at timestamptz;
   alter table plaid_beta add column if not exists is_owner boolean not null default false;
   update plaid_beta set is_owner = true
    where user_id = (select id from auth.users where email = '<owner address>');
   ```
   Both `alter`s are `if not exists`, so a second run is harmless.
2. Check it took — exactly one row, his:
   ```sql
   select u.email, b.is_owner, b.last_disconnected_at
     from plaid_beta b join auth.users u on u.id = b.user_id
    where b.is_owner;
   ```
3. Deploy the two functions that read them (no `--no-verify-jwt` on
   either; that flag belongs to `plaid-exchange` alone):
   ```
   npx supabase functions deploy plaid-link-token --project-ref kjcvtpmorftjyejjskwm
   npx supabase functions deploy plaid-disconnect --project-ref kjcvtpmorftjyejjskwm
   ```
4. Only then, the allowlist inserts at the top of `plaid.sql`.

**What the clients do in the meantime:** nothing different. The
connect sheet reads `until` only when the server sends it, so a phone
or tab running the guardrail copy against undeployed functions behaves
exactly as before.

### A rule remembers what it used to cost (2026-10-26)

The Spending tab's **Expected** is a statement about a month that
has already happened, and it was computed from the rule's CURRENT
amount. Putting the electric bill up from $110 to $140 rewrote
every past month's Expected to $140 and turned a year of accurate
logging into a year of apparent overspending.

`RecurringItem.amountHistory` is a list of superseded amounts,
oldest first, each `{ until, amount }` — "this amount applied to
every occurrence dated strictly before `until`".

**`until`, not `from`, and that is the load-bearing choice.** A
list of from-dates has to end with an entry duplicating
`item.amount`, and then two fields can disagree; every path that
writes an amount would have to keep them in step, and one that
forgot would report the wrong history silently. With `until`, the
newest figure lives in exactly one place, where it always did, and
a rule with no history behaves exactly as before.

**Expected is summed PER OCCURRENCE, not per month** — a rule can
change mid-month, and the occurrence on the 5th was still the old
price. A change made on the day the bill falls due applies to that
occurrence: "from the 12th" includes the 12th, which is the only
reading in which two eras meet with neither a gap nor an overlap.

**Recorded for every recurring rule, not only variable ones.** The
flag can be turned on later, and a history that starts when
somebody ticks a box is a history with a hole in it.

**Written from the STORED history, never the incoming one.** No
form owns this field. A caller that round-trips an item it loaded a
while ago would otherwise hand back a stale history and erase every
change recorded since — the exact quiet data loss the field exists
to prevent.

**The forecast is untouched.** The Budget, the Ledger and the
calendar are about what is coming, and what is coming costs
today's amount. Only `computeMonthVariance` calls `amountOn`.

**An occurrence override is still excluded from Expected**, on the
owner's instruction and for the reason that has always applied: an
override is how the real bill gets entered, and Expected is what
was expected.

### Pull-on-open was only ever a cold start (2026-10-26)

Reported from real use. The 12-hour staleness window is the
server's, and the app asked it exactly once per launch — so a phone
that had been open since morning, or a browser tab left up since
yesterday, never asked again however long it sat. That is the one
case the window was written for.

**Coming back IS an open, on both clients.** The phone listens for
`AppState` going `active`; the web listens for `visibilitychange`
and `focus`, the same pair the document-staleness check already
uses. Both run the identical code path as the cold start, so the
two cannot drift.

**Asking is cheap; pulling is not, and only the server pulls.** A
tab switched to five times in a minute costs five edge-function
calls and at most one call to a bank — `plaid_claim_pull` is one
statement and only one caller gets past it. ~~No client clock is ever
consulted, for the reason syncGuard.ts gives.~~ **Superseded
2026-10-30:** every return asked, and the pill flashed "syncing…" each
time. The server now says how long until it would pull, and a return
waits that long on two device clocks — see "The bank stops being
asked on every focus" below.

**Swipe-down runs the same check and spends nothing.** Trigger
`"open"`, never `"refresh"`: the four manual refreshes a day belong
to the Refresh now button, which is the only control that asks a
direct question and so the only one that reports an outcome. A
swipe on a fresh balance is one function call answering no, then an
ordinary reload. It is deliberately silent — the pill's own stamp
is the feedback, and a toast after every swipe saying "already up
to date" is the app congratulating itself. A bank that cannot be
reached never stops the reload.

**A pull that wrote now reloads the state.** `load()` returns
whether it wrote, and the caller refetches. It did not before: a
cold-start pull moved a snapshot on the server and nothing on the
phone noticed, so the strip showed yesterday's balance beside a
fresh "synced" stamp — the two halves of one line disagreeing.

**"syncing…" is the sixth pill state**, and the only one that is
not about the number beside it. The other five say where the figure
came from; this says the app is finding out. It outranks everything
including Reconnect, which is the one place worst-news-first is
overruled: a reconnect prompt drawn over a pull that may be about
to succeed asks for work nobody may need to do, and it lasts
seconds. A bankless account is never syncing, whatever a caller
passes.

**Short stamps carry their own day.** `fmtShortStamp`: "8:46 PM"
today, "yesterday, 8:46 PM", "10/20, 8:46 PM" older — no year,
because a number old enough to need one is answered by the date
alone. "synced 8:46 PM" beside a reading from Sunday was a lie told
by a format. The web is unchanged and still says the whole
instant; that was the owner's call on 2026-10-20 and this does not
revisit it. "logged today" became "logged 8:46 PM" for the same
reason in reverse: the day was the only fact in it, and the day is
the one fact that state already guarantees.

Comparison is by CALENDAR DAY, not by hours elapsed — 11pm and 1am
are two hours apart and two different days. The mutation for that
distinction was dropped rather than faked: the two forms disagree
only on the day after a fall-back transition, and a test pinned to
that instant would be asserting a timezone.

### FIXED / RECURRING sorts itself by day (2026-10-26)

The section is ordered by day of the month, then by name, on both
clients and in the CSV export. Asked for on the owner's own use: a
list of bills in the order they were typed answers no question, and
the one it is scanned for is "what is left this month".

**The tiebreaker is alphabetical, case-ignored.** Four bills on the
1st is the normal case, and creation order among them reads as no
order at all. Alphabetical is not meaningful, but it is stable and
findable. `localeCompare`, not `<`: a bare comparison puts every
capital above every lowercase, so a bill typed in lower case falls
below a `Z`.

**The day comes off the rule, not off the next occurrence — for
monthly rules.** A rule due on the 31st reads 31 in February too.
Taking the occurrence's day would read 28 and float the row up the
list for one month a year and back down after it.

**Weekly and biweekly rules read oddly, and this is the honest
report of it.** They have no day of the month; whatever is picked
moves as the weeks do, so such a row drifts up and down the section
from one month to the next. The next occurrence is used because it
is the only day the rule actually has. A weekly bill is rare enough
that this was not worth a second ordering concept, but it is a real
wart and it is the owner's to overrule.

**Nothing was deleted to apply it.** The ask was to drop the stored
manual order for the section; what shipped instead is
`settings.budgetBillSort`, defaulting to `"day"`, which produces the
identical screen for every existing account because an account
saved before the field existed simply inherits the default. The
stored `order` values go inert rather than away. The first manual
drag calls `adoptBillOrder`, which writes `order` afresh from the
sequence on screen and flips the account to `"manual"` — so a stale
order from before the sort can never resurface, and the decision is
reversible, which wiping the data would not have been.

**Adopting happens BEFORE the move, not instead of it.** While the
sort is on, a bill's stored `order` is arbitrary. `swapOrder` would
trade two meaningless numbers and the row would not move; a drag
would renumber correctly and then be overruled by the sort. Both web
reorder paths now call `adoptBillOrder` first, and it declines every
group that is not a day-sorted bill section.

**KNOWN GAP: there is no way back to the day sort.** Once an account
has dragged a row, it is manual for good, short of editing the
field. No control was added because none was asked for. If the sort
is worth having by default it is probably worth a "Sort by date"
reset in the section header; flagged, not built.

`computeBudgetLayout`'s `billSort` option defaults to `"day"` on
purpose. Three places render this layout and a fourth exports it,
and a forgotten call site should fail toward the new behavior rather
than quietly keep the old one.

### The webhook we were not listening for (2026-10-21)

**Answered from the dashboard logs** the owner read: three
`plaid-exchange` invocations booted at 11:54:26, 11:54:29 and
11:54:32 UTC, in the ninety seconds after he finished at TD. No
`webhook refused` line, no ERROR, and no
`/webhook_verification_key/get` in `plaid_api_log`.

**So the signature check was never involved.** Three webhooks
arrived, none was refused, none was processed — they all took the
`200 and ignore` branch at the bottom of the function, because the
handler matched `SESSION_FINISHED` and none of them was one.

Plaid's docs are plain about which webhook this flow produces:
**`LINK/ITEM_ADD_RESULT` fires for EACH Item as it is added** in a
Hosted Link or Multi-Item session, carrying `link_token`,
`link_session_id` and `public_token`, specifically so the caller can
act as each arrives. `SESSION_FINISHED` waits for the user to finish
or exit the whole session — which, in an in-app browser the user
simply closes, can be much later or never. The per-Item webhook is
the primary one here and the session one is the sweep-up. We had
only the sweep-up.

Both are handled now. **`ITEM_ADD_RESULT` carries a `public_token`
and it is still not read from the body**: the body stays a trigger
and the answer comes from `/link/token/get`, which is what keeps a
forgery able only to make us ask Plaid a question. The signature
check makes the body trustworthy today; one extra call is a small
price for not depending on that staying true.

`noteInbound` now records `webhook_type` beside the code —
`(inbound) LINK/ITEM_ADD_RESULT` — because "which webhook was that?"
was precisely the question nobody could answer on the day.

**The order of discovery is worth keeping.** The verifier was the
prime suspect, it had shipped hours earlier, and it was innocent.
What found the real cause was the owner reading the boot timestamps:
three invocations and no error lines is a fact that no amount of
reasoning about JWT verification would have produced.

### "Use bank balance" never re-read anything (2026-10-21)

Production, real account: the bar stayed `$956.00 · logged 1:31 AM`
after Use bank balance, and showed `$956.79 · synced 8:19 AM` only
after a manual refresh. The server write had worked.

**`pullNow` is a `useCallback` with `[]` and an eslint-disable on
it, and it captured `reloadFromServer` from the first render — the
render before anybody had signed in.** That copy closed over
`session?.user?.id === undefined` and returns at its own first line.
So the reload inside `pullNow` had never run, from the day it was
written.

**What hid it for a day was the other bug.** Tabbing to the Supabase
dashboard and back fired the focus check, which found the moved
version and adopted it — so the number did update, accompanied by
"your data had changed on another device" about the user's own tap.
Fixing that banner removed the only thing that was actually
reloading. One bug was wearing the other as a disguise, and the
disguise is why the fix looked like the cause.

`reloadFromServer` now reads the user id from a ref and depends on
nothing, so it cannot go stale in anything that captured it; and
**`pullNow` lists it and the suppression is gone.** That suppression
was the actual defect: `[]` with an eslint-disable over it is a
promise that nothing inside can go stale. The rule was right and it
had been switched off. The same shape — a suppressed effect holding
an unstable `commit` — is hardened on the phone with a ref.

**A browser drive now covers it**, because nothing else can:
`scripts/drive_connected.mjs` loads the real bundle with a connected
account, clicks Balance ▾ → Use bank balance, and asserts the bar
changes **without a page reload**. `fixtureApp.mjs` grew a `plaid`
option that serves the connection and stands in for the balance
function, writing into the same rows the page loads from — and
keeping the collision rule, so the pull-on-open declines a date the
user typed exactly as `plaid_write_balance` does. Reverting the fix
fails four of its ten checks.

This is the third time the same class has shipped — the pill holding
a second copy of the connection, the "another device" banner, and
this — and all three were found by a person using the app. That is
what the drive is for.

### A real bank, lost between Plaid and us (2026-10-21, production)

**What happened.** First production connection: TD Bank over OAuth
from iOS, Hosted Link, completed 11:55 UTC. Plaid emailed the owner
that Key Budget was connected; TD emailed that data sharing had
started. The app showed "Connect your bank (Beta)". `plaid_items`
and `plaid_item_creations` were empty. **The Item was live at Plaid
and one of ten Trial slots was spent on a connection we had no
record of** — and the only route the user could see from there was
connecting again, which would have spent a second.

**Recovered without a second Link.** The link token was minted
11:53:12 and good for four hours, the session was unused, and a
`public_token` lives about thirty minutes from Link success — so
there was a window, and it was the clock that set the plan. The
`recover` path below went in, and the owner triggered it from the
signed-in web app at 12:18. Result: TD Bank, `••2403`,
available 956.79, status ok, one `production` row in
`plaid_item_creations`, one token, no pending removals. **One slot
of ten spent, which is the correct number.**

**The design error, which is not the verifier.** Hosted Link had
exactly ONE completion path and it was a message from a third party
over the public internet. Late, lost, or refused by a bug in our own
signature check — any of those strands the user, and the thing that
makes it expensive is that the toggle hides the evidence and the
plan does not refund the slot. The trustworthy half of the webhook
design was always *us asking Plaid*; the webhook was only ever the
nudge. So the client now asks:

- the moment the in-app browser closes, before re-reading anything;
- on foreground, when the feature is on and there is no bank;
- on a cold start, which neither of those covers — the app can be
  killed between Hosted Link and coming back;
- and on web, for a tab closed in the middle of the exchange.

`NO_OPEN_SESSION` is the ordinary answer and not an error: it is
what comes back every time the webhook arrived first.

**A session is spent only once the Item is stored.** The web path
marked `used_at` on the way IN, so the ten-minute Trial-slot
reservation would not hold Connect shut after a success — but a used
session is one `recover` cannot find, so a tab closed mid-exchange
would have been unrecoverable. It is marked at the end now; the
reservation keys on `created_at`, so an open row costs ten minutes
at most.

**Why the webhook did not land is still open.** This CLI has no
`functions logs` and there is no management token on this machine,
so the dashboard is the only place the answer lived, and it is not
somewhere a test can look. What the data says: there is no
`/webhook_verification_key/get` row in `plaid_api_log`, and a
well-formed signed webhook would have fetched the key before
anything else. So EITHER it never arrived, OR it was refused before
the key fetch — missing header, malformed JWT, bad alg, no kid.

Rather than guess, the evidence now lands where a query can reach
it: `noteInbound` writes every arriving webhook into `plaid_api_log`
as `trigger = 'webhook-in'`, `endpoint = '(inbound) <code>'`, with
the verdict in `error_code`. Refused, unhandled and verified all
leave a row, so "nothing ever arrives here" stops being
indistinguishable from "the one we wanted was refused". Verified
against the deployed function: an unsigned POST now leaves
`(inbound) SESSION_FINISHED  refused no_verification_header`.

**The operator door is gone.** During the rescue two were tried: one
keyed on the service-role key, which did not match what the function
sees in its own environment, and one keyed on the link token, which
the permission classifier refused as weakening security — correctly,
it was an unauthenticated way to exchange a bank token. The user's
own session is the credential, and a test pins that no door survived.

### The webhook is signature-checked (2026-10-21) — off the list

`Plaid-Verification` is an ES256 JWT. `_shared/webhookVerify.ts` does
Plaid's five steps in Plaid's order, the key fetch injected so the
module has no idea what a Plaid client is and can be tested against
a key pair generated in the test:

1. **Algorithm before signature.** To be straight about what this
   buys here: `alg: none` was already shut by structure, because
   nothing in the verifier reads `alg` to choose anything —
   ECDSA/P-256/SHA-256 is hardcoded, so a forged `none` dies on the
   signature regardless. The check is kept because that structure is
   the kind that gets refactored, and because a refusal that says
   `bad_alg:none` records in the log what someone was trying.
2. **The key, through `/webhook_verification_key/get`**, and only a
   live one — Plaid rotates keys and still serves the retired ones,
   so a key with `expired_at` set is refused and never cached.
3. **The signature**, with that key.
4. **`iat` within five minutes.** A signature is valid forever;
   this is what stops yesterday's captured webhook being replayed.
5. **sha256 of the RAW body** against the `request_body_sha256`
   claim, compared in constant time. This is the step that makes the
   other four mean anything — without it, a valid signature over
   somebody else's body authenticates any payload at all. Which is
   why the handler reads `req.text()` once and parses afterwards: a
   parse-then-re-stringify is a different string the moment Plaid
   puts a space where we would not.

**Fail closed, and the cost is named:** a bug here stops iOS
connecting at all, because Hosted Link has no other completion
signal. That is the right way round — a broken Connect is visible in
a minute, an open webhook endpoint is not. A refused webhook answers
**401, not the 200-and-ignore** the rest of that function uses: if
this ever fires on a real one, the log should say so loudly.

**Keys are cached by `kid` at module scope**, because an uncached
verify is one extra Plaid call per webhook. The residual an attacker
can still trigger: a forgery carrying a well-formed ES256 header
with an unseen `kid` costs one `/webhook_verification_key/get`. It
is bounded at one per kid per isolate and the key endpoint is not a
billed product, so it is noted rather than fixed.

**Verified live against the deployed function**, which is where this
kind of check has to be verified:

| sent | answer |
|---|---|
| no `Plaid-Verification` | 401 `no_verification_header` |
| `Plaid-Verification: hello` | 401 `malformed_jwt` |
| hand-built `alg: none` token | 401 `bad_alg:none` |
| an unrelated `webhook_code` | 200 `ignored` — still free, still dropped |

Before this, the first of those four would have reached
`plaid_link_sessions` and, on a guessed `link_token`, spent a
`/link/token/get`. The other webhook codes are **deliberately not
verified**: that branch reads nothing, writes nothing and calls
nothing, and paying for a Plaid call to authenticate a request
before throwing it away is the wrong way round.

### The Plaid environment is per Item, not per project (2026-10-21)

`PLAID_ENV` was one secret for the whole Supabase project, which made
sandbox testing and a live connection **mutually exclusive**: flipping
it pointed the owner's real TD access token at the wrong host and
every pull would fail. An access token belongs to the environment it
was minted in. That is a property of the Item, so it lives on the
Item.

- **`PLAID_SECRET_SANDBOX`** is the new secret. The client id is the
  same in both environments and `PLAID_SECRET` stays the production
  one, so nothing that already works is re-entered.
- **`readConfig(env)`** picks the pair, and **requires only the
  environment asked for** — a project with no sandbox secret serves
  production perfectly and fails, by name, the first time something
  asks for sandbox.
- **`PLAID_ENV` is demoted** to the default environment for a NEW
  connection when nothing else decides.

Three columns, each with its own reason. `plaid_items.env` for every
call about an existing connection. `plaid_link_sessions.env`, pinned
at mint, so a session that outlives a change of default still
finishes where it started. `plaid_removals.env`, because the drain
runs an hour or a month later with no Item row left to ask — and a
sandbox token sent to production fails every retry for ever, since
nothing in that queue gives up. `purge_due_accounts` carries it off
the Item before the Item goes.

**Who gets which, for a new connection:** `plaid_beta.env` — the
allowlist is already the list of who may connect at all, and "in
which environment" is the same kind of fact, decided by hand, for
the same ten people. Null means the project default, so an
untouched row behaves exactly as before. The owner's real account is
`production`; the test account is `sandbox`.

**The key cache is keyed by environment as well as `kid`.** Plaid's
webhook signing keys are per environment, so a cache on `kid` alone
would hand a sandbox key to a production webhook the moment both
were in use. The webhook branch also reads its session row BEFORE
verifying, for the environment only — a database read, not a Plaid
call, so verification still happens before anything that costs one.

**Not a staging project, yet.** A second Supabase project earns its
keep when the thing under test is the schema or the functions — a
destructive `plaid.sql` run, a migration nobody is sure of. It
doubles the secrets, the deploy targets and the allowlist, and the
only thing that actually needed isolating was Plaid's environment.
Recorded so the next person does not mistake this for a decision
against staging; it is a decision about sequence.

**Live as of 2026-10-21.** `plaid.sql` run, `plaid_beta.env` set by
hand for the two accounts, `PLAID_SECRET_SANDBOX` added, and all four
functions deployed in the order the SQL header gives. The backfill
put `production` on every existing row, so the owner's TD Item keeps
pulling against the same credentials it was minted with — the change
is invisible to it, which is the point.

### Switching to production keys — the order matters (2026-10-21)

The owner is moving to production for his own checking only
(allowlist = himself). Sequence, and the reason for it:

1. **Disconnect the sandbox bank FIRST, while `PLAID_ENV` is still
   `sandbox`.** A sandbox access token is meaningless to
   production.plaid.com, so after the switch `/item/remove` for it
   can only fail. Disconnect still completes on our side — the rows
   go and the token is queued — but the queue then retries that
   removal hourly, forever, logging a failed Plaid call each time,
   because nothing in `plaid_removals` ever gives up. Clearing one
   by hand is `delete from plaid_removals where id = …`; not doing
   it in the first place is cheaper.

   **This step is obsolete as of the section above** — the queue
   carries its own environment now, so a sandbox removal keeps
   working after the project default changes. Kept because it is
   the reasoning that produced the per-Item design.
2. `supabase secrets set PLAID_CLIENT_ID=… PLAID_SECRET=… PLAID_ENV=production`.
   **The client id is the same across environments; the secret is
   not.** Nothing needs redeploying — `readConfig()` reads the env
   on every invocation.
3. From then on `plaid_item_creations` records `env = 'production'`,
   and only those rows spend one of the ten.

**OAuth redirect URIs: checked, and not a blocker for either
integration here.** Real banks are mostly OAuth where sandbox's
First Platypus was not, so this looked like the obvious trap. Plaid's
OAuth guide says web Link works without a registered `redirect_uri`,
and iOS goes through Hosted Link, where Plaid hosts the page and
owns the redirect. A redirect URI is for webview integrations and
for the native SDK — **which the next binary will need**, so it
belongs on the list for the SDK swap and not for this switch. If an
institution is ever missing from Link in production, Plaid's
troubleshooting puts the redirect-URI allowlist first.

### Plaid's Trial is TEN ITEMS EVER (2026-10-21)

From support.plaid.com, read by the owner: **no time limit, ten
production Items ever.** `/item/remove` does **not** give a slot
back, and two Items for the same bank account count as two. That one
sentence reshaped five things:

**1. A broken login is repaired IN PLACE, never re-linked.** Link's
update mode reopens the same Item on the token already held;
`plaid-link-token` takes `update: true`. `products` is **omitted** in
that branch, which is not tidiness — Plaid rejects a token carrying
both `access_token` and `products`.

This was **not a confirmation**. There was no reconnect path at all:
the pill said "Reconnect" in gold, Settings said "until you
reconnect", and nothing anywhere opened Link again — while
`plaid-link-token` refused to mint while an Item existed. The only
route a user could find was Disconnect → Connect, **which is exactly
the second slot.** A gold call to action with no action behind it
does not read as missing; it reads as a thing you have not found
yet, and the thing they would have found instead cost a slot.

**Nothing is exchanged after update mode.** The public token it
returns maps to the access token already held, so exchanging it buys
nothing and invites a duplicate. **A successful pull is the proof**,
and `reconnect` is the one trigger allowed past a `login_required`
item in `plaid-balance` — so the flag cannot be cleared by
assertion, only by a bank that answered.

**2. A second Item is refused before Link opens**, not after: refusing
afterwards means refusing when the Item, and the slot, already
exist. Two more locks behind it — the `plaid_items_one_per_user`
index, and a **ten-minute reservation** on an unfinished
`plaid_link_sessions` row, because two tabs can both mint while
`plaid_items` is still empty and both can finish. The index refuses
the second row and the safety net removes the second Item, and the
slot is gone anyway. Ten minutes rather than the link token's four
hours: abandoning Link must not lock the feature for an afternoon.

**3. Leaving says what coming back costs.** `DISCONNECT_NOTE` and the
new shared `TOGGLE_OFF_CONFIRM` both carry "Connecting again later
starts a new connection, not this one." "You can always turn it back
on" was not quite true, and the person deciding is entitled to know
before rather than after.

**4. `plaid_item_creations`** — append-only, one row per Item created,
never deleted from. `plaid_items` holds the LIVE ones and is emptied
by every disconnect, so it cannot answer "how many of the ten are
gone". **No user id in it**: the question needs a count, an
environment and a date, not a person — which also leaves account
deletion nothing to remember to purge. The count query is in
`supabase/plaid.sql`'s step list; only the `production` rows spend
slots.

**5. The hidden-Item residual is closed, and this is why it mattered.**
Both clients now read `plaid_items` on open for an allowlisted
account **whether or not the toggle is on**, and put the toggle back
when a row turns up. It is one select on our own table under RLS —
no Plaid script, no Plaid call, and the same nothing for everyone who
never connected. **No pull while the feature is off**: finding the
row is about not hiding it; spending a billed call on an account that
switched the feature off is a different thing. A hidden Item means
the user cannot reach Disconnect, so their only way back is a second
connection — on this plan, a hidden Item is a spent slot.

**IT PASSED ON IOS THE SAME DAY**, on OTA `01a15c21` with Hosted
Link: consent screen, Plaid inside the in-app browser, Refresh now →
synced, Log manually → `logged today`, and the web picked the
connection up on reload. Settings layout and copy approved as they
stand. One defect, below.

### A connected bank behind a switch that said off (2026-10-21)

**What happened.** On iOS, after Share data and closing the in-app
browser, Settings showed the Connect toggle OFF. Leaving Settings and
coming back: still off. Turning it on showed First Platypus ••0000,
just synced — so the Item, the token and the first pull had all been
saved server-side. Only this device's idea of the switch was wrong.

**Why it hides itself.** The toggle is the gate for reading the
connection, on both clients. So a device that wrongly believes the
feature is off will not read the row that would prove it wrong: the
Connect section is drawn empty, `lib/connection.ts` clears its store,
and the Checking pill goes back to `as of`. A disagreement that
suppresses its own evidence does not decay — it has to be caught at
the one moment both halves are in hand.

**What writes the false.** Nothing in the hosted flow writes
`connectedFeatures: false`. The last thing `openLink` does is
re-sync this device's state from the server, and the server's copy of
*settings* can be older than the toggle that started the flow — the
web saves on a debounce and had the same latent hole, and a second
signed-in client with an older document can serve one too. **This was
not pinned to a single writer**; what was fixed is the shape, so it
does not matter which of them it was.

**The rule, in `src/shared/connect.ts`:** `shouldRestoreToggle`. A
live bank with the feature off is not a state this app has, and where
the two disagree **the connection is the one telling the truth** — it
exists at Plaid, it has a token, and it is being pulled. The switch
records a decision and can be stale; the Item cannot.

Both clients hold **the row they actually read**, not the shared
store's copy of it, and check after the re-sync has landed — the
store clears itself the instant settings say off, which is precisely
the case being tested. The phone also re-reads the connection and the
state on `AppState` → `active`, because a user who switches away from
the in-app browser rather than closing it never reaches `openLink`'s
await.

**The residual — the app being killed between Share data and coming
back — is CLOSED** (same day, once the Trial terms made it
expensive). The server would hold `connectedFeatures: false` beside
a live Item and nothing on a cold start would read the connection to
notice, because the toggle gated that read. Both clients now make
that read regardless of the toggle for an allowlisted account; see
"Plaid's Trial is TEN ITEMS EVER" above for why a hidden Item is a
spent slot rather than a cosmetic bug.


**Gated decision — the storage model: DECIDED 2026-10-02.** Moving from one
`state` jsonb document per user to one row per entity, before the Expo client
rather than after, because building the mobile sync layer on whole-document
writes and then splitting means doing it twice. The ceiling the document
model hit: any two concurrent edits conflict even when unrelated, and a phone
on cell service re-uploads the entire financial history on every debounced
save. Architecture around it is settled — server-authoritative, account required,
and **offline is READ-ONLY** (cached state for viewing, writes gated on
connectivity).

**Encryption at rest: the 2026-10-09 contradiction is CLOSED.** A handoff
from the auditing chat recorded "encrypted at rest with the user holding
the keys" as the chosen direction, which read as a reversal of the entry
below. It was not one. The author's account, 2026-10-09: end-to-end was
what he WANTED, he and the chat worked through it, and they concluded it
was not fully feasible — which is the same conclusion, and the same
reason, as the entry below. The handoff recorded the aspiration and
dropped the verdict. Nothing changes; the entry below stands as written
and is the one to trust. Recorded only so the next reader who finds that
handoff does not reopen it.

**Encryption at rest: DECIDED, not pending** (2026-10-01, reaffirmed
2026-10-02). Supabase's disk-level encryption and nothing more — no
column-level keys, not end-to-end. Column-level with user-held keys means a
recovery phrase, and a user who clears their browser must not lose
everything: recoverability was chosen over secrecy deliberately, for
financial records. So `budget_entities.data` is plaintext jsonb exactly as
`budget_states.state` was, and the table design does not change. That last one is load-bearing: there is
no write queue, no replay, and therefore no merge algorithm to design.

*Landed:* `engine/entities.ts` — `splitState`, `assembleState`,
`diffEntities`, pure, with the round-trip identity
`assembleState(splitState(s)) == s` over every golden fixture, the
convergence property (a store fed only diffs still equals the document after
200 random edits), `scripts/export_blobs.mjs`, `scripts/probe_shapes.mjs`
and `tests/real-blobs.test.mjs`. 17/17 on real data; migration 10 came out
of that run.

*The one pass, in order — and the order is not cosmetic:*
1. `supabase/entities.sql` — table, RLS, policies, version trigger.
2. `scripts/backfill_entities.mjs --write` — reuses `splitState` rather than
   re-implementing it as a jsonb unnesting query, which would be a second
   untested implementation the round-trip property would never exercise.
3. `scripts/verify_entities.mjs` — **before any write switches over.** Reads
   both tables independently and compares documents, per-collection counts,
   unknown kinds, and every projected number. Switch writes first and the
   baseline it would compare against has already moved.
4. `supabase/freeze_budget_states.sql` — the trigger that makes an old tab
   fail loudly instead of forking the data.

*Run 2026-10-02.* 131 rows across four accounts; verification 62/62. The
backfill found three things the round-trip property could not, all recorded
as migrations or script fixes: same-date snapshots (migration 11); a
backfill that upserted on the primary key and therefore was NOT idempotent
for a seeded account, because `normalize()` mints fresh category uids every
call — it now REPLACES a user's rows rather than merging; and two false
alarms ruled out rather than assumed, the seeding nondeterminism in the
verifier itself (category ids now compared by position, only where the blob
had none, with an added assertion that nothing references a seeded id) and
a key-order-only difference, which is meaningless here because `jsonb` does
not preserve key order.

An earlier claim that one tester's checking balance would shift at
migration was **retracted**: the apparent anchor disagreement was the old
"newest snapshot" reduce breaking a tie between two same-date rows by
keeping the first. Migration 11 removes the tie. No user-visible number
moves for anyone.

Entities: each recurring item; each one-off; each tracker category; each
balance snapshot; each contribution; each monthly actual (item+month); each
per-occurrence override (rule+date); each account; and settings as ONE blob,
since preferences are not money and last-write-wins is fine for them.

- **One table, not nine.** `budget_entities(user_id, kind, entity_id, data
  jsonb, version, schema_version, deleted_at, updated_at)`. RLS is the entire
  security model, policies are OR'd, and the failure mode is a full breach —
  nine policy sets is nine chances for a future `using (true)`. The cost is
  no foreign keys, so referential integrity stays the engine's job; it
  already is, because orphaned ids are a supported state by design.
- **Snapshots are keyed BY DATE**, not by their own uid, and this is
  STRUCTURAL rather than a convention — do not "fix" it into a uid later.
  "As of the 28th the account held X" is a statement about a date, so two
  rows for one date are a contradiction, not two readings. One balance per
  date was application logic (`upsertSnapshotByDate` in `mutate.ts`) and
  becomes a PRIMARY KEY: a mutator can be bypassed, added alongside, or
  forgotten by a second client, and a primary key cannot. Two devices
  logging one date then collide on one row and resolve through the ordinary
  version guard instead of both surviving. Contributions deliberately keep
  uid keys: two deposits in a day are two real events, and a date key would
  lose money.
- **The verified balance is DERIVED from the newest snapshot**, not stored
  alongside it. That deletes a conflict class rather than solving one: "the
  later as-of date wins" becomes `max(date)` over append-only rows, with no
  rule to enforce. One intended behavior change — correcting the NEWEST
  snapshot now moves the anchor, where correcting September still leaves
  October alone.
- **Deletes are tombstones**, never absences, so a delete outranks a stale
  device's copy. No client DELETE policy: purging runs server-side only.
  Retention is 90 days for forensics, but **read-only offline is what sets
  the real floor** — with no write queue there is nothing for a long-dark
  device to replay, so the window only has to outlive online devices
  refetching, which is seconds. Do not design for long-offline replay.
- **Per-entity version counter**, not a timestamp: a counter has no clock in
  it, which suits a codebase that already refuses to trust device clocks.
  Same-entity conflicts adopt remote and stash local, extending the existing
  guard rather than inventing a second one.
- **`schema_version` is stamped per row** and a client reading a higher
  number than it understands must refuse to sync and go read-only rather
  than write back a mangled row — App Store builds lag, the web app never
  does. **This path is UNPROVEN:** the stamp is in place because retrofitting
  it would be a second migration, but there is no lagging build to test the
  refusal against, and it must not be read as verified.
- **The diff baseline is `normalize(assemble(rows))`, never the raw rows.**
  `normalize()` seeds a snapshot for an account with none and mints default
  categories for a new account, so diffing against raw rows would make every
  load write phantom rows.
- **The empty-state alarm is rewritten, not ported.** There is no document to
  be empty; the equivalent danger is one sync tombstoning most of a user's
  rows, so `tombstoneAlarm` measures that as a ratio plus a floor.
- `storage.js` stays the single backend touchpoint, and this strengthens the
  property rather than straining it: split/assemble/diff are pure engine
  functions, so `storage.js` keeps doing transport only. Export, import and
  the recovery envelope are unchanged, because `assembleState` produces
  exactly the document shape they already speak.
- **Rollout collapsed to one pass (2026-10-02).** The phased version was
  sized for a divergence window that does not exist here: three testers who
  signed in once and never returned, one real user, and a JSON backup on
  disk. What the dual-write soak uniquely caught was CONVERGENCE — the
  round-trip identity proves split/assemble is lossless for a given state
  and says nothing about whether a store updated only by diffs still equals
  the document after a sequence of edits. That is now a property test
  (`a diff-fed store converges`, 5 runs × 40 random mutations), which is
  better coverage than a soak: it walks hundreds of orderings in
  milliseconds instead of sampling whatever one user clicked in a week.
  Two conditions on the single pass: **verify the backfill against the
  frozen jsonb BEFORE switching writes** (switch first and the comparison
  baseline has already moved), and know that rollback after cutover loses
  post-cutover edits, where the phased version's rollback was lossless. An **out-of-date tab must be told to reload** — a save failure is
  currently `console.error` only, which is silent, and that lands before the
  dual-write phase, not before cutover.


### The whole list, ranked (2026-10-09)

One place to look. Every line points at a fuller entry below or in the
*Later* list; nothing here repeats the reasoning. Ranked by what stops
what, not by size.

**A. Stops a TestFlight build existing at all**

1. ~~Sign-in on the phone.~~ **CLEARED 2026-10-11.** Option D (emailed
   six-digit code) shipped 2026-10-09 and has signed real accounts in on
   a real phone. Both open questions are closed: one magic-link template
   carries `{{ .ConfirmationURL }}` and `{{ .Token }}` and serves both
   clients, and **a code does reach a Google-created account** — the
   author's own row shows providers `google, email` and was signed into
   on the phone with a code on 2026-10-10. So identity linking by email
   is on in this project, as the docs describe, and the
   "reachable only by social login" state the `signInWithOtp` reference
   warns about does not apply here. Google sign-in is now wired on the
   phone too (mobile item 13); Sign in with Apple waits on the paid
   account, and 4.8 means Google must not ship to the App Store without
   it.
2. **No iOS build exists.** `mobile/app.json` is no longer the template —
   name, slug, scheme, bundle identifier and icon are all real as of
   2026-10-09. The first `npx expo run:ios` on 2026-10-11 got through
   prebuild and CocoaPods and was stopped by Xcode: SDK 57 needs Xcode
   26.4+ and 16.4 is installed. `mobile/eas.json` has a cloud
   `simulator` profile as the way around it. See mobile item 12.

**B. Stops it surviving review, or surviving contact with a tester**

3. ~~Account deletion / Settings, built but never pressed.~~ **CLEARED
   2026-10-11.** Pressed, and in the hardest place to get right: a real
   account was deleted through it. 5.1.1(v) is satisfied in fact. What
   remains is cosmetic — item 10.
4. ~~The rest of the nav.~~ **CLEARED 2026-10-11.** All of it is
   confirmed on a real phone now: the tour, Budget cumulative net
   white, the underline gone, the rebuilt loan card, the About tab fix,
   and Export writing a properly named .csv whose numbers check out
   (October — in 5541.85, out 3367.19, net 1566.81, cumulative
   2174.66).
6. **Google sign-in on a real device.** Proven on the simulator, which
   cannot show the native account sheet because it has no Google
   account signed in. The first device build is the test.
5. ~~Watch the purge actually delete something.~~ **PASSED 2026-10-11**,
   end to end on a real account: `auth.users` 0, `budget_entities` 0
   from a baseline of 9, `account_deletions` 0. The cascade was the
   half that had never run. Kept here, struck, because this list is
   where someone looks to ask what is still dangerous, and the answer
   changing is worth seeing. Full account in *Later* item 2.

**C. "Useful to someone who is not the author" — now requirements, not polish**

6. Copy pass in the author's voice, web and mobile — *Later* item 6,
   which absorbs the two deferred copy items (*Later* item 0) and the
   nine web-only lines enumerated below.

   **`src/content/about.ts` is shared by both clients and nine of its
   lines describe a web you cannot do on a phone.** Found 2026-10-11 by
   reading the About screen on the device. Listed by line so the voice
   pass does not have to find them again:

   - **:42** "On a computer you can drag the four tabs into whatever
     order you like" — tab reorder is deliberately not ported.
   - **:62** "+ Add transaction opens the editor" — the phone's control
     is not called that.
   - **:74** "⚡ Quick entry is the same form without the modal closing"
     — the phone has no quick entry at all. It is mobile backlog item 3.
   - **:86** "Click any item name" — tap.
   - **:90** "a click on any day for the detail" — tap.
   - **:93** "Click it to see what's in there — the bar chart opens the
     rows in place, and the pie lists them beside the chart" — **this
     one is wrong on the WEB too. There is no pie.** It was dropped
     2026-10-09 and the copy describing it was not. The only doc rot in
     this list that is not a platform difference, and the standing rule
     it breaks — grep for a feature's name before you commit its
     deletion — is already written down one section up.
   - **:107** "Rows can be dragged or arrow-moved within their section.
     Click a row name" — drag is not ported, arrow-move is web-only.
   - ~~**:194** "Appearance — Light or dark, remembered PER DEVICE"~~ —
     **FIXED 2026-10-15.** The phone's Settings row was removed the
     same day (a setting with no choice in it reads as a broken
     control, not as a decision), and this line is now marked `"web"`
     via `AboutOnly` — the per-block platform variant this list asked
     for, built for the first line that needed it. The other eight
     below are untouched and still want the voice pass.
   - **:212** "It's one click and it has saved this project before."

   **Outside the repo, same pass:** the Supabase email templates still
   say "sign-in link" in the subject and the heading, when most people
   now use the code in the body. Noted 2026-10-12; the author edits
   those himself, and nothing here can check them.

   **The mechanism to prefer, when the pass happens:** a per-block
   platform variant inside `about.ts` rather than a second file. One
   file still holds both clients' words, so neither can go stale without
   the other being looked at — which is the whole reason the copy was
   shared in the first place. A second mobile copy would re-create the
   problem that moving it here solved.
7. ~~Capability parity audit, enumerate without fixing.~~ **RUN
   2026-10-12**, in its own section below the roadmap. Four real gaps,
   two of them arguably decisions. Nothing built from it until picked.
8. ~~Onboarding that works cold on a phone.~~ **CLOSED 2026-10-13. The
   phone now has BOTH** — the full six-step flow in front of a new
   account, and the three-step guide behind it for anyone who skips.
   The entry below records the state on 2026-10-11, when the guide was
   all there was and the wizard was deliberately unported; the decision
   that overrode it ("most App Store users will never touch the web, so
   the phone's setup cannot be the lesser version") and what was built
   from it are in mobile item 15. The one sentence below that is now
   wrong is kept rather than edited, because the reasoning it records
   is why the answer to drift ended up being shared logic instead of no
   wizard.

   **SHIPPED 2026-10-11 as a signpost, not a wizard.** Google sign-in made it urgent rather than
   eventual: OAuth provisions a user on first sign-in, so an account
   can now be born on the phone. The scope collapsed once it was clear
   the phone ALREADY had every control — `+ Add` opens the editor in
   add mode, `LogBalance` logs the anchor — so this is three steps
   pointing at them, in the order that makes a forecast work. Mobile
   item 7's full wizard stays unported, deliberately: a second way to
   create the same things is a second thing to keep correct. See
   `lib/firstRun.ts` for why detecting "new" is harder than it looks.
9. Sweep for places the app assumes its author is the one using it. New,
   from the 2026-10-09 scope decision; no entry yet.
10. **Settings needs a polish pass.** Pressed for the first time
    2026-10-11 during the deletion test. It works — account facts,
    sign-out, the danger zone, and a real deletion all did what they
    claim — and it looks like a screen nobody has looked at. No entry
    beyond this one yet; the fault list comes from a second pass on the
    device.
11. ~~**A code box on the web sign-in**, low priority, raised
    2026-10-11.~~ **SHIPPED 2026-10-14, and it was not low priority by
    then.** The reason it was promoted, from the device test: the
    "Confirm signup" template hands a NEW web user six digits with
    nowhere on the site to type them. The original reason stands too —
    a magic link opens in whatever browser the mail app chooses, which
    is routinely not the one that asked, and the session lands there.

    It is the phone's two-step flow, and the logic moved to
    `src/signin.ts` so there is one definition rather than two:
    `codeReady`, `normalizeCode`, `resendIn`, `sendFailureMessage`,
    `verifyFailureMessage`. The native message mappers stayed in
    `mobile/lib/signin.ts`, which re-exports the rest so no caller
    changed. `tests/mobile-signin.test.mjs` became
    `tests/signin.test.mjs`.

**D. Mobile feature gaps, in build order**

10. ~~Quick entry — mobile item 3.~~ **DECIDED AGAINST on the phone,
    2026-10-12, and now load-bearing.** `+ Add` on the Ledger already
    opens the editor in add mode, and Quick Entry's whole point on the
    web is not closing the modal between entries — which a full-screen
    sheet on a phone does not have to solve. The decision has a visible
    consequence as of 2026-10-13: the setup wizard's paycheck note
    named Quick Entry, so that string is the one platform variant in
    `src/content/setup.ts` and the phone's version names `+ Add` on the
    Ledger instead.
11. Loan and asset setup / edit terms — mobile item 5. Without it the
    loan card's own prompt has nowhere to go.
12. Horizon control: device-local chip or synced setting — mobile item 10.

**E. Debt, paid down when it is in the way**

13. The nine audit findings from 2026-09-24 — *Later* item 4.
14. `storage.js` under `// @ts-check` — *Later* item 3.
15. Count orphans live on the web, one press everywhere — *Later* item 8.
16. Tombstone retention / purge job — *Later* item 9.
17. Retired palette machinery still exported — *Later* item 12.
18. Favicon, leading zero in numeric inputs.

**G. Non-code App Store work — parallel to everything above**

Needs no build and no TestFlight, so none of it is blocked by band A.

23. **Apple Developer Program enrollment — 2026-10-13, $99.** The one
    item on the critical path that nobody here controls the timing of.
    Not gated on the app being finished; start it regardless of state.
24. ~~**The iOS app icon is still the Expo template.**~~ **DONE
    2026-10-09, and LAYERED 2026-10-14.**

    The key is struck metal now — a warm highlight top-left falling to
    a deeper gold bottom-right — and on iOS 26 it is its own layer
    over a navy fill, so the system supplies the glass, the specular
    highlight, the parallax and the dark and tinted variants.

    **SDK 57 takes an Icon Composer `.icon` directly**: `ios.icon`
    pointing at one makes prebuild set
    `ASSETCATALOG_COMPILER_APPICON_NAME` and add the bundle to the
    Xcode project (`@expo/prebuild-config/.../withIosIcons.js`). No
    plugin and no patch. The bundle at
    `mobile/assets/images/KeyBudget.icon` is hand-authored — the
    format is undocumented, and the schema came from
    IconComposerFoundation's own symbol table plus Apple's template
    under Xcode's file templates — but it is **verified, not hoped
    for**: `actool` compiles it, emits `Assets.car` and the legacy
    60x60@2x and 76x76@2x~ipad slots rendered from the same layer,
    and writes a partial plist naming `KeyBudget` as
    `CFBundleIconName`. That also answers what older iOS gets.

    **Two bugs, both caught by measuring pixels rather than looking at
    a thumbnail**, and the second is the better lesson:

    - The first gradient used SVG's default `objectBoundingBox`
      units. Two of the key's three shapes are straight lines, whose
      bounding boxes have zero height or zero width, and SVG says
      such an element is NOT RENDERED — so the shaft and the tooth
      silently vanished and the icon became a ring on navy.
      `userSpaceOnUse` across the whole mark fixes it and is the
      better answer anyway: metal is lit as one object.
    - The check written to catch that then PASSED the broken icon,
      because the area floor was 6% and a ring alone is 8.9%. The
      numbers are measured now — the key is 13.1% of the square and
      spans 69% of its width, the ring alone 8.9% and 29% — and the
      SPAN is the sharp test, since only the shaft makes the mark
      wide.

    `public/favicon.svg` is finally the single source: the generator
    parses its optional defs and its mark group rather than restating
    the geometry, and the web rasters — hand-exported once and stale
    ever since — are generated from it too, including the 120x120
    `public/google-branding-120.png` that Google's OAuth consent
    screen shows.

    **REVERTED 2026-10-15, to build 5's artwork exactly.** The
    gradient and the fillets are gone; the mark is flat `#eebb4d`
    again. Owner's call from a device pass on build 8: a redrawn key
    is his own future project, so the drawing holds at the last
    composition that looked right. The size check became an EQUALITY
    against build 5's 68.8% span with 1.5 points of slack rather than
    a floor. A floor passes a key that grew; build 6's key was a
    third of the tile, and build 8's fillets widened the silhouette.
    `<defs>` is optional now, since requiring one made removing the
    gradient a failing build.

    **AND THE `.icon` IS GONE TOO, 2026-10-15, after build 9's device
    pass — this is the entry's real conclusion.** Build 9 shipped the
    reverted geometry and the icon on the phone was STILL wrong: a
    faceted, octagonal ring with glass shading on its edges. The
    artwork was innocent and the pipeline was the bug. iOS 26 does
    not draw a layered icon, it RE-RENDERS it, so the system's glass
    pass is applied to the mark whatever the mark is — and every
    check above read `public/favicon.svg`, so every check above
    passed build 9. `ios.icon` is removed from app.json and
    `mobile/assets/images/KeyBudget.icon` is deleted; the phone ships
    `expo.icon` → the flat 1024 PNG, exactly as build 5 did, and
    build 5's own `ios` block is now app.json's `ios` block key for
    key.

    The two checks that replaced the `actool` comparison are the ones
    that would have caught it:

    - **Pixels against build 5's actual icon.** The reference is
      `AppIcon60x60@2x.png` out of build 5's IPA
      (`02fadd39…`, commit `fec01220`), reverted from Apple's CgBI
      form with `pngcrush -revert-iphone-optimizations` and committed
      at `scripts/fixtures/build5-appicon-120.png`. It is a build
      ARTIFACT, never a source: nothing is generated from it. The
      measure is the mean absolute channel difference over a 120x120
      render, and the threshold is measured rather than picked —
      build 5's artwork scores 0.81, the build 6 gradient 2.30 and
      the build 8 fillets 2.34, so the gate is 1.5.
    - **app.json's icon keys.** `expo.icon` must be the PNG the
      script writes and `expo.ios.icon` must be absent. This is the
      only one of the two that actually catches the build 9 bug, and
      no amount of measuring the PNG finds it, because the PNG was
      correct.

    Both were proved to fail: putting `ios.icon` back fails the
    second, and rendering the build 6 gradient scores 2.30 against
    the first.

    *The original entry:* **DONE 2026-10-09.** It was the blue chevron on pale blue with the layout
    guides still visible, found by looking at the file after a handoff
    note recorded the icon as done. Now generated from
    `public/favicon.svg` — the one definition of the mark — by
    `scripts/make_app_icon.mjs`, so the phone cannot drift from the web.
    Square rather than pre-rounded, because iOS masks it itself and a
    rounded source gets rounded twice; opaque, because Apple rejects an
    alpha channel; 1024x1024, asserted by the script rather than
    assumed. The splash mark came from the same pass, and the splash
    background went from the template's white to `#111827`, which was a
    white flash on launch in a dark-only app.
24a. **Nothing in the app is named after one real person's finances.**
    **DONE 2026-10-15**, from build 9's device pass — the savings
    placeholder on the accounts step named the owner's own bank. A
    sweep for the rest found seven more, and one of them shipped:

    - `src/engine/ledgerCsvImport.ts` guessed a CSV row's category
      from an alternation that included that bank by name — hardcoded
      into a heuristic that runs for every user and matches nothing
      for anyone but one. Removed; a row called "<bank> savings"
      still lands on `\bsaving`.
    - `mobile/components/CategorySheet.tsx`'s placeholder named a
      real bank. It is the web's three examples now, which also
      stopped the two clients disagreeing.
    - `tests/engine.test.mjs`'s CSV fixture used that bank and a real
      person's name; `tests/setup.test.mjs` and `src/engine/setup.ts`
      used the bank in the contribution-naming case and its comments;
      `src/engine/compute.ts`'s "other in" comment named the person.
    - `AnchorStrip.tsx` and `chrome.test.tsx` carried the owner's
      actual checking balance as the measured example, twice each.
      The figures are tabular, so the substitute is the same width
      and the arithmetic in the note is unchanged.

    Git history keeps all of it; this is about what the files say and
    what ships. **The standing rule: a placeholder or an example
    names a KIND OF THING, never a brand and never an account
    somebody actually has.**

25. **App Privacy questionnaire.** The item that takes real thought —
    this app holds a user's complete financial state and Apple asks
    about exactly that.
26. Privacy policy at a public URL (`/privacy` exists and is live),
    support URL, store description, age rating. Export compliance is
    **done** — `ITSAppUsesNonExemptEncryption: false` in `app.json`.
28. **App Store screenshots, as its own session.** Made from a DEMO
    ACCOUNT with realistic invented data, never the author's real
    finances — the same rule the landing-page screenshots already
    follow, for the same reason, now with a second audience. Needs one
    device class's worth per claimed size.
29. **The voice pass, as one long session and not a sprinkle.** Every
    string, web and phone, rewritten in the author's voice for
    personality rather than correctness. It absorbs the two deferred
    copy items and the nine web-only About lines enumerated in band C,
    and it is the right moment to add the per-block platform variants
    rather than doing them twice.
27. **Remove `key-budget-app.vercel.app`** from the Vercel domains and
    the Supabase redirect allow-list. A second origin that can complete
    an auth redirect is a second thing to get wrong.

    **AND FROM `ALLOWED_ORIGINS`** in
    `supabase/functions/_shared/cors.ts`, added 2026-10-20 — the
    functions' CORS allowlist is now a third place that origin is
    written down. `tests/cors.test.mjs` asserts the list exactly, so
    this cannot be half-done silently.

30. **Universal Links**, after Apple approval. A magic link tapped on
    the phone opens Safari, not the app — the one place the emailed
    link and the emailed code disagree about which is the better
    credential. Needs the `associated domains` entitlement (so: a paid
    account) and an `apple-app-site-association` file served from
    keybudget.app. Raised 2026-10-11.

**F. Product, further out and deliberately vague**

18a. **Link Apple and Google sign-ins to one account, from Settings.**
    Asked for 2026-10-15. Two accounts with the SAME email already
    auto-link — that is Supabase identity linking, and it is what lets
    a Google-created account receive an emailed code (see A1). Hide My
    Email defeats it: Apple hands over a
    `...@privaterelay.appleid.com` address, which is a different email,
    so the same person gets a second account with an empty budget in
    it. Nothing is lost and nothing is corrupted; it just looks like
    the app forgot them. The fix is `linkIdentity` from a signed-in
    session, offered in Settings beside the provider list that is
    already there. Not urgent: it needs somebody to have hit it, and
    the first external testers will say whether anyone does.

18b. **Redraw the key.** Raised 2026-10-15, and it is the OWNER'S
    project, not an agent's. Builds 6-8 tried to make the mark read as
    struck metal with a gradient and then with filleted junctions, and
    the device pass on each said the same thing: the lighting is not
    the problem, the shape is. Build 9 reverts to build 5's flat
    artwork and build 10 proves the artwork was never the problem —
    the `.icon` bundle was, because iOS 26 re-renders a layered icon
    and the re-render came out faceted. Whatever replaces the key
    goes through `public/favicon.svg` and nowhere else, and THREE
    things in `scripts/make_app_icon.mjs` are then updated
    deliberately, in the same commit: `BUILD_5_SPAN`,
    `BUILD_5_MEAN_TOLERANCE`, and `scripts/fixtures/build5-appicon-120.png`,
    which is replaced from the first build of the new mark. Until
    then the icon does not change — the owner's words.

18c. **A "Schedule contributions" link on a new account's Dashboard
    card**, as an alternative to the post-add prompt. Raised
    2026-10-15, UNDER CONSIDERATION — the prompt that exists is
    dismissible and only appears once, so the link would be the way
    back to it afterwards. The current post-add prompt stays as it is
    until this is decided.

19. Multi-account model (payment method per transaction, credit cards
    with limits). The one deliberate architectural step still ahead.
20. Live multi-device sync over Realtime.
21. Goal-based savings; tying one-offs to a recurring item by name.
22. Bank linking. Much later, if ever.

### Mobile backlog (audited 2026-10-03)

Audited when the phone could WRITE exactly two things — the verified
checking balance and a category balance snapshot. Transaction editing and
the recovery stash landed 2026-10-08 and are struck through below; the
rest stands. In build order; **[D]** needs a design decision, **[P]** is
a port.

0. ~~**Add / edit / delete a transaction**, and the recovery copy with
   it.~~ **SHIPPED 2026-10-08.** The phone can change the forecast. Scope
   is chosen BEFORE the editor opens (`ScopeSheet`), the editor therefore
   has no mode, and delete is in the same sheet because it carries the
   same ambiguity. The stash ships in the same commit, as decided. See
   the decision log.

1. **NO ACCOUNT CREATED THROUGH THIS APP CAN SIGN IN ON THE PHONE** [D]
   — **THE TOP BLOCKER. It outranks item 2.** First reported
   2026-10-08 as "Google OAuth is missing on mobile", which is the small
   version of it.

   The web creates accounts two ways and neither one produces a
   password: `src/auth.js:12` is `signInWithOAuth({ provider: "google" })`
   and `src/auth.js:23` is `signInWithOtp`, the magic link. The phone
   makes exactly one call, `signInWithPassword`
   (`mobile/components/SignIn.tsx:24`). `signUp` and
   `resetPasswordForEmail` appear nowhere in the repo. So the set of
   accounts that can sign in on the phone is the set of accounts whose
   password was set from outside the app — which is one account, the
   author's, set by hand through the admin API. Every Google user and
   every magic-link user is locked out, and between them that is
   everybody. The two TestFlight testers cannot log in.

   That is why it sits above account deletion: 5.1.1(v) stops the build
   at review, this stops the build from being usable by the people it
   would be sent to.

   **The email gate: CLEARED, and it was never actually shut.** Custom
   SMTP is configured on this project through **Resend**, and nothing in
   this repo said so — the only record here, until 2026-10-09, was the
   2026-10-02 claim that "the project's SMTP is down", written the day
   before the first successful send and never reread. Evidence, from the
   Resend dashboard on 2026-10-09: four "Your sign-in link" messages in
   the last fifteen days, the oldest three about 2026-10-03 and the
   newest the probe sent from this session, which shows **Delivered**.
   So the mailer is not merely accepting mail — it is landing it.

   That retires the Supabase restriction this entry was built around.
   "Supabase Auth will refuse to deliver messages to addresses that are
   not part of the project's team" and the two-per-hour ceiling apply to
   the BUILT-IN service only; with custom SMTP, Supabase is out of the
   recipient business entirely and Resend's rules are the ones that
   matter. Two caveats, both checkable in the Resend dashboard and
   neither verifiable from here:

   - **A verified sending domain: CONFIRMED 2026-10-09.** Resend ->
     Domains lists `keybudget.app`, status Verified, created the same day
     sending began. Resend's no-verified-domain restriction (send only to
     the account's own address) therefore does not apply, and mail can
     reach anyone. Both halves of the gate are open: Supabase is out of
     the way because SMTP is custom, and Resend is out of the way because
     the domain is verified.
   - **The one bounce was bu.edu**, whose receiving rules are stricter
     than most, per the author. That explains the cause and does not
     clear the consequence: a bounced address can land on Resend ->
     Suppressions, and a suppressed address receives nothing ever again
     with no error anywhere that says so — which for a sign-in link is an
     account that cannot log in for reasons invisible from inside the
     app. Worth one look, and worth remembering that the author's own
     bu.edu address is the one used to test everything, so it is the
     likeliest address to be silently unreachable. A personal address is
     the better test target.

   Also recorded from `GET /auth/v1/settings` on the live project:
   `google: true`, `email: true`, `apple: false`, `mailer_autoconfirm:
   false`.

   **The options. 4.8 is quoted in full at item 11; the test it applies
   is "does the iOS app use a third-party login service".**

   - **A. Google + Sign in with Apple on iOS.** Compliant, and the
     largest build: a Google iOS client and its reversed-client-id URL
     scheme, `expo-apple-authentication`, an Apple Service ID and
     signing key, both providers enabled in Supabase (`apple` is
     `false` today), and a third identity to link on accounts that
     already carry two. Needs `ios.bundleIdentifier`, absent from
     `app.json`, and a real `expo.scheme`, still the template's
     `"mobile"`.
   - **B. Google alone on iOS.** Fails 4.8 on the plain reading, and
     the way you learn that is a rejection in review.
   - **C. Give every account a password.** No third-party login on iOS,
     so 4.8 never applies. Needs a set-password / reset flow.
   - **D. Magic link / email OTP on the phone — the same
     `signInWithOtp` the web already calls. PREFERRED.** Proposed
     2026-10-08. Evaluated against C below, point by point, because it
     is the option this entry was first written without.

   **D versus C.**

   1. **4.8 does not trigger.** Correct, and for the same reason C
      relies on: an email OTP against this project's own user table is
      not "a third-party or social login service", so the guideline's
      trigger clause is never met and the "exclusively uses your
      company's own account setup and sign-in systems" exception covers
      it besides.
   2. **No password anywhere.** Correct, and it is worth more than it
      sounds. With no password there is nothing to store, nothing to
      rotate, no reset flow, no strength rule, and no second credential
      that can drift out of sync with the identity that owns the
      account.
   3. **Does it reach accounts created via Google? UNRESOLVED, and it
      is the one point that is not safely assumable.** The docs say
      automatic linking is the behavior rather than a setting — there is
      no per-project switch for it to be "on" or "off" (the only
      linking toggle, `GOTRUE_SECURITY_MANUAL_LINKING_ENABLED`, is the
      separate manual-linking beta), and the condition it names is a
      verified address: "It would also be an insecure practice to
      automatically link an identity to a user with an unverified email
      address since that could lead to pre-account takeover attacks."
      Google verifies the address, so a Google-created user here is
      confirmed and an OTP for that address should find the existing
      row. AGAINST that, the `signInWithOtp` reference says the error
      "will not distinguish between the cases where the account does
      not exist or, that the account can only be accessed via social
      login" — which only makes sense if "reachable only by social
      login" is a real state an account can be in. The live identity
      table would settle it immediately and is a production read that
      was refused, so the check is either the dashboard
      (Authentication -> Users; a single row showing both `email` and
      `google` is linking having happened in this project) or a real
      OTP against a Google-only account, comparing the returned
      `user.id` with the web's. **This risk is identical under C**: a
      reset email for a social-only account faces the same question, so
      it is not a reason to prefer C.
   4. **The six-digit code avoids deep linking entirely.** Confirmed,
      and not plan-gated — it is an email-template edit, not a feature
      tier. `{{ .Token }}` is documented as "a 6-digit
      One-Time-Password (OTP) that can be used instead of the
      `{{ .ConfirmationURL }}`", and the client call is "the 'verify
      OTP' method ... with the user's email address, the code, and a
      type of `email`". So: no URL scheme, no bundle identifier, no
      associated-domains file, no redirect that has to survive the Expo
      Go sandbox — which is the exact cost that kept OAuth off the
      phone in the first place.

   **Verdict: D is strictly smaller than C, and C contains D.** Any
   set-a-password flow for a user who has no password must first prove
   the address — which is an OTP send and verify — and only then call
   `updateUser({ password })`. So C is D plus a password form plus a
   stored credential, and the extra is the part that buys nothing. D
   also fixes the magic-link users the moment it ships, where C asks
   every one of them to invent a password to reach an app they were
   using without one.

   **One wrinkle D has and C does not, flagged rather than solved:
   there is one email template for both clients.** The web wants a
   clickable `{{ .ConfirmationURL }}`; the phone wants a typed
   `{{ .Token }}`. The variables are two renderings of one credential —
   `{{ .TokenHash }}` is documented as "a hashed version of the
   `{{ .Token }}`" and is what the confirmation URL is built from — so a
   template carrying both ought to serve both clients from one send.
   The `signInWithOtp` reference is less comfortable than that, saying
   the presence of `{{ .Token }}` means an OTP sends "instead", and the
   templates page does not address the pair at all. UNTESTED. Resolve
   it with one real send before building the screen, because if the two
   cannot coexist then D costs the web's magic link, and that changes
   the trade.

   **Build order.** Custom SMTP was the first step and it is already
   done, which is why this entry is now smaller than it looked. What
   remains: confirm the verified domain and the suppression list, then
   send to a tester's address and watch it land, then the Google-only
   reach test (point 3 above, the one real unknown), then the template
   question, then the screen. Nothing here needs an Apple Developer
   account, which is the whole argument for D.

2. **Account deletion + a Settings screen** [P] — **BUILT 2026-10-08,
   NOT YET PRESSED ON A DEVICE.** This was the App Store submission
   blocker: Apple's guideline 5.1.1(v) requires an app that creates an
   account to let the user delete it from inside the app, and the phone
   had no such screen. `mobile/components/Settings.tsx` now carries the
   account facts, sign-out (previously stranded on the Dashboard), and
   the danger zone at the Settings root as decided. It typechecks and it
   bundles. **Pressed for the first time 2026-10-11, and in the hardest
   place to get right: a real account was deleted through it and the
   purge destroyed the account and all nine of its rows.** So 5.1.1(v)
   is satisfied in fact and not only in code. What is left is cosmetic
   and is item 10 — the screen works and looks like one nobody has
   looked at.
3. **Quick entry** [D]. Arguably worth MORE on a phone than on the web —
   entering a cash spend while standing in a shop is the case. Decision:
   whether it is the same keep-going-until-closed surface the web has,
   or a single-shot sheet.
4. ~~**Spending tab** [P].~~ **SHIPPED 2026-10-08.** The fourth tab, with
   the dead-month filter and the untrack nudge.
5. ~~**Loan and asset setup / edit terms** [P].~~ **SHIPPED
   2026-10-12 as a full account manager.** Settings -> Accounts you
   track: add, rename, reorder, delete, set a loan's terms, change an
   asset's kind. Same engine functions as the web — `setupAsset`,
   `setupLoan`, `addCategory`, `updateCategory`, `deleteCategory`,
   `moveCategory` — none of which the phone called before.

   **One form for all three kinds**, where the web has two modals and
   a third screen. The fields follow the kind picker, so an asset is
   never asked for an APR.

   **Three engine paths behind one form, and the reason is a type that
   was telling the truth.** `SetupLoanInput.originalPrincipal` is
   REQUIRED, correctly: `setupLoan` means set up a loan and a loan
   without a principal cannot amortize. But a debt with only a name
   and a balance is a real supported state — `applySetup` creates
   exactly that from the wizard's last step, and `isLoanConfigured`
   exists to gate the terms. So the form stays permissive and the
   branch lives in `lib/categories.ts` where a test can reach it:
   asset -> `setupAsset`; debt with a principal -> `setupLoan`; debt
   without -> `addCategory`/`updateCategory` plus the reading. A screen
   deciding what an engine call means is what the engine boundary
   exists to prevent.

   **No drag-to-reorder**, same reason the web disables it on touch:
   arrows move one row and cannot be ambiguous.
6. ~~**Log a contribution** [P].~~ **SHIPPED 2026-10-08** — the
   "Contributed" figure had implied a control that did not exist.
7. ~~**Onboarding + guided tour** [D].~~ **COMPLETE 2026-10-13, both
   halves.** It shipped twice, and the second time reversed the first:

   - 2026-10-11, the signpost. "Port the wizard, or say setup is a web
     task" was answered with neither — the phone already had every
     control, so `components/FirstRun.tsx` said so and handed you to
     them. The wizard stayed unported on the grounds that a second way
     to create a rule is a second thing to keep correct.
   - 2026-10-13, the wizard, because that reasoning was answering the
     wrong question. Most App Store users will never open the web, so
     the phone's setup cannot be the lesser version — and the drift
     the first decision was avoiding is avoidable without crippling
     the phone, by sharing the LOGIC rather than the screen. Nothing
     in `components/Setup.tsx` decides what a setup answer means; the
     words are `src/content/setup.ts` and the rules are
     `src/engine/setup.ts`, both of which the web calls too.

   Both survive, and they answer different questions: the flow says
   "set me up", the guide says "here is what is still missing". A new
   account gets the flow and Skip lands on the guide. The tour ships
   inside About and now also opens straight after setup, as it does on
   the web. Mobile item 15 has the detail.
8. ~~**The recovery copy** [D].~~ **SHIPPED 2026-10-08** alongside
   transaction editing, which is what "ships with item 1" meant.
   `lib/stash.ts`, awaited before the optimistic apply, reported and
   discarded on relaunch — never replayed.

9. ~~**Export** [D].~~ **SHIPPED, and corrected 2026-10-11.** Tested on
   a device: the numbers are right (October — in 5541.85, out 3367.19,
   net 1566.81, cumulative 2174.66). The file was not: it went to the
   share sheet as a bare string, so iOS saved it as `text` with no
   extension and no spreadsheet would open it. RN's `Share.share`
   `title` is Android-only and did nothing. Now the CSV is written to
   the cache as a real file — `key-budget-ledger-2026-10-11.csv` — and
   shared by uri with its mime type and UTI. Import stays off the phone
   deliberately.
10. **Horizon control** [D]. The phone has a device-local date chip
    where the web has a synced slider. The chip is arguably the better
    phone control; the decision is whether it should write
    `settings.ledgerHorizon` like the web does, or stay local.

11. **Apple guideline 4.8 as it actually reads** — the citation item 1
    depends on, kept separate so it is quoted once and not
    paraphrased twice.

    **What Apple requires, checked 2026-10-08 against the live
    guidelines page (App Review Guidelines, "Last Updated: June 8,
    2026") rather than from memory.** Guideline 4.8, Login Services,
    verbatim:

    > Apps that use a third-party or social login service (such as
    > Facebook Login, Google Sign-In, Log in with X, Sign In with
    > LinkedIn, Login with Amazon, or WeChat Login) to set up or
    > authenticate the user's primary account with the app must also
    > offer as an equivalent option another login service with the
    > following features:
    >
    > - the login service limits data collection to the user's name and
    >   email address;
    > - the login service allows users to keep their email address
    >   private as part of setting up their account; and
    > - the login service does not collect interactions with your app
    >   for advertising purposes without consent.
    >
    > A user's primary account is the account they establish with your
    > app for the purposes of identifying themselves, signing in, and
    > accessing your features and associated services.
    >
    > Another login service is not required if:
    >
    > - Your app exclusively uses your company's own account setup and
    >   sign-in systems.
    > - Your app is an alternative app marketplace, or an app
    >   distributed from an alternative app marketplace, that uses a
    >   marketplace-specific login for account, download, and commerce
    >   features.
    > - Your app is an education, enterprise, or business app that
    >   requires the user to sign in with an existing education or
    >   enterprise account.
    > - Your app uses a government or industry-backed citizen
    >   identification system or electronic ID to authenticate users.
    > - Your app is a client for a specific third-party service and
    >   users are required to sign in to their mail, social media, or
    >   other third-party account directly to access their content.

    Three things follow, and the first two are the guideline's own
    words while the third is an inference, marked as one:

    1. 4.8 is triggered by the app USING a third-party login service.
       An iOS build that offers none never reaches the requirement —
       that is the "exclusively uses your company's own account setup
       and sign-in systems" exception, and it is the cheapest compliant
       shape available here.
    2. The guideline never names Sign in with Apple. It asks for
       "another login service" with three features, and any service
       with them qualifies.
    3. INFERENCE, not quoted: this app's own email login cannot be that
       second option, because it fails the second feature. Keeping an
       address private "as part of setting up their account" means a
       relay; an app that authenticates against its own user table
       receives the real address and has nowhere to hide it. In
       practice Sign in with Apple is the only service that meets all
       three, so "offer Google on iOS" and "offer Sign in with Apple"
       are the same decision.


12. **App identity: FIXED 2026-10-09. The build itself still does not
    exist.** `mobile/app.json` was the untouched Expo template — named
    `mobile`, slug `mobile`, scheme `mobile`, no `ios.bundleIdentifier`
    at all, template icons, and an `android` block for a platform that
    will never ship. Now: name **Key Budget**, slug `key-budget`, scheme
    `keybudget`, `ios.bundleIdentifier` **`app.keybudget`** (the domain
    reversed), the android block deleted, `supportsTablet` false because
    the layout is a phone layout and claiming iPad means iPad
    screenshots and an iPad review, and `userInterfaceStyle` **dark**
    rather than `automatic`, which simply applies the dark-only decision
    that was already made.

    **The bundle identifier is reversible right now and stops being so
    the moment it is registered with Apple** — it is what App Store
    Connect, the provisioning profile and any future associated-domains
    entitlement key off. Enrollment is 2026-10-13, so there is a window
    and it is this one.

    **What remains is the thing itself: no iOS build has ever been
    produced from this project** — not a simulator build, not an EAS
    build, not a TestFlight upload. Expo Go is a generic host app that
    loads a JS bundle; it is not this app, and every item in band A
    assumes a binary exists to put them in. Two routes, both open:
    `eas build -p ios --profile development` with `ios.simulator` true,
    which needs a free Expo account and **no** Apple Developer
    membership and runs in the cloud; or `npx expo run:ios` locally,
    which needs CocoaPods installed (Xcode 16.4 is present; `pod` is
    not, and system Ruby is 2.6).

    **The local route hit an architecture trap worth recording, 2026-10-11.**
    The Mac is an M4, but the Homebrew in `/usr/local` is an **Intel
    build running under Rosetta** — almost certainly carried across by
    Migration Assistant — which is why `brew install cocoapods` warned
    about an unsupported Tier 3 configuration. The fix is a native
    install at `/opt/homebrew` and CocoaPods from there. It matters
    beyond one warning: a native build links against whatever
    architecture the toolchain hands it, and `node -p process.arch`
    reporting `x64` on an M4 means the JS toolchain is in the emulated
    world too. Check that before blaming a build failure on Expo.

    **CLEARED 2026-10-14: Xcode 27.0 (27A266a) ships Swift 6.4, and
    the whole native project compiles.** Every pod built, expo-modules-jsi
    included — the package that was the blocker. Three things came out
    of the attempt and all three outlive it:

    - **A dead Intel Homebrew is the real obstacle now**, not Xcode.
      `/usr/local/bin/git` is a symlink into an x86_64 Cellar left by
      Migration Assistant, and it comes first on the PATH that
      `/bin/sh` hands a CHILD process — so the interactive shell finds
      the working system git while everything that spawns one does
      not. It broke `pod install` ("Bad CPU type in executable"),
      `eas build` ("git found, but git --help exited with status
      undefined") and `npm test` (check_spelling shells out to
      `git ls-files`, so the chain died before jest ran, silently,
      for who knows how long).

      **CLEARED 2026-10-16: the owner removed the symlink.** From a
      bare `/bin/sh`, `command -v git` is `/usr/bin/git` (Apple Git
      157, a universal binary) and `pod` is `/opt/homebrew/bin/pod`.
      `npm test` passes with no prefix. **The
      `PATH=/usr/bin:/bin:$PATH` stopgap is retired — stop writing
      it.** If "Bad CPU type in executable" ever comes back, this is
      the paragraph it came from.
    - **The remaining local failure is macOS, not Expo.** With a
      working git the build reaches codesign and dies on
      `ExpoModulesJSI.framework: resource fork, Finder information, or
      similar detritus not allowed`. The detritus is
      `com.apple.provenance`, a system xattr macOS 26 applies and
      `xattr -rc` does not remove. It does not affect EAS, whose
      images are clean.
    - **No iOS 26 simulator runtime is installed** — Xcode 27
      downloads platform runtimes separately, and the newest here is
      18.6. So even a working local build cannot show Liquid Glass or
      the layered icon. A device over TestFlight remains the only
      honest look at either.

    *The blocker as it stood, kept because the diagnosis is the useful
    part:*

    **THE LOCAL BUILD IS BLOCKED ON XCODE, measured 2026-10-11.** The
    first `npx expo run:ios` got as far as a clean CocoaPods install and
    then `xcodebuild` failed with code 65:

    > `package 'apple' is using Swift tools version 6.2.0 but the
    > installed version is 6.1.0`

    The package is `node_modules/expo-modules-jsi/apple`, whose
    `Package.swift` opens with `// swift-tools-version: 6.2`, as does
    `@expo/expo-modules-macros-plugin/apple`. Swift 6.1.2 is what Xcode
    16.4 ships. Expo's own SDK 57 requirements say **"Xcode version
    26.4+"**, so this is a major-version gap and not a flag, a cache or
    a Rosetta problem — the native toolchain was already confirmed arm64
    before this ran. Nothing in the repo can work around it; editing a
    dependency's `Package.swift` would only move the failure into the
    compiler.

    So the order is: **EAS first, Xcode when it finishes downloading.**
    `mobile/eas.json` exists with a `simulator` profile — cloud build,
    an image that has the right Xcode, no Apple Developer membership,
    and the one interactive step is `eas login` with a free Expo
    account. Updating Xcode is still worth starting, because local
    iteration on native code is far faster than a cloud round trip and
    the update is time rather than work.

    `developmentClient` is deliberately **false** in that profile. A
    dev client is the better iteration loop, but it needs
    `expo-dev-client` installed, and that changes what `expo start`
    serves by default — which would disrupt the Expo Go testing running
    on the phone right now. The simulator build embeds its bundle
    instead: slower to iterate, and sufficient to prove the pipeline and
    to exercise Google's redirect against a real registered scheme.

    `mobile/ios/` now exists (1.2 GB, gitignored by both ignore files).
    It is generated — `npx expo prebuild --clean` regenerates it, and it
    must never be edited by hand, since every native setting belongs in
    `app.json`.

    **A dev build is also the only way to find out what Expo Go hides** —
    the launch screen, the permission strings, the privacy manifest, and
    any native module Expo Go does not already bundle. None of those
    appear in the client being used to test today.

    **Google OAuth can be built and tested before 2026-10-13.** It needs
    the custom scheme, which needs a build, but not the paid account —
    only Sign in with Apple needs that, for its Service ID and key.
    Guideline 4.8 governs what SHIPS, not what is built, so the two can
    be developed apart and released together.

13. **Google sign-in on the phone — WIRED 2026-10-11, untested on a
    device.** `signInWithIdToken`, native: Google issues the ID token on
    the device and Supabase takes it directly. No browser, no redirect,
    no URL scheme round trip. The button is drawn only outside Expo Go,
    checked with `executionEnvironment` from expo-constants rather than
    discovered by crashing when pressed, so the phone's Expo Go workflow
    is untouched.

    **WORKS, 2026-10-11.** Tested on the simulator build: tapped
    Continue with Google, got Google's web sign-in (the simulator has no
    Google account signed in, which is a simulator artifact and not the
    real flow), and landed in the author's real account with his real
    data. The native account sheet is what a device shows, and that test
    comes with the first device build.

    **THE NONCE: "Skip nonce checks" is ON as of 2026-10-11, and here
    is the evidence rather than an opinion.** The library cannot produce one.
    `SignInParams` in
    `@react-native-google-signin/google-signin@16.1.5` has exactly one
    field, `loginHint`, and the string "nonce" appears in **zero** files
    anywhere in that package. So the ID token carries no nonce claim and
    `signInWithIdToken` has nothing to pass. This is why Supabase ships
    the toggle at all — it exists for native SDKs that do not expose a
    nonce.

    **What is given up, stated plainly.** A nonce binds the ID token to
    one specific sign-in attempt, so a token captured elsewhere cannot
    be replayed. Without it, Supabase still checks the signature, the
    issuer, the expiry, and the audience against the registered client
    IDs — so a replay needs a live, unexpired token minted for THIS
    app's client IDs. On iOS that token goes from Google's SDK to
    Supabase over TLS and never touches a browser, a URL bar or a log,
    so the window is small. Small is not zero, and it is a real trade.

    **The alternative, if that trade is refused:** the browser PKCE
    flow, which supports a nonce, at the cost of a web view instead of
    the system sheet, a registered redirect scheme, and the redirect
    allow-list this path avoids entirely. Not recommended — the UX cost
    is paid by every user on every sign-in, and the risk avoided is a
    narrow one.

14. **Sign in with Apple — BUILT 2026-10-13. The sign-in half is
    finished and in the build; the revocation half is written and waits
    on one thing only, the `.p8` going into Supabase secrets.** What
    follows the next two paragraphs is the plan as it stood before it
    was executed, kept because the two corrections in it are the
    expensive part and they are still what someone needs to read.

    **What shipped:**

    - `mobile/lib/apple.ts` — `APPLE_POSSIBLE` (iOS, not Expo Go),
      `appleAvailable()` which ASKS the OS rather than assuming, and
      `signInWithApple`, mirroring `lib/google.ts`. Scopes FULL_NAME
      and EMAIL, because they come back only on the very first
      authorization ever and there is no second chance to ask. No
      nonce, same as Google, same reason.
    - `appleFailureMessage` in `lib/signin.ts`, pure and tested, with
      a cancel mapping to **null** — say nothing. Apple's sheet is
      dismissed far more often than Google's, because it appears
      without a tap on an account first.
    - `SignIn.tsx` draws Apple's OWN `AppleAuthenticationButton`, white
      on the dark app, ABOVE Google. An option listed last reads as the
      lesser one, and 4.8 asks for an equivalent. Nine renderer tests
      and nine more node checks.
    - `app.json`: `ios.usesAppleSignIn: true` and the
      `expo-apple-authentication` plugin. **Both are native, so this
      needs a new build — it cannot go out over the air.**
    - The deletion half: `supabase/apple_tokens.sql` (two tables and a
      rewritten `purge_due_accounts`), `supabase/functions/apple-link`
      (exchange the authorization code at sign-in) and
      `supabase/functions/apple-revoke` (drain the queue). The client
      secret JWT is hand-rolled over Web Crypto, with no dependency
      anywhere near a signing key, and `tests/apple-secret.test.mjs`
      signs with a generated P-256 key and VERIFIES the result — the
      half a hand-rolled JWS gets wrong, since a DER signature would
      pass every other assertion.
    - `Privacy.jsx` now says that signing in with Apple leaves a token,
      what it is for, and that it dies with the account. It did not
      before, and "no third-party services" was no longer true.

    **A THIRD CORRECTION, 2026-10-14, and it cost an afternoon: a
    signing key can exist and be enabled for NOTHING.** The token
    exchange failed with `invalid_client` for days. The cause was not
    the code, the secrets, the bundle id or the JWT — it was that key
    `B58KDZ42WV` had **no services enabled**, because it was created
    before the App ID's Sign in with Apple capability existed (which
    itself had not been enabled; see the correction above — the two
    failures are the same root). Fixed in the portal by editing the
    key: *Sign In with Apple*, configured to
    `9WJSHTF3EB.app.keybudget`.

    **Confirmed working after that**: re-signing in with Apple put a
    row in `apple_tokens` (count 1), and **Key Budget now appears in
    the iPhone's Passwords app and on account.apple.com → Sign in with
    Apple**, which is the user-visible proof that the grant exists and
    is ours to revoke.

    Worth generalizing: *three* separate pieces of Apple configuration
    were recorded in this spec as done, and all three were partly or
    wholly undone — the App ID capability, the key's services, and
    (earlier) the provisioning profile. None of them fails loudly. A
    configuration fact nobody has watched a machine confirm is a
    claim.

    **A FAILED EXCHANGE IS NO LONGER SILENT**, which is the other half
    of why this took an afternoon: the only record was the edge
    function's log. `linkAppleAuthorization` now writes an
    `appleLinkFailed` device preference either way, and Settings says
    so under the account facts — that the user IS signed in, that what
    did not finish is the deletion link, and that signing in with
    Apple again retries it. A success clears the flag, so the notice
    cannot outlive the problem.

    **RLS on `apple_tokens` is proven, not assumed.**
    `supabase/apple_tokens.sql` enables RLS, creates **no policies at
    all** and revokes every grant from `anon` and `authenticated`, so
    the service role is the only thing that can read a refresh token —
    the owner of the row included. The file ends with the two queries
    that check it (`pg_policies` count must be 0, grants must be
    empty), because "no policies I remember writing" is not the same
    statement as "no policies".

    **THE ONE THING THAT NEEDS THE AUTHOR — the `.p8`.** Nothing above
    writes the key anywhere; it is set once, by hand, in the Supabase
    dashboard, and never lands on this disk or in this repo.

    Supabase Dashboard -> Project `kjcvtpmorftjyejjskwm` -> Edge
    Functions -> Secrets -> Add new secret, four times:

    | Name | Value |
    |---|---|
    | `APPLE_TEAM_ID` | `9WJSHTF3EB` |
    | `APPLE_KEY_ID` | `B58KDZ42WV` |
    | `APPLE_BUNDLE_ID` | `app.keybudget` |
    | `APPLE_PRIVATE_KEY` | the whole contents of `AuthKey_B58KDZ42WV.p8`, `-----BEGIN PRIVATE KEY-----` line and all |

    **Before any of that, check the KEY ITSELF has services enabled**
    (Certificates, Identifiers & Profiles -> Keys -> the key -> Sign In
    with Apple -> Configure -> primary App ID). A key with no services
    signs a JWT that Apple rejects as `invalid_client`, and nothing
    about the error says so. Done 2026-10-14 for `B58KDZ42WV`.

    Paste the key as it is. If the form flattens the newlines into
    literal `\n`, that is handled — `readConfig` repairs it, and there
    is a test for exactly that, because the failure otherwise is an
    ASN.1 error that says nothing about newlines.

    Then, from the repo root:

        npx supabase login
        npx supabase functions deploy apple-link   --project-ref kjcvtpmorftjyejjskwm
        npx supabase functions deploy apple-revoke --project-ref kjcvtpmorftjyejjskwm

    and run `supabase/apple_tokens.sql` in the SQL editor. It replaces
    `purge_due_accounts()` with a version that queues the token before
    deleting the user — the order matters, because the delete cascades
    the token away.

    Verify, without needing a deletion:

        select count(*) from apple_tokens;          -- 1 after one Apple sign-in
        select * from apple_revocations;            -- empty until a purge

    **Until the secrets are set, Apple sign-in still works.** The
    `apple-link` call is deliberately not awaited and its failure is
    not shown; the only consequence is that nothing is stored to revoke
    later. Every Apple sign-in sends a fresh code, so the moment the
    secrets exist it heals itself on the next sign-in.

    Enrollment was paid 2026-10-11 (Individual); approval arrived
    2026-10-11. The plan as written before the build:

    **A correction to what this spec said twice before: the native flow
    does NOT need a Services ID or a signing key.** Those belong to
    Apple's WEB OAuth flow, which this app does not use — the web signs
    in with Google and magic links. For native, per Supabase's own
    guide, "the bundle identifier serves as the client ID", so the
    whole Apple-side configuration is one App ID with one capability.
    That makes this materially smaller than it was written up as.

    1. **Apple Developer portal:** register the App ID `app.keybudget`
       and enable the *Sign in with Apple* capability on it.
       **CORRECTION, 2026-10-13: this had NOT been done, despite being
       recorded as done.** Build 3 failed at code signing —
       "Provisioning profile … doesn't include the Sign In with Apple
       capability" — and `eas credentials:configure-build` then
       printed `Synced capabilities: Enabled: Sign In with Apple`,
       which is EAS turning it on for the first time. It also
       regenerated the profile, which the capability change
       invalidated. Two things worth keeping from that:

       - **EAS does not sync capabilities during a `--non-interactive`
         build.** It prints "All credentials are ready" and builds
         against the stale profile. The sync happens in
         `credentials:configure-build`, which needs an Apple login —
         so the first build after any entitlement change is the one
         that cannot be fully automated.
       - A configuration fact nobody has watched a machine confirm is
         a claim, not a fact. This one sat in the spec for two days.
    2. **Supabase -> Authentication -> Providers -> Apple:** enable, and
       add **`app.keybudget`** to Client IDs. Nothing else. If anyone
       ever tests this in Expo Go, `host.exp.Exponent` has to go in that
       list too — but it cannot be tested there, because the module is
       native.
    3. `npx expo install expo-apple-authentication` and add its config
       plugin, which is what writes the entitlement into the build.
    4. Code, mirroring `lib/google.ts`:
       `AppleAuthentication.signInAsync({ requestedScopes: [FULL_NAME,
       EMAIL] })`, then `signInWithIdToken({ provider: "apple", token:
       credential.identityToken })`. **No nonce** — Supabase's native
       Expo example does not generate one, same as Google.
    5. **Use `AppleAuthenticationButton` from that package, not a
       hand-drawn button.** Apple's guidelines govern the mark, the
       wording and the corner radius, and a custom one is a rejection
       risk for no gain.
    6. Gate it on `AppleAuthentication.isAvailableAsync()` rather than
       on the execution environment, since that is the API's own answer
       and it is iOS-version-dependent as well as build-dependent.

    **The one behavior that surprises people:** Apple returns the user's
    name and email **only on the very first authorization**. Every later
    sign-in returns null for both. Anything that wants a display name
    has to capture it the first time or never get it. This app shows no
    display name today, so it costs nothing now and would cost a
    migration later.

    **4.8 ties this to Google:** Google is wired and working on the
    phone, and it must not reach the App Store before this does.

    **A SECOND CORRECTION, and this one restores the key.** "No Services
    ID, no signing key" is right for SIGNING IN and wrong for DELETING.
    Apple requires an app offering Sign in with Apple to **revoke the
    user's Apple tokens when the account is deleted** — and the
    revocation endpoint is authenticated with a client secret JWT
    signed by the `.p8` key, so it needs the key, the Team ID and the
    Key ID after all. The native sign-in flow needs none of that; the
    deletion flow does.

    What that means in this app, where deletion is already built and
    already verified end to end:

    - `signInAsync` returns an `authorizationCode` that **expires in
      five minutes and can be used once**. "Capture it at sign-in" is
      therefore not a plan — storing the code and exchanging it at
      deletion, possibly months later, exchanges nothing. It has to go
      to the server **immediately**, be exchanged there for an Apple
      refresh token, and the REFRESH TOKEN is what gets stored and what
      is revoked later. The native flow never hands Supabase a provider
      refresh token on its own, so nothing captures any of this today.
    - The revoke call belongs with `purge_due_accounts()`, server-side,
      because it needs the signing key and a key in a client is not a
      key. That is an edge function with the `.p8` in its secrets.
    - It is **not** optional and it is **not** covered by the existing
      purge: deleting the `auth.users` row removes our record of the
      user and leaves Apple's grant standing.

    Sized honestly, this is the largest remaining piece of the Apple
    work — bigger than sign-in itself — and it only exists if Sign in
    with Apple ships. Its own item, not a line in the sign-in one.

15. **Full setup on the phone, at web parity — DECIDED 2026-10-11,
    PLANNED, NOT STARTED. Lands before App Store submission.** The
    reasoning is not mine and is worth keeping in his words: most App
    Store users will never touch the web, so the phone's setup cannot
    be the lesser version. That overrides the "signpost, not a wizard"
    call made earlier the same day, and it should — that call was
    about avoiding DRIFT, and drift is avoidable without crippling the
    phone.

    **The answer to drift is to share the logic, not the screens.**

    **Phase 1 — DONE 2026-10-12.** `src/engine/setup.ts` holds
    `applySetup(state, answers, today)`, pure, and `App.jsx`'s
    `completeOnboarding` is now four lines that call it. `today` is a
    parameter rather than a `todayISO()` call so the harness can pin
    it. 29 checks in `tests/setup.test.mjs` — the first time this logic
    has been reachable by a test at all, which is half the point of the
    move. They cover each of the three decisions, the forecast actually
    running afterward, and the junk-anchor cases. One assertion found a
    mistake in the test rather than the code: `computeLedger` returns
    `{ rows, endingBalance }`, not an array.

    **Phase 1 — extract what setup CREATES (half a day).** The web's
    wizard is 460 lines of questions over about fifty lines of real
    logic, and that logic lives in `completeOnboarding` inside
    `App.jsx` — a React component. It encodes decisions a second
    implementation would get wrong by omission:

    - a wizard row named "Savings" must REUSE the seeded category of
      that name rather than making a second one, but only when nothing
      is logged against it, because reusing one that has history means
      writing into somebody's real data on a name collision;
    - debt is created with a balance and NO terms, deliberately, because
      asking for principal, APR and a start date during setup is where
      people give up;
    - the accounts step runs last so that someone who quits before it
      still leaves with a working forecast.

    So: move it to `src/engine/setup.ts` as a pure
    `applySetup(state, answers) -> state`. Web calls it, phone calls
    it, and "one definition of what setup creates" is a fact about the
    code rather than a promise. Behavior parity is provable rather
    than hoped for: the golden harness already round-trips normalize
    over real fixtures, and this is a move, so the output must be
    byte-identical.

    **Phase 2 — DONE 2026-10-13.** `mobile/components/Setup.tsx`, six
    steps, same questions and same order as the web. It was built in
    two commits because the first one had nothing to do with the
    phone:

    - `src/content/setup.ts` now holds every string, the way
      `about.ts` and `tour.ts` already hold theirs, and
      `src/engine/setup.ts` gained the other half of the shared
      definition — `paycheckRule`, `rentRule`, `billRules`,
      `groceryRule`, `balanceAnswer`, `blankAccountRows`,
      `startedAccountRows`, `incompleteAccountRows`,
      `collectAccounts`. The WEB CALLS ALL OF IT, so this is a move,
      not a second implementation. 87 checks in
      `tests/setup.test.mjs`, up from 29.
    - Each builder returns `null` for "nothing to add", which is what
      makes a client's Continue and its Skip differ by one line.
      "Skip discards what was typed" is therefore true on both
      clients without either having to remember it.

    **What the phone has that the web does not: Back.** A 390pt screen
    shows one question at a time, so a typo two steps ago is
    unreachable without it — which is why the phone holds the whole
    draft at once instead of committing step by step, and why
    collected rules are keyed BY STEP. A list would have added a
    second paycheck to anyone who walked back and forward, and there
    is a test that does exactly that.

    **The two steps that gate, for opposite reasons.** The balance step
    has no Skip at all and says why on screen; zero is an answer and an
    empty field is not. The accounts step can be empty but not
    half-filled — an amount with no name blocks Finish and names the
    missing half, which is the bug a real user found.

    40 checks in `tests/mobile-setup.test.mjs` (in `npm test` and in the
    mutation runner's `NODE_SUITES`), 8 renderer tests in
    `mobile/__tests__/setupflow.test.tsx`, 4 more in `chrome.test.tsx`.

    **Phase 3 — DONE 2026-10-13, as recommended.** A new account gets
    the flow; Skip lands on the three-step guide, which already
    computes exactly what is outstanding and is therefore the resume
    state for free. Finishing every step leaves the guide with nothing
    to say, so it hides itself.

    Who is met with it, from `mobile/lib/setup.ts`:

    - `settings.hasSeenOnboarding` is ACCOUNT data, so setup done on
      the WEB counts on the phone. It is the web's own gate and it
      already means "completed or skipped".
    - `isNewAccount` as well, for an account predating the flag.
      Asking a two-year user to set up their budget would be worse
      than not asking a new one.
    - a per-device `setupDismissed` pref, for the offline case: Skip
      writes the account flag, and a write that cannot land must not
      leave somebody stuck in a wizard they already closed.

    Finishing is ONE commit — `markSetupSeen(applySetup(state, answers))`
    — so a half-applied setup is not a state this app can be in, and
    the tour opens afterward exactly as it does on the web. Settings
    gained a "Set up your budget" row, matching the web's header
    button, for someone who skipped or who wiped their data.

    **The three things to settle first, all settled:**

    - Quick Entry: not built on the phone (ranked item 10), so the
      paycheck note is a `{web, mobile}` pair in `src/content/setup.ts`
      and the phone's version names `+ Add` on the Ledger. It is the
      only platform variant in the file.
    - The strings are in `src/content/`, so the voice pass touches one
      file rather than two. `Onboarding.jsx`'s "Draft copy — expected
      to be edited" banner went with them.
    - Loan TERMS stay out of setup on both clients. Not reversed on the
      bigger screen: the accounts step still asks for a name and what
      is owed now, and the Dashboard card still prompts for the rate.

16. **Native tabs — BUILT 2026-10-13.** `app/(tabs)/_layout.tsx` is
    `NativeTabs` from `expo-router/unstable-native-tabs`, with
    `ThemeProvider value={DarkTheme}` at the root. Verified as far as
    it can be here: `expo export --platform ios` bundles, and swapping
    in the SDK 58 import path fails to resolve, so the bundle is a
    real check rather than a ritual.

    Two things the plan below did not anticipate:

    - **The per-tab header is gone.** expo-router's JS `Tabs` drew one
      with the screen's title; native tabs do not, and giving them one
      means a `Stack` inside every tab. The bar already names the tab
      you are on, so the header was saying it twice and charging 44
      points for it. Chrome owns the top of the screen anyway — the
      safe-area inset, the anchor strip, the settings button — so
      nothing moved under the notch.
    - **The fill variants are not uniform, and the SF catalog is why.**
      `tablecells`/`tablecells.fill` and `chart.bar`/`chart.bar.fill`
      are true pairs. `list.bullet` and `chart.line.uptrend.xyaxis`
      have no `.fill`; the nearest candidates add a rectangle and a
      circle, which reads as a different icon rather than a selected
      one. Those two are marked by the tint alone, which is iOS's own
      default. Worth overruling if it looks wrong on the device — it
      cannot be judged from here.

    Dashboard's icon is `chart.line.uptrend.xyaxis`, resolving the one
    the plan said was worth arguing about: the pie was removed from
    this app, so a pie icon for the tab that no longer has one would
    be a small lie.

    *The plan, which is still the reference for the API:*

16. **Native tabs — the ThemeProvider question is SETTLED, 2026-10-12,
    from Expo's own page rather than from memory.** Decided to build;
    scheduled after the setup flow.

    - **The import path is `expo-router/unstable-native-tabs` on this
      SDK.** The stable `expo-router/native-tabs` is SDK 58 and later;
      54 through 57 use the unstable path. Getting this wrong is a
      module-not-found, not a subtle bug, but it is the first thing to
      get right.
    - **`ThemeProvider` is a recommendation, not a requirement, and the
      reason is narrow:** the default theme has a white background, so
      switching tabs on iOS 26 flashes white. For a dark-only app the
      fix is `DarkTheme`, and on SDK 56+ `ThemeProvider` comes from
      `expo-router` itself. So: wrap the root, one import, no
      architectural change. The spec previously implied something
      larger.
    - **Selected tint** is `tintColor` on `NativeTabs`. Expo recommends
      `DynamicColorIOS` so it adapts between light and dark; this app
      is dark only, so a flat brass is correct and the wrapper is not
      needed.
    - **Liquid Glass is automatic on iOS 26** and the background props
      (`backgroundColor`, `blurEffect`, `shadowColor`) only affect iOS
      18 and earlier. There is no callback for the glass recoloring
      itself against content, so icon colors want `PlatformColor` or
      `DynamicColorIOS` if this ever stops being dark-only.
    - **Expo Go: the page does not say.** The only stated build
      requirement is `getImageSourceSync` for vector icons, which the
      SF Symbols path does not use, so native tabs with `sf` icons
      plausibly render in Expo Go. Unverified — and worth verifying by
      trying rather than by reasoning, which is the standing rule here.
    - **Nothing can be SEEN until the OS catches up.** Liquid Glass is
      iOS 26 and the installed simulators are iOS 17, so the first
      honest look at this is after the macOS and Xcode updates.
    - **Proposed SF Symbols**, one per tab, default and selected:
      Ledger `list.bullet` / `list.bullet.indent`; Dashboard
      `chart.pie` / `chart.pie.fill` — or `circle.circle` to echo the
      current ◎; Budget `tablecells` / `tablecells.fill`; Spending
      `chart.bar` / `chart.bar.fill`. Dashboard is the one worth
      arguing about: the pie was removed from the app, and a pie icon
      for the tab that no longer has one is a small lie.

18. **EAS Update (over-the-air JS) — DONE 2026-10-13, and the runtime
    version is PROVEN rather than configured and hoped for.**

    `app.json` now carries `runtimeVersion: { policy: "fingerprint" }`
    and the update URL; `eas.json` puts `simulator` and `preview` on
    the `preview` channel and `production` on `production`.

    **The gate was tested by moving things and looking**, because
    "a native change bumps it" is the entire safety property and a
    policy name is not evidence:

    | change | runtime version |
    |---|---|
    | baseline | `cf6120cc…` |
    | a line added to `components/HistoryList.tsx` | `cf6120cc…` — unmoved |
    | `ios.supportsTablet` flipped in `app.json` | `a435666a…` — moved |
    | reverted | `cf6120cc…` |

    So JS ships over the air to the builds it was written against, and
    a native change makes a runtime version that no installed build
    has — which means those builds are never offered it. That is the
    trap below, closed: an OTA update is JS running against a binary
    that may be older than it, and JS calling a native module the
    binary does not have crashes on launch, with no way to push a fix
    to a device that cannot start.

    Build 1.0.0 (2) does not contain `expo-updates`, so the first
    OTA-capable build is a new one. There is no way to add OTA over
    the air.

    **THE PUBLISH COMMAND IS A SCRIPT NOW, 2026-10-20:**

        cd mobile && node scripts/ota.mjs \
          --runtime 78c21cd1… --message "what changed"

    It refuses to publish unless the tree is clean, HEAD is pushed,
    and the fingerprint is the runtime named on the command line, and
    only then runs the real command with the flags below baked in.

    **THE CLEAN-TREE CHECK IS THE POINT OF IT.** An OTA is built from
    the WORKING TREE, not from a commit — so a publish with a dirty
    tree ships whatever happens to be on disk, and the commit hash
    printed beside the update is then a lie about what the update
    contains. Twice in a week an interrupted mutation run left a
    source file broken on disk (see §8); either one could have gone
    out with a green gate behind it. `--runtime` is required for the
    same kind of reason: an update published to the wrong runtime
    installs on nothing and reports success.

    *The command it runs, and the two things that bite:*

        cd mobile && npx eas-cli update \
          --channel production --environment production --platform ios \
          --message "..." --non-interactive

    - **`--platform ios` is not optional.** `eas update` defaults to
      exporting EVERY platform, and the web export fails outright:
      `expo-router`'s native-tabs has a web variant that imports
      `@radix-ui/react-tabs`, which is not installed and should not
      be. The app is iOS only. Without the flag the whole publish
      aborts after a full bundle.
    - **`--environment` is required in `--non-interactive`.** It picks
      which EAS environment's variables are baked in, and the CLI
      refuses to guess.

    **First update published 2026-10-14**: group
    `bc3f32ef-35cf-4b50-b6c5-5c3ebbd8dc15`, runtime version
    `cf6120cc…`, which is build 5's — the seven device-test fixes,
    none of them native.

    *The planning entry, kept for the lists of what can and cannot go
    this way:*

18. **EAS Update (over-the-air JS) — planned 2026-10-12, folds into
    the next native batch.** Build 1.0.0 (2) does not contain
    `expo-updates`, so the first OTA-capable build has to be a new one
    regardless; there is no way to add OTA over the air.

    **What can go OTA, once it is in:** anything that is only
    JavaScript, which is almost everything this project does — screens,
    copy, engine logic, validation, charts, the setup flow, the parity
    gaps, the voice pass. A JS change reaches an installed TestFlight
    build without App Review and without a new build.

    **What always needs a new build**, because it changes the binary:
    every native module (`expo-haptics`, `expo-apple-authentication`,
    `expo-updates` itself), native tabs (a native view), anything
    touching `app.json`'s native surface — the icon, the splash, the
    bundle identifier, URL schemes, entitlements, Info.plist keys — and
    an Expo SDK upgrade.

    **The trap worth writing down now:** an OTA update is JS shipped
    against a binary that may be older than it. Ship JS that calls a
    native module the installed build does not have and it crashes on
    launch, with no way to push a fix to a device that cannot start.
    `expo-updates` has a runtime version for exactly this, and it has
    to be set up so that a native change bumps it rather than being
    allowed to land OTA.

17. **Haptics — BUILT 2026-10-13, exactly to the list below.**
    `mobile/lib/haptics.ts` is five named feelings; success and
    failure live in `StateProvider.commit` so there is one place
    rather than twenty-three call sites, and the reorder arrows pass
    `"selection"` because a control you can press five times must not
    thump five times.

    **Three tests record the calls**, which is the only way to check
    the one thing in this app that leaves no trace on a screen: the
    warning lands BEFORE the alert, six typed digits produce one buzz
    rather than six, and one write is felt once however many screens
    it took. Removing the warning fails the first.

    Account deletion has no alert to precede — the confirmation is a
    field you type DELETE into — so the moment marked is the one where
    the button goes live. That case was not in the list and had to be
    decided.

    *The list, as agreed:*

17. **Haptics (`expo-haptics`) — planned 2026-10-12, after native
    tabs.** On outcomes, not touches. The rule that keeps it subtle is
    that a haptic answers a question the screen cannot answer fast
    enough: did that land?

    - **Success** — any balance logged (checking, savings, investment,
      loan), a transaction saved, a sign-in code accepted, setup
      finished. The balance one is deliberate reward: filling the
      Dashboard is the habit the whole app depends on.
    - **Warning** — immediately BEFORE a destructive confirm appears:
      delete a transaction, delete the account, wipe data. Before, not
      after, so it is a hand on the arm rather than a commiseration.
    - **Error** — a save that did not land, a wrong code.
    - **Selection** — tab switch, and one tick per point while
      scrubbing a chart.

    **Three more worth adding, all the same shape.** A pull-to-refresh
    that actually fetched (light, on completion — the one case where
    nothing visibly changes when the data was already current); the
    scope sheet opening on a ledger row, since that is a modal
    appearing under your thumb; and reaching either END of a chart
    scrub, which is how a slider tells you it has stopped without you
    looking.

    **Two to leave alone.** Every keystroke in the code field — the
    system keyboard already does that and doubling it feels broken —
    and the auto-submit on the sixth digit, which is immediately
    followed by the success tick and would read as a stutter.

    **One rule worth writing down:** haptics are silent for a user with
    them switched off, so nothing may be ONLY a haptic. Every one of
    these has to sit beside a visible change.

Not built, and not yet decided either way:

**Deliberate differences, decided 2026-10-13 and revisitable.**

- **The Budget is READ-ONLY on the phone.** The grid is two scrollers —
  a pinned label column beside a horizontal run of months — so a finger
  crossing it constantly starts gestures on row labels. An accidental
  hit opened an editor over a RULE, and one mistaken save there changes
  every month the rule generates: the most expensive accident available
  in this app. Reported from the phone after exactly that. The web keeps
  the tap, correctly, because a mouse does not scroll by touching what
  it points at. All editing goes through the Ledger, where a row is one
  dated occurrence and the scope sheet makes you say what you meant.
  The screen says so rather than going quiet: "A view of the plan. Edit
  anything on the Ledger." A read-only screen that does not admit it is
  how someone taps twice and concludes the app is broken.
- **The Ledger's "Cumulative columns" picker stays off the phone.** A
  column picker at 390pt is a design problem rather than a port, and
  the Budget already carries cumulative net. Revisitable.
- **Multi-select delete stays web-only.** A laptop gesture; the phone's
  per-row confirm is the safer answer to the same question.

Deliberately NOT ported: drag-to-reorder (HTML5 drag never fires from
touch, and the web already disables it on phones), and the Budget's
pinned-column grid, which is already reshaped to one card per month.


Later, in rough order:

0. **Two deferred copy items, both noticed 2026-10-03 and both left
   alone on purpose.** (a) The guided tour's Spending stop does not
   explain the tab — it names it. Spending is the hardest of the four to
   describe, because the thing it does (compare a logged actual against
   a rule's amount without ever changing the forecast) is the whole of
   principle 1 in one sentence. (b) The empty history caption, "One
   point so far (Oct 3). This is where you stand. Log it again next
   month and this becomes a line.", reads as three short sentences
   fighting each other. Neither is a bug; both want writing rather than
   coding, which is why they are not fixed in passing.
1. **The mobile backlog above, item 1** — no account created through
   this app can sign in on the phone, because the web never sets a
   password and the phone accepts nothing else. That is the top
   blocker, above account deletion, now that transaction editing and
   the Settings screen are both built. Custom SMTP gates every fix for
   it.
2. ~~**Verify the pg_cron purge actually ran.**~~ **CLOSED 2026-10-11.
   PASSED, end to end, on a real account.** It was the oldest honest
   worry in this document — a deletion feature nobody has watched
   execute is a claim, not a feature, and this one was a claim for nine
   days while the app told users their data would be destroyed in seven.

   What was done, in order: a throwaway account
   (`ethanrkey23+kbtest@gmail.com`) created on the web by magic link and
   taken through the setup wizard; signed into on the phone with an
   emailed code; deleted from mobile Settings, which returned "deletion
   scheduled"; `purge_after` backdated to 2026-10-11 00:14 UTC and
   confirmed in `account_deletions`; then the 03:17 UTC run watched.

   What it proved, measured after the run against a baseline of 9 rows:

   - `auth.users` for `242a171d-db90-4d30-bc57-85b8f82dde64` — **0**.
   - `budget_entities` under that id — **0**, down from 9. **The cascade
     is the half that had never been exercised**, and it is the half
     that matters: a purge reports `succeeded` whether it destroyed an
     account or found nothing due, so six clean nights had proved only
     that the schedule exists.
   - `account_deletions` for that id — **0**. The request row goes with
     the user, so a purged account leaves nothing behind anywhere.

   It also happened to be the first real press of the mobile Settings
   screen and of in-app deletion, both of which had shipped untapped.
   They worked; Settings still wants a polish pass, which is its own
   item.

   **What it did NOT prove, and should be said plainly:** the seven-day
   wait, because the date was backdated, and the cancel path, because
   nothing was canceled. Neither is load-bearing in the way the cascade
   was — a delay that fires early is a scheduling bug, not a data-loss
   bug — but neither has been watched either.
3. **`storage.js` under `// @ts-check`** — measured at 25 implicit-any
   complaints under `strict`, so a contained afternoon rather than a
   rewrite, and it is the file that touches the typed engine most.
   `App.jsx` stays out; the runtime enum guard covers it instead.
4. **The nine audit findings** from 2026-09-24 remain parked, minus the
   two that mark-paid's deletion closed (#1 and #6).
5. ~~**Light-mode pie shades** run close to navy at the fourth step.~~
   **CLOSED 2026-10-06, superseded.** There are no role shades: the pie is
   a four-step brass ramp, gated on adjacent ΔE2000 and on monotonic
   lightness. Nothing in it can run near navy.
6. **Copy pass, in the author's voice, across web and mobile.** The
   words have accreted over weeks of sessions and were written by me,
   not by him. Before publish.
7. **Capability parity audit: enumerate, do not fix.** Does the phone do
   everything the web does, everywhere we want it to? The answer today
   is no and the list is not written down — which is exactly how the
   date picker went unreported twice and the chart-scrub fix went
   missing from a batch. Produce the list; decide what is deliberate
   (import, first-run setup) and what is a gap. Before publish.
8. **Count orphans live on the WEB, then one press everywhere.** The
   phone's editor counts the dated amounts a schedule change would orphan
   as you type, shows the number beside the button, and saves on one
   press — the warning has already been read. The web needs two presses
   ("Save", then "Save anyway") only because it does not learn the count
   until submit. That is a limitation, not a decision: move the count to
   render time and the second press goes away. Small, and it ends a
   difference between the clients that nobody chose.
9. **Tombstone retention / purge job.** 90 days is documented but no
   purge is scheduled; the rows accumulate. Read-only offline means the
   window only has to outlive online devices refetching, so this is
   housekeeping, not correctness.
10. ~~**The Ledger prints saving and debt amounts in red, the Budget does
   not.**~~ **CLOSED 2026-10-08, as intended behavior.** Unified on
   2026-10-06, reverted on the Ledger side two days later after using it:
   the tabs ask different questions and the difference in treatment
   follows from that. Recorded as a decision rather than an inconsistency.
11. ~~**Color customization / role hue schemes.**~~ **RETIRED 2026-10-06,
   moot.** The question was whether per-category recolor should return or
   whether the user should pick each ROLE's hue. Neither survives the
   rework: roles no longer have hues to pick. What is left to customize is
   one brass ramp and five decorative card colors, and a scheme picker for
   decoration is a settings screen that buys nothing. Worth keeping from
   that entry, because it turned out to be the right instinct pointing at
   the wrong fix: the complaint read as "wrong hue" and was actually "this
   tab is unreadable", and the answer was fewer colors rather than
   different ones.

12. **Retired palette machinery still exported from the engine.**
   `CATEGORY_PALETTE`, `paletteColor` and the `PaletteIndex` type survive
   in `model.ts`/`types.ts` with no renderer left to use them —
   `ColorSwatches` was the last one and is gone. Deleting them reaches
   `ProjectedEvent.color` and the golden fixtures, so it is a small
   migration rather than a delete, and it is not worth doing at the end
   of a day. They are inert in the meantime: nothing reads them.

Further out:
- iOS client: **`mobile/` exists as of 2026-10-02** — Expo SDK 57 /
  RN 0.86 / expo-router, reusing `src/engine` verbatim rather than
  reimplementing the money math. Three lines of `metro.config.js` do it:
  `watchFolders` (Metro only watches its own project root, so a file above
  it is invisible), `nodeModulesPaths` + `disableHierarchicalLookup`
  (resolve every package from `mobile/node_modules` and never the web
  app's — two copies of React in one bundle is the classic failure), and
  the explicit `.ts` specifiers the engine already uses. Verified by
  bundling: 1181 modules, and engine string literals ("Fixed bills",
  "Uncategorized") are present in the output, so the engine is genuinely
  linked rather than silently dropped. The engine's purity is what makes
  this config rather than a build step.

  **Feature parity pass, 2026-10-02.** Ledger with the List/Calendar
  toggle and the Planned spending panel (pie/bar, Other expansion);
  Dashboard with a collapsible hero, per-card history charts, Show
  history, logged balances, contribution totals and loan progress; Budget
  as the real monthly grid with a pinned category column. Four things were
  reshaped on purpose, and none of them is a cut feature:

  - **The pinned column is PARALLEL COLUMNS, not a sticky cell.** RN has no
    `position: sticky`. An outer vertical scroller holds the fixed label
    column beside a horizontal scroller of months: only the right side
    moves sideways, so there is no scroll syncing and no jitter. The cost
    is that both halves must agree on row height, so `ROW_H` is a constant
    and lives in exactly one place — table layout gave the web that for
    free, and getting it wrong drifts labels out of line with their
    numbers.

    **The month row is frozen too (2026-11-07, the owner's call; phone
    only, see the Budget entry in section 4).** It is the outer
    scroller's sticky header (`stickyHeaderIndices={[1]}`; the hint above
    it scrolls away). It stays at the top, under the checking pill, while
    the rows scroll up under it. It lives outside the horizontal scroller,
    so it does need syncing. The body's `onScroll` drives one
    `Animated.Value` on the NATIVE driver, and the month labels are
    translated by minus it, so they move in the same frame as the columns.
    MONTH, the corner, moves in neither direction. Tests:
    `mobile/__tests__/budget.test.tsx` checks:
    - the row is the sticky child, opaque, and holds MONTH and every
      month label, with none of them left in the body;
    - a sideways scroll of 216 moves the labels by -216, and back to 0
      returns them.

    jest does not run the native driver, so that one test runs the same
    event on the JS driver, and asserts that the app asks for the native
    one. Both tests fail on the old screen.

    **OTA 28 SHIPPED IT BROKEN, and the cause is a rule worth knowing:
    the sticky child must carry no style.** On iOS,
    `ScrollViewStickyHeader` moves the sticky child's style onto its
    own wrapper and gives the child `{ flex: 1 }` instead (see its
    source: "We transfer the child style to the wrapper"). OTA 28
    styled the sticky child as the row, so on the phone the row became
    a column:
    - MONTH sat alone on the first line, with its rule under it;
    - the month labels sat on a second line, starting at the left edge,
      one column left of their numbers.

    jest's ScrollView doesn't do the transfer, and neither does
    react-native-web, so no test saw it. Now the sticky child is a bare
    `<View>`, and the row (`budget-head-row`) is inside it. The test
    asserts the sticky child has no style, and that fails on OTA 28.

    **Checked by rendering, before OTA 29.** A Vite harness (not in the
    repo) renders the Budget screen alone through react-native-web at
    375pt, with fixture data and a `ScrollView` shim that does iOS's
    style transfer. Under the shim, OTA 28 reproduced the owner's
    report. The fix matched the pre-OTA-28 screen to the pixel at the
    start and fully scrolled right: MONTH at x=20, each label's left
    edge on its column's. Scrolled down, the row stayed at the top. The
    rightmost column is cut by the screen edge until you swipe, exactly
    as it was before. Not checked on a device.

    **The months' scroll indicator is ours (2026-11-08, the owner's
    report).** Scrolled fully right, iOS's own horizontal indicator
    stopped short of the screen's right edge. UIKit draws it inside the
    scroller, inset from the ends, and how far is not a prop. The
    simulator would not start that day, so this was not measured. The
    native indicators are now off on the months scroller, and a 3pt bar
    is drawn in their place, at the bottom of the CUMULATIVE NET row:
    - the track runs from the name column's edge (x=162 on a 375pt
      phone) to the screen's edge, with no inset;
    - the bar is the visible share of the months, never under 36pt;
    - it is moved by the same native `scrollX` as the header, clamped so
      a bounce can't carry it off the screen;
    - like the native one, it shows on a drag or momentum scroll and
      fades 500ms after.

    `budget.test.tsx` checks that the native indicators are off, the
    track is 162 to 0, the bar starts at 0, and it ends exactly at the
    frame's right edge when fully scrolled and during a bounce. That test
    fails on OTA 29. The harness render measured the bar at 162–221pt at
    the start and 315.9–375pt fully right, on a 375pt screen.
  - **Charts are hand-rolled on `react-native-svg`**, not a chart library.
    The shapes are a donut, a sparkline and a horizontal bar;
    victory-native XL wants Skia and a lot of surface area, gifted-charts
    has layout opinions that fight a dense dark design, and three svg
    primitives is less code than configuring either. Works in Expo Go with
    no native build.
  - **The calendar pages ONE MONTH at a time** with ‹ › rather than
    scrolling continuously, and the day detail is a panel under the grid
    rather than a popover. A phone is narrow and tall; popovers on touch
    need dismiss affordances and cover what you tapped.
  - **`spendingSliceColor` moved into `engine/model.ts`.** Two clients
    render that chart now, and a tint ramp reimplemented per client is a
    drift waiting to happen — the web and the phone would slowly disagree
    about what color a slice is. The web imports it from there now.

  Kept verbatim because they are rules, not layout: every slice carries its
  label inline, item slices carry their parent's name, the pie never
  re-shapes (Other expands in the legend only) while the bar expands rows
  in place, and the day detail names the category in words. (Two of these
  were superseded on 2026-10-17: the calendar's dots became one neutral
  marker, and the running balance stopped being list-only — it is the
  cell.)

  **Read-only, deliberately** — *as of 2026-10-02, when this was written.
  No longer true: the phone has had a real write path since 2026-10-08.
  Kept as the record of why it shipped read-only first.* The per-entity
  write path with its version guards is real work, and shipping it the
  same night production data moved would risk the phone writing bad rows
  to answer a question — "does this feel like an app" — that writing does
  not help answer. Email+password auth only: Google OAuth needs a
  redirect that survives the Expo Go sandbox, and the magic-link fallback
  is down behind the broken confirmation email. *That last clause was
  wrong within a day — Resend has been delivering since 2026-10-03 — and
  it is the third copy of the same stale claim found on 2026-10-09. The
  live version of this question is mobile backlog item 1.* `mobile/tsconfig.json` sets
  `allowImportingTsExtensions` and includes `../src/engine`; the root
  ESLint ignores `mobile` because it is a separate project whose Metro
  config is legitimately CommonJS. **Metro resolves the explicit `.ts`
  specifiers** this codebase uses — verified 2026-09-25 by bundling a
  `.js → .jsx → .ts → .ts` chain through Metro 0.87 (it executed correctly)
  and by resolving those specifiers through `@expo/metro-config` 57's own
  resolver. **Re-check the Node support matrix when this work starts:** the
  repo requires Node >= 24 for the harness's type stripping, and Expo/Metro
  keep their own supported-Node range that may not yet include it. Protecting that reuse is why the engine has
  no React, no network and no DOM in it, and why it is the part being typed.
- Live multi-device sync (Supabase Realtime). Today staleness is *safe and
  self-correcting* — a stale device can't overwrite, and refocusing fixes it —
  but two tabs open side by side still don't update each other live.
- Goal-based savings (target → per-paycheck contribution).
- Tie one-offs to a recurring item by name.
- Small fixes: favicon, leading-zero in numeric inputs.
- Multi-account model (payment method per transaction, credit cards with
  limits, full initial setup wizard) — the account list is already shaped
  for it; this is the one deliberate architectural step still ahead.
- Bank linking (Plaid-style) — much later. **Shaped 2026-10-12 as a
  future IDEA, explicitly not planned and not in v1.** Worth writing
  down because the shape is unusually good and would be easy to get
  wrong later: **the primary checking account ONLY**, where the bank's
  available balance and its date become the verified-balance snapshot
  automatically. That is the whole integration. It fits principle 1
  exactly as written — reality still enters the forecast at one point,
  the verified balance and its as-of date — so nothing else in the app
  changes, which is the opposite of how bank linking usually arrives.

  Open questions for whenever it is picked up: aggregator cost per
  connected account; Plaid production approval, which is a review with
  its own timeline; the privacy policy, which would have to change
  because a third party would hold read access to an account; and the
  fact that "available balance" at some banks is inflated by overdraft
  room, which would silently anchor the forecast above reality.

  **Not to be mentioned in the App Store listing or anywhere in the
  app.** Listing a feature that does not exist is a review problem and
  a trust problem.
- ~~iOS client sharing `src/engine`.~~ **DONE 2026-10-02**, and the phone
  has had a write path since 2026-10-08. What is left of it is the
  mobile backlog above, not this line.

### Capability parity audit (2026-10-12)

*Later* item 7, run. **Enumerate, do not fix** — nothing here is built
until it is picked.

**How it was built, because the method is the trustworthy part.** Not
from this document, which has been wrong about capability twice in a
week. Every exported mutator in `engine/mutate.ts` was cross-referenced
against both clients' call sites mechanically, and the UI-only
capabilities (views, pickers, filters, pages) were read off the web's
component tree. Thirty mutators, four tabs, fifteen web components.

Marked **PRESENT**, **MISSING**, or **WEB-ONLY** where the absence is a
decision already made and recorded.

#### Writes — from the mutator cross-reference

| Capability | Engine call | Phone |
|---|---|---|
| Add / edit / delete a transaction | `upsertItem`, `deleteItem` | PRESENT |
| Edit one occurrence; reset it | `setOverride`, `clearOverride` | PRESENT |
| Orphan count before a schedule change | `orphanedOverrideDates` | PRESENT |
| Log / edit / delete a checking balance | `updateAccountBalance`, `updateAccountSnapshot`, `deleteAccountSnapshot` | PRESENT |
| Log / edit / delete a category balance | `addBalanceSnapshot`, `updateBalanceSnapshot`, `deleteBalanceSnapshot` | PRESENT |
| Log a contribution | `addContribution` | PRESENT |
| **Edit or delete a contribution** | `updateContribution`, `deleteContribution` | **MISSING** |
| Log / clear a monthly actual | `setMonthlyActual`, `deleteMonthlyActual` | PRESENT |
| Add / rename / delete / reorder an account | `addCategory`, `updateCategory`, `deleteCategory`, `moveCategory` | PRESENT (2026-10-12) |
| Set up a loan or an asset | `setupLoan`, `setupAsset` | PRESENT (2026-10-12) |
| Wipe data | `wipeToNewAccount` | PRESENT |
| **Multi-select delete** | `deleteItems` | **MISSING** |
| Reorder rows by hand | `reorderList`, `swapOrder` | WEB-ONLY |
| Reorder the tabs | `moveTab` | WEB-ONLY |

#### Reads and surfaces

| Capability | Phone |
|---|---|
| Ledger list, running balance, month headers | PRESENT |
| Calendar view of the same transactions | PRESENT |
| **Ledger "Cumulative columns" picker** | **MISSING** |
| Budget grid, monthly and cumulative net | PRESENT |
| Dashboard net position, asset and loan cards, history, charts | PRESENT |
| Spending tab, variance, untrack nudge, dead-month filter | PRESENT |
| **Account balance visible on every tab** (web's `AccountStrip`) | **PARTIAL** — Ledger and Dashboard only |
| Horizon control | PRESENT, different by design: a device-local date chip, not a synced slider |
| Export (Ledger CSV, Budget CSV, JSON backup) | PRESENT |
| About, and the guided tour inside it | PRESENT |
| Settings, account facts, sign-out, danger zone | PRESENT |
| In-app account deletion, with the 7-day window | PRESENT |
| New-account first-run guide | **PHONE-ONLY** |
| Sign in with an emailed code | **PHONE-ONLY** — the web has the link only (*Later* item 11) |
| Sign in with Google | PRESENT, device-verified 2026-10-12 |
| CSV import | WEB-ONLY |
| Quick entry | WEB-ONLY, decided 2026-10-12 |
| Light / dark theme toggle | WEB-ONLY — the phone is dark by decision |
| Full setup wizard | WEB-ONLY today; mobile item 15 is building it |
| Landing page, privacy page | WEB-ONLY by nature |

#### The four real gaps, with a view on each

1. ~~**Edit or delete a contribution.**~~ **BUILT 2026-10-13.** The phone logs one and cannot
   correct it. A mistyped contribution is then permanent on the device
   that made it, which is the shape of bug this project treats as
   serious — every other logged number here is correctable. The history
   list already has edit and delete for snapshots; this is the same
   affordance pointed at a different list. **Smallest and most clearly
   wrong. Recommended first.**
2. ~~**The Ledger's "Cumulative columns" picker.**~~ **SKIPPED
   2026-10-13**, recorded as a deliberate difference. On the web you can
   show a running total per tracked account beside the rows. On a 390pt
   screen a column picker is a real design question rather than a port,
   and the Budget already carries cumulative net. **Worth deciding, not
   assuming.**
3. ~~**Multi-select delete.**~~ **WEB-ONLY, confirmed 2026-10-13.** Web has checkboxes and a bulk delete. The
   phone deletes one at a time through the scope sheet. Honest
   assessment: this is a laptop gesture, and the phone's per-row
   confirm is arguably safer for the same job. **A candidate for
   WEB-ONLY rather than a gap, if that is the call.**
4. ~~**The balance on every tab.**~~ **BUILT 2026-10-13.** The web keeps the anchor visible
   everywhere because every number is built from it. The phone shows it
   on two tabs of four. **Cheap to fix, and it is the number the whole
   forecast rests on.**

#### Where the phone is ahead

Worth recording so parity is not read as one-directional: the emailed
code, which the web cannot do at all, and the first-run guide, which
the web does not need because its wizard is always one click away.

## 11. Decision log (why things are the way they are)

- **A SETUP STEP ARRIVES WITH THE KEYBOARD DOWN** (2026-12-22, the
  owner's request; iOS only, OTA 41, the web unchanged). The balance,
  paycheck, rent and groceries steps focused their amount field as they
  loaded (`autoFocus`), so the number pad came up over a question that
  had not been read. Now no field in `mobile/components/Setup.tsx`
  takes focus by itself (the `autoFocus` prop is gone from `Field` and
  `Money`), and the step-change effect that resets the scroll also
  calls `Keyboard.dismiss()`, on every step index and on reaching the
  Done screen, so a keyboard still up from the step before is put away
  rather than left to the unmounting field. The keyboard comes up only
  when a field is tapped; tapping one still scrolls it clear of the
  keyboard as before. Test: `setupflow.test.tsx`, "no step opens the
  keyboard by itself", walks every step, finds no text field with
  `autoFocus`, and sees the keyboard dismissed on each Continue and
  Skip. It fails with `autoFocus` put back on `Money`, and with the
  dismiss taken out. Not checked on a device.

- **A STEP STARTS AT ITS OWN TOP** (2026-10-19). Setup resets its
  scroll to 0 whenever the step changes — Continue, Skip and Back
  alike (`useEffect` on the step index in `mobile/components/Setup.tsx`,
  and a ref on the modal box in `src/components/Onboarding.jsx`).
  Reported from a phone: scroll down the bills step, tap Continue,
  and step 7 arrives still scrolled, its title and intro above the
  fold under the step counter — so the question the screen is asking
  is the one thing not on it. The scroll position belongs to the step
  that was scrolled, and nothing was handing it back.

  Not animated, because the content underneath has already been
  replaced and an animated scroll would slide the NEW step up past
  rows it never had. `window.current.offset` is reset beside it: the
  phone's `reveal` reads that ref to decide how far to scroll a
  focused field, and a stale offset sends the first field tapped on
  the new step to the wrong place.

  THE WEB HAD IT TOO and was fixed in the same commit, though only
  the phone was reported. Its wizard is a `max-h-[90vh]
  overflow-y-auto` modal, which is the same box with the same memory.

- **A FLOW THAT IS A SEQUENCE FEELS LIKE ONE** (2026-10-19). Setup
  and the tour are the only two places in this app where the same
  button is pressed four to seven times running, and the last press
  means something the others do not. Both now use the same
  three-way split: forward is `light`, Back is `selection` (the
  quietest tick there is, because going back undoes rather than
  does), and the tap that ends the sequence is bigger — `success`
  for setup's Finish, which ends seven questions, and `medium` for
  the tour's Done and setup's "Go to my budget", which only close
  something.

  `medium` IS A SIXTH WORD in `mobile/lib/haptics.ts`, which had
  five on purpose. The file's own rule is that a short vocabulary is
  what stops the next feature inventing a word for itself, so the
  reason is written next to it: with five words the only way to say
  "this ended the sequence" was `success`, the three-part
  notification, which is far too much for the Done button on a
  four-card tour.

  SKIP IS SILENT, on both. Continue is a step taken and Skip is a
  step declined, and a row of buttons that all feel the same stops
  telling you which one you hit.

  THE SETUP WRITE IS COMMITTED `"none"` (`Chrome.finishSetup`) — the
  only write in the app that is felt by the taps either side of it
  rather than by itself. Finish buzzes on press and "Go to my
  budget" buzzes on press; a third buzz when the write lands, half a
  second after the second, reads as the phone stuttering. A FAILED
  write still buzzes, because that one is news.

- **THE TAB BAR FLOATS OVER THE CONTENT, SO THE CONTENT HAS TO END
  ABOVE IT** (2026-10-19). `mobile/lib/tabInset.ts` exports
  `useTabScrollInset()`, and every one of the four tabs pads its
  scroll content with it. `NativeTabs` is a real
  `UITabBarController`; on iOS 26 its bar is Liquid Glass, which
  recolors itself against what scrolls underneath and therefore
  requires the content to pass underneath. That is right while
  scrolling and wrong at rest: at full scroll the last row stops under
  the bar and nothing can move it out. Reported on the Ledger's
  calendar, where what was stuck under the glass was the bottom edge
  of the selected-day card.

  THE NUMBER COMES FROM THE SCREEN, not from a table of phones.
  expo-router wraps each tab's content in its own `SafeAreaProvider`
  (`native-tabs/NativeTabsView.ios`), so `useSafeAreaInsets().bottom`
  INSIDE a tab is the bar plus the home indicator rather than the
  window's home indicator alone. `components/Chrome.tsx` sits outside
  the tabs host and so still reads the window, which is what its
  `insets.top` wants.

  ONE MECHANISM, DELIBERATELY. react-native-screens also tries to
  solve this: `RNSScrollViewHelper` finds the first scroll view in the
  first descendant chain of a tab screen and flips its
  `contentInsetAdjustmentBehavior` from `never` to `automatic`. It is
  turned off — `disableAutomaticContentInsets` on every trigger in
  `app/(tabs)/_layout.tsx` — because two mechanisms for one inset
  agree only by luck: a screen the finder reaches would get the space
  twice and a screen it misses would get it once, and no JavaScript
  can see which happened. Off, every tab is padded from one place and
  a test can read the number.

  The four hand-picked numbers this replaced were 40 (Spending), 36
  (Dashboard), 28 (Ledger), 28 (the calendar's own, nested, ScrollView)
  and nothing at all on the Budget — whose last row is CUMULATIVE NET.
  The calendar now adds none of its own: it is nested inside the
  Ledger's list, which is the surface that actually scrolls, and a
  second number there is the one nobody remembers to update.

  THE SHEETS ARE NOT AFFECTED and were checked: Settings, About,
  Categories, Export, Setup, the transaction form and the balance log
  all present inside a `Modal` (`NativeSheet` is `pageSheet`), which
  covers the tab bar, and all already clear the home indicator.

- **A BUDGET ROW IS AN ITEM, NOT A NAME** (2026-10-19). `expenseItems`
  and `otherInItems` are keyed by the item's id and carry `name` as a
  label; `computeBudgetLayout` returns `{ key, name }` rows; `swapOrder`
  and `reorderList` take ids; `BudgetEvent` carries `srcId`. The whole
  chain used to be the display name, and two items may legitimately
  share one — a $375 one-off "Discover Bill" and a $680 monthly
  "Discover Bill" became a single entry per month, listed once under
  ONE-OFF and once under FIXED, both rows reading that one entry. Each
  month printed the same figure twice while the totals stayed right,
  which is what made it read as a rendering fault. Reported from a
  phone; identical on the web, which shares the engine. The same change
  made the Spending mix's broken-out items sum per rule rather than per
  name, and `itemsByName` — which existed only so the web's Budget
  could guess which item a clicked row meant, and gave up when two
  shared a name — is deleted.
- **A fixed bill that varies is not called a fixed bill** (2026-10-19).
  `categoryLabelOf(category, { variable, plural }, trackerCategories)`
  in `model.ts` is the only place a category's display label is
  produced; `BudgetEvent.variable` carries the flag so a renderer never
  has to go back to the item. A bill the user has marked "this bill
  varies" reads "Variable bill" in the Ledger's spending mix, the
  ledger CSV's Category column, both calendars and the web's
  quick-entry list. Labeling only — same category, same section, same
  arithmetic. There were four copies of that mapping before this
  (CATEGORIES, the CSV exporter's, and one hard-coded object in each
  client's calendar), which is four places for the two clients to
  disagree.

  SINGULAR WHEREVER ONE ITEM SHOWS ITS CATEGORY (2026-10-19, same
  day, on the owner's call). The planned-spending rows shipped as
  "Groceries · Variable bills", and a plural beside a single row
  reads as a claim about a group it is not making. `plural: true`
  now has exactly one caller left: the whole-bucket slice in
  `describe()`, which is a group — and which no input can currently
  reach, because every bill and one-off bucket always breaks out
  into its items. The option is kept, not deleted, so the fallback
  cannot silently start calling a bucket by a row's name.
- **"As of" is a claim about a moment; a contribution happened ON a
  day** (2026-10-19). `DATE_LABEL` in `content/logBalance.ts`; the
  shared amount-and-date form takes it as a prop defaulting to "As of",
  and only the two contribution call sites pass "On". Balance logging —
  checking, and any tracked account — keeps "As of", because a reading
  is a statement that holds good as of a date.
- Categories are user-defined with a validated 8-color palette because the
  old fixed four clashed with income-green / bill-purple.
- Bills get no automatic color or bold; only a user-picked color
  distinguishes a row.
- The old editable "check-in bar" was replaced by a Confirm-gated modal
  because a half-typed number used to be live state.
- The Dashboard shows the *verified* checking balance, not the projected
  one — the Dashboard is reality, the Ledger is projection.
- Loans were split from loan payments (2026-09-13) because a loan exists
  whether or not you're paying on it, exactly like an asset category.
- The debt section's collapse is NOT a shared `<CollapsibleSection>` yet
  (2026-09-18). Assets keep their flat layout deliberately, so the pattern
  can be lived with on one section before it's generalized — one concrete
  implementation is easier to change or delete than a premature abstraction.
- Asset cards show what you logged and what you contributed — never a
  projection, and never a plan restyled as a fact. See the conventions above; the user's framing was that
  contributions-only is the honest stat.
- "Expected remaining vs. actual remaining" is never shown for a loan; it
  only scolds. Percent paid off is the motivating framing.
- **`CategoryRef` is `string`, and `CATEGORIES` is keyed by `string` — do not
  narrow either into a union.** An item's category may be one of the three
  fixed ids, a tracker category id, or the id of a category that has since
  been DELETED. Orphans are a supported state, not an error case: the engine
  keeps their direction ("out"), the Budget clusters them under
  Uncategorized, and EventForm renders them as "Uncategorized (deleted)". A
  union type would make the orphan unrepresentable and the first "fix" would
  be to coerce it to something — which is precisely the silent reassignment
  the orphan handling exists to prevent. `noUncheckedIndexedAccess` already
  gives the real safety here: a lookup miss is typed `undefined`, matching
  the `?? "out"` every caller uses.
- **Known gap: test fixtures can construct states production cannot.**
  `primaryAccount()` falls back to legacy `settings.checkInBalance/checkInDate`
  and can therefore return `balanceAsOf: undefined` — surfaced by typing it
  (2026-09-25). Every real load goes through `normalize()`, which guarantees
  an account, so this is unreachable in production; raw engine-test fixtures
  skip normalize and can hit it. Documented rather than coerced, because a
  default here would be a behavior change. The durable fix is a fixture helper
  that runs `normalize()`, which would also stop the harness asserting against
  shapes the app can never actually hold.
- A loan owed above its principal reports 0% rather than a clamped negative,
  and says why in plain numbers. The peak-based, never-backwards bar was a
  deliberate user choice (2026-09-13) over "fill against owed today", which
  would tick down in a month with no payment: it can overstate where you
  stand today, and that trade was made knowingly.
- **A dominance threshold for the spending chart was tried and removed**
  (2026-09-28, removed 2026-09-29). The first cut broke a bucket out into
  its transactions only when it passed 70% of the window's outflow, on the
  reasoning that the failure was the degenerate one-wedge-at-100% shape.
  That reasoning was wrong, and a future pass should not re-derive the
  threshold as a clever idea. The fixed buckets are not categories in the
  same sense as the others: `bill` is where uncategorized money lands by
  default, so grouping by it says nothing at ANY share — 62% of a real
  window was the biggest slice and the least informative one — not merely at
  100%. A threshold also makes the chart change shape as the horizon slider
  moves, which is a worse property than any grouping it could pick. The rule
  is now unconditional and needs no explanatory caption, because nothing is
  conditional to explain.
- **A logged balance is one number per date** (2026-10-02). `updateAccountBalance`
  and `addBalanceSnapshot` upsert by date: a second entry for a date already
  present corrects it in place, keeping the row's id, because "as of the
  28th the account held X" is a statement about that date and two answers
  are a contradiction, not two observations. Contributions deliberately do
  NOT work this way — two deposits on one day are two real events, and
  collapsing them would lose money.
- **A CSV import never touches the verified balance** (2026-10-02). It used
  to adopt the balance out of a Budget-grid CSV and stamp it onto the
  account's existing as-of date, because the file carries no date of its
  own. Round-tripping your own export therefore logged a snapshot identical
  to the one already there; that was the cause of the duplicate history
  found in real data, not the submit guard, which was tested and holds. An
  import brings in forecast items. The verified balance has exactly one
  entry point and it is the Update balance modal, where the user supplies
  the date.
- **Mark-a-bill-paid was deleted, not demoted** (2026-10-02). The checkbox
  zeroed a current-month bill's effect on the projection. It was a second
  mechanism doing a job one mechanism already does: a bill you have paid is
  inside the verified balance, and `buildEvents` already drops every event
  before `balanceAsOf`. It also carried two defects — it rendered only for
  the current month, and an override left on a past month could not be
  un-ticked because the checkbox was gone. Under principle 1 it is a flat
  violation: an observation ("I paid this") writing a forecast number.
  Display-only was considered and rejected; a flag nothing acts on is just
  a second place to maintain. Closes audit items #1 and #6.
- **Deleting a rule deletes its overrides** (2026-10-02) — the opposite of
  an orphaned transaction, which deliberately keeps its dead category id.
  The distinction is reachability, and a future pass should not "fix" this
  into a tombstone: an orphaned transaction is still visible in the Ledger
  and can be re-filed, while an override keyed by a `ruleId` that no longer
  exists can never be seen, edited or reached again. It is unreachable
  garbage, not a record.
- **Wipe Data leaves a genuine new account** (2026-10-02). It used to clear
  only items and monthly actuals, deliberately sparing logged balances on
  the grounds that they are real-world data you cannot get back. That was
  the wrong trade for an action called "wipe all data": `hasSeenOnboarding`
  survived with everything else, so a wiped account came back looking used,
  with no welcome wizard, which is not what anyone means by the word. It is
  now exactly `blankState()` — `wipeToNewAccount()` in `mutate.ts`, one
  tested definition — and the confirmation enumerates what goes, because
  understating a destructive action is the app lying. Export sits one click
  away in the same modal. The only first-run flag is `hasSeenOnboarding`;
  per-device prefs (theme, collapse states) are not account data and
  deliberately survive, and the legacy `budget-app-state-v1` import cannot
  resurrect wiped data because it only runs when no row exists at all.
- **`splitState` is lossless even though the anchor is derived**
  (2026-10-02). `assembleState` ignores the account entity's stored
  `balance`/`balanceAsOf` and reads the newest snapshot instead — so it
  would be tempting to stop writing them at all. Split keeps them anyway,
  and the reason is direction: **split is the write path.** Anything it
  drops is gone from the database and unrecoverable, while anything
  assemble ignores is merely unused and can be read again the moment that
  turns out to be wrong. An asymmetric risk gets the asymmetric answer —
  lossless going down, opinionated coming up.
  `anchorMatchesNewestSnapshot()` exists for the gap between the two: where
  a stored anchor disagrees with the newest snapshot, assemble will
  deliberately move it, and that is reported before a migration rather than
  discovered after one.
- **The Update balance copy warns before it explains** (2026-10-03). It used
  to describe the mechanism — "everything dated before that is already
  inside this number; the forecast builds forward from it" — which is true
  and says nothing about what it costs you. Setting an as-of date makes
  every earlier transaction drop out of the ledger, so a user with an
  unpaid bill dated before the cutoff watches it vanish from the forecast
  while still owing it. The warning is the point and the mechanics are
  secondary, so the warning goes first. Two things the copy has to keep
  exactly right: the cutoff is `balanceAsOf`, NOT today — a date set in the
  past drops everything before THAT — and `buildEvents` filters
  `e.date >= balanceAsOf`, so same-day transactions are kept and "before
  that date" is exact rather than approximate.
- **Settings is a list of SECTIONS, each behind Manage** (2026-10-05).
  This REVERSES the 2026-10-03 call that Account should be inline, and the
  reversal is worth keeping because the original reasoning was not wrong,
  it was aimed at the wrong thing. It argued about the CONTENT — three
  read-only facts behind a tap is navigation for nothing — and that is
  still true of those three facts in isolation. What it missed is the
  CONTAINER: Settings reads either as a short scannable list of sections or
  as one long scroll, and every section that prints itself inline makes the
  ones below it harder to find. Account is also the section that grows —
  changing an email, changing a password, sessions — so inline was a shape
  that only fit on the day it was measured.

  The pattern is the category manager's, exactly: its own modal, "← Back to
  Settings" top-left, "Done" top-right, and subscreens are SIBLINGS of
  Settings rather than children, so there is never a second scrim stacked
  over the first. The email stays on the Settings row itself, because that
  one fact IS what people open Settings to check — the subscreen is for the
  rest, and for what lands there next. `providers` comes from
  `app_metadata.providers` and deliberately does not try to tell a magic
  link from a password — they are one credential to the database, and
  claiming otherwise would be inventing a distinction.
- **An unanswered `assetKind` renders as `investment`** (2026-10-03), and
  the direction is the whole point. Both defaults look defensible until you
  notice which way the error falls: an investment gets no projected line,
  so defaulting to investment WITHHOLDS a projection on an unanswered
  account, while defaulting to savings DRAWS one over market-exposed value.
  Withholding is recoverable by answering; a fabricated forecast over a
  balance the market moves is the error the no-projected-line rule exists
  to prevent.

  Never inferred from the name. An HSA reads like savings and can be
  entirely in one stock, which makes it the most market-exposed thing
  someone owns rather than the least — **not interacting with an account is
  not the same as not being exposed by it**. Migration 12 therefore adds
  the field ABSENT and guesses nothing; a user stating their own answers is
  data entry, which is `scripts/set_asset_kinds.mjs`, deliberately not a
  migration (maintenance rule 6).
- **The setup wizard commits its own result** (2026-10-03). It used to
  hand `{ recurring, oneoffs, checkInBalance }` to `importCSV`, and that
  coupling broke it silently: when `importCSV` stopped adopting a balance
  on 2026-10-02 — correctly, because a CSV carries no verification date —
  the wizard lost its balance with it, and a new account's first ledger
  projected from zero. It survived because it only shows on a fresh
  account. The wizard is NOT an import: the user is sitting in front of
  the app typing the number, so today genuinely is the verification date
  and principle 1 holds, with both the balance and its date coming from
  them. The balance step also has no Skip and no disabled path to Finish,
  and `finishNow` re-reads the input rather than trusting that state has
  landed — this is the one value the entire forecast is built from.
- **About is the reference, the guided tour is the walkthrough**
  (2026-10-03). The old "Tutorial" was an explanation, which is valuable
  when you are confused and useless as a first experience: reading about
  four tabs is not being taken to them. So it is renamed About and sits in
  the header with the other read-and-leave controls, and `GuidedTour`
  fires once after the wizard, switching to each tab and saying what it is
  for while you look at it. Deliberately not a true spotlight with
  cut-outs and element measuring: that needs every target to expose a ref
  and breaks whenever a layout moves. Quick Setup left the action row for
  the same reason About did — the action row is what you DO with your
  data, and neither of those is that.
- **Chrome headless enforces a 500px minimum viewport**, whatever
  `--window-size` says. A "390px" screenshot from the verification harness
  is a 500px layout cropped to 390, so a card that looks clipped at phone
  width may be fine. Shoot at >= 500 and read the real width out of the
  page before believing a narrow-screen bug.
- **The wizard's last step is ONE screen, not three** (2026-10-03).
  Savings, investments and debt as three compact groups of name + amount.
  The obvious version takes the wizard from five questions to eight and
  people leave; someone with nothing to add passes this in a second. It
  sits AFTER the balance because everything before that is what a working
  Ledger needs and this only fills the Dashboard — a quitter still leaves
  with the forecast working, which is what makes the app worth reopening.

  **Debt is created without terms, deliberately.** Name and what you owe
  now is enough for the category, the card and the net position; asking
  for principal, APR and a start date per loan during setup is exactly
  where someone gives up. `isLoanConfigured` stays false and the card
  prompts for terms later, when there is something to point at.
  `assetKind` is NOT asked here either — one more concept at the worst
  moment, and the unanswered default already withholds a projection
  rather than inventing one.

  Who this is for, which decided the above: people with a paycheck, some
  bills, a couple of accounts and some debt, who want one place to see
  the whole picture. Not someone with land and property holdings — that
  is why manual entry works at all, because the dataset stays small
  enough to maintain.
- **Semantic families constrain hue BEFORE the gate optimizes lightness**
  (2026-10-03). The order of operations was wrong and produced a system
  its own designer could not read. Hues were picked without a semantic
  rule and the search was left to separate them, which put bills at 255°
  and savings at 215° — the same blue family for two opposites, an
  obligation leaving versus money you keep. Separable by measurement,
  wrong by meaning.

  Families now: **out** (bill, one-off, debt) warm, **keep** (savings,
  investment) cool, **in** (income) green, and gray for no category. Every
  same-family pair is a semantic SIBLING, so splitting them by lightness
  reinforces the meaning rather than fighting it. The gate enforces this
  first: cross-family roles must be >= 60° apart in hue, checked before any
  ΔE maths, so a future edit cannot quietly recreate two blues.

- **The mapping is stated, in three places.** A role system that never
  says what its colors mean is a private language only the code
  understands. Dashboard cards name the role beside the category
  ("Roth IRA · Investment"), About carries a legend of all seven, and the
  spending chart already labels every slice inline.

- **Budget: direction owns the amounts, role owns a dot** (2026-10-03).
  Role color used to override the red/green on every saving/debt cell,
  putting two color systems in the same text. The amounts are direction
  only. (The dot this entry originally moved the role onto is gone too —
  2026-10-06 — and the rule survives it: one signal per element, and on
  these cells the signal is direction.)
- **The extras step: both fields labeled, no row silently dropped**
  (2026-10-03). `collectAccounts` filtered on a non-empty NAME, so a row
  with an amount and a blank name vanished without a word. A real user hit
  exactly that: the name box had no label, only a placeholder, under a
  section heading that already said "Savings", so they typed the amount
  and reasonably assumed the row was named. Both fields now carry visible
  labels, a half-filled row is flagged in place, and Finish is disabled
  until every started row is complete. Inventing a name from the section
  heading was rejected: quietly creating a category the user never named
  is the same class of error as quietly dropping one.
- **The wizard reuses, then prunes, the seeded defaults** (2026-10-03). A
  new account is seeded with Savings / Investments / Debt
  (`defaultTrackerCategories`). A wizard row called "Savings" used to make
  a SECOND one, and the untouched remainder sat on the Dashboard looking
  like something the wizard had created — which is how it was read. Now a
  row reuses a same-named category that has nothing logged (never one
  that does: that would be writing into real history on a name
  collision), and any seeded default still empty at the end is deleted,
  gated on no snapshots, no tagged items and no contributions.
- **Verification has to drive the real surface AND the degenerate input.**
  The end-to-end check for this step filled both fields on every row and
  then ran a synthetic commit, so it proved the happy path through
  well-formed input and nothing else. It passed while the form was
  unusable. A harness that only ever supplies correct input is testing the
  code's arithmetic, not the product.
- **Saving and debt amounts in the Budget are NOT red** (2026-10-03).
  They render in the default text color while bills and one-offs stay
  red, and that asymmetry is deliberate rather than an oversight: money
  moved into savings or investments, or put against a loan, is not money
  you lost. It left checking, which the running balance already shows.
  Painting it the same red as a bill would say you are worse off for
  having saved. Do not "fix" this for consistency with other outflows.
- **A palette is described from its RENDERED output, never its inputs**
  (2026-10-03). OKLCH hue is not HSL hue and the two diverge badly: the
  palette documented as "bills gold, savings blue" rendered brown and
  navy, and debt specified at OKLCH 20° came out HSL 346° — lipstick,
  not red. The hues are now chosen by checking what each OKLCH value
  actually produces (at L .55: 30 → red, 58 → orange, 80 → amber,
  150 → green, 240 → blue, 300 → purple), and `ROLE_HUE` records the
  input while the swatch sheet is what any claim about appearance has to
  be read off.
- **Hue specified in one color space, described in another, is a trap**
  (2026-10-03). OKLCH hue and HSL hue are different numbers for the same
  wheel and they diverge hard: OKLCH 20° is HSL 346° (lipstick pink), not
  red. The palette was specified in OKLCH, described in ordinary color
  words, and shipped as brown-and-navy while its own documentation said
  gold-and-blue. `ROLE_HUE` records the OKLCH input because that is what
  the search optimizes; **every claim about what a color LOOKS like must
  be read off a rendered swatch**, never off the number. At L .55 the
  mapping is 30 → red, 58 → orange, 80 → amber, 150 → green, 240 → blue,
  300 → purple, and that table is in `palette.ts` so the next person does
  not have to rediscover it.
- **The write PLAN is shared; only the transport is per client**
  (2026-10-03, `engine/entityStore.ts`). `planWrite` decides which rows a
  save touches, which version guard each carries, and in what order —
  upserts before tombstones, caller aborts on the first refusal. Two
  clients write `budget_entities` now and the rules must not exist twice:
  web and phone disagreeing about write order is a data-loss bug that
  presents as "works on my laptop". Pure, so the ordering rule is a
  harness assertion rather than a comment in two files.
- **A tombstoned row still occupies the primary key** (2026-10-03), and
  missing that aborted saves mid-plan. The client loads only
  `deleted_at is null`, so it holds no version for a tombstone, so
  `planWrite` plans an INSERT — and Postgres answers 23505. Treating that
  as a conflict was wrong: upserts run before tombstones, so the rows
  already inserted stayed, every row after the collision was dropped, and
  every tombstone was skipped. The user then saw "this device was out of
  date" on an account seconds old.

  The transport now handles 23505 by trying to REVIVE —
  `update ... where deleted_at is not null` — and only treats it as a
  conflict when that matches nothing, i.e. a real collision with a live
  row. Date-keyed snapshots make this near-certain to recur: wipe, log a
  balance, and the key `accountSnapshot:<account>:<today>` is already
  taken by this morning's tombstone. Reproduced against a fake server
  enforcing the same guard Postgres does, before and after the fix.
- **Closing the JS call-site gap, measured rather than guessed**
  (2026-10-03). `App.jsx` is JS, so `tsc` cannot see its calls into the
  typed engine — which is how `addCategory(s, name, 0, kind)` survived
  migration 13 removing the `color` parameter and created every
  manager-added category with `kind === 0`. Three things were measured:
  the five non-JSX JS files cost **12 JSDoc annotations** to put under
  `// @ts-check`, so they are in `tsconfig.include` now and a bad call
  from them is a compile error; `storage.js` costs **25** implicit-any
  complaints under `strict` and is deliberately still out; `App.jsx` is
  the big one and is not worth converting for this.
  
  What covers the two that remain is a **runtime guard on enum-ish
  arguments in the engine** — `addCategory` throws on a kind that is not
  "asset" or "debt". A type is not a guard when half the callers are
  untyped. It paid for itself on the first run by catching two more stale
  callers in the harness.
- **DEFERRED, deliberately: forecast accuracy as a single number.** The
  question worth answering is not "was electric $112 or $108" but
  "across everything I track, how far off is my forecast, and in which
  direction" — the number that says whether to believe your own projected
  balance, and one no other budget app can show because they have no
  forecast to validate. **Not designed yet, on purpose: there is one
  month of data.** Four or five are needed to see whether the aggregate
  gap is stable and informative or just noise, and designing the
  aggregation before knowing which it is means building on a guess.
- **One definition of the sync token, in one place** (2026-10-03).
  `loadState` took the max `updated_at` over the rows it had just
  selected — the LIVE ones — while `fetchVersion` took the max over ALL
  rows, tombstones included. After any save whose last operation is a
  tombstone (the wizard's seeded-default prune is exactly that), the two
  disagreed from the moment the page loaded, so the next focus event
  judged the device stale, stashed a recovery copy, replaced the
  in-memory state, and showed "your data had already been updated
  somewhere else" on an account nobody else had touched. `loadState` now
  calls `fetchVersion`. **There is no service worker in this project**,
  so a stale build surviving a deploy is not a thing that can happen —
  that hypothesis was checked and ruled out rather than assumed.
- **The landing-page screenshots are generated, not taken**
  (2026-10-03, `scripts/screenshots.mjs` + `scripts/fixture.mjs`). The
  first set was captured by hand on 2026-10-02 and was wrong by the next
  afternoon: the role palette shipped, and the public page went on
  advertising eight retired hues and a "Savings columns" label the app
  no longer had. A screenshot is DERIVED from the UI. It rots exactly
  like a generated file, so it has to be regenerable like one — `npm run
  screenshots` and the three images are current again.

  The account in them is invented and dated RELATIVE TO TODAY, so a
  regeneration months from now shows a current-looking account rather
  than one whose newest reading is stale. It is also the only version of
  this that is safe to re-run without thinking: a public page is the
  last place a real balance should appear, and "remember to use fixture
  data" is not a safeguard.

- **A fixture-backed browser harness, because rule 5 needs one**
  (2026-10-03, `scripts/fixtureApp.mjs`). Verifying from the real entry
  point used to mean driving the author's own signed-in account, which
  is slow, destructive, and impossible to leave behind in a script. The
  harness boots the real bundle through the real auth gate and the real
  `loadState`, with a seeded session and the Supabase origin
  intercepted, so a check can click an actual button and read what
  actually rendered. Production code is untouched: there is no demo mode
  that can be left switched on by accident, and the entire deception
  lives in one file nothing ships. The screenshots are one caller; the
  loan-editor check below was the second, within the hour.

- **A control that discards what you type is worse than no control**
  (2026-10-03). The role palette removed per-category color, and
  `LoanSetupModal` kept rendering a swatch row for several hours after
  `setupLoan()` stopped writing the value — the function still ACCEPTED
  a `color` argument and dropped it on the floor, which is why nothing
  failed and nothing warned. Found while reading a screenshot, not while
  testing. A dead parameter on a mutator is not harmless: it is the one
  shape of dead code that can keep a live UI alive on top of it.

- **A card does not say "SAVINGS · Savings"** (2026-10-03,
  `roleSuffix`). Naming the role beside a category is what makes the
  color system readable instead of a private language — but the three
  seeded categories are named Savings, Investments and Debt, which ARE
  the role labels, so the stutter was the DEFAULT state of every new
  account rather than an edge case. The suffix is dropped when the name
  already carries it, matching on case and plural; anything the user
  named themselves ("Roth IRA", "Car loan") still gets its role spelled
  out, which is the entire point of the suffix. Note the shape of this
  one: the general rule was right and its most common instance was the
  exception.

- ~~**The Ledger gets role dots.**~~ **REVERSED after one day**
  (added 2026-10-05, removed 2026-10-06), and the reversal is the useful
  part. The dots were the right answer to the question asked — the Ledger
  was the one surface the color system never reached — and the question
  was wrong. The tab was not unreadable for want of color; it was
  unreadable because seven hues meant seven things to learn, and adding an
  eighth surface to learn them on made the system bigger, not clearer. A
  day of living with it is what showed that, which is the argument for
  shipping a small change and waiting rather than reasoning about it
  longer.

- **The Cumulative columns picker offers only what this window steps**
  (2026-10-05). It listed every category you own, which on an account with
  fourteen of them is thirteen ways to widen the table and learn nothing,
  because a category with no scheduled transactions produces an EMPTY
  column. The filter is `stepped.key` over the rows actually in the
  window, which is the same signal the column itself renders from, so the
  picker and the table can never disagree about whether a column would
  have content.

  The one subtlety: the list is `stepped OR already visible`. Filtering on
  stepped alone would make a category whose last transaction just fell out
  of the horizon disappear from the picker WHILE ITS COLUMN WAS STILL
  OPEN, leaving an empty column and no control to close it. A filter that
  can hide the only way to undo its own effect is a trap, not a tidy-up.
  The count of what was left out is stated rather than silently dropped.

- **A system can be internally correct and still be the wrong system**
  (2026-10-06, the color rework). The role palette passed everything it
  was ever asked: seven hues, all-pairs ΔE across four vision types, a
  3:1 contrast floor per surface, a CI gate that had already caught nine
  bad candidates. Every measurement said it was good. Three days in, the
  person it was built for still could not read the Ledger.

  The error was a level above the numbers. Color was being asked to
  carry a TAXONOMY — seven categories of money, each a hue — and a
  taxonomy in color is a key you have to memorize before the app means
  anything. No amount of validating the hues could have surfaced that,
  because the hues were not the problem; the job they had been given was.
  Worth remembering the next time a check suite is green and the thing
  still does not work: ask what the check cannot see.

  What replaced it is smaller in every direction. One hue for charts, so
  a chart says "shares of one total" and the labels say which. Five
  decorative hues on the Dashboard, explicitly meaning nothing. Red and
  green for direction, which is the one place color was always pulling
  its weight. The validator shrank with it, and that is a feature: the
  old gate's all-pairs CVD rule existed because hue meant something, and
  keeping it on decoration would have been importing a constraint from a
  system that no longer exists.

- **A harness is torn down by killing the SERVER, not by deleting the
  file** (2026-10-08). `scripts/fakeSupabase.mjs` is pointed at with
  `EXPO_PUBLIC_SUPABASE_URL`, and Expo reads env once at METRO START and
  inlines every `EXPO_PUBLIC_*` into the bundle as a string literal.
  Removing `mobile/.env.local` afterwards changes nothing at all: the
  running server keeps serving a bundle with `http://localhost:5199`
  baked in, which on a physical phone resolves to the phone, and the app
  fails to connect with no clue why. An hour went into that.

  Verified rather than reasoned about, which is the only reason the
  answer is trustworthy: the served bundle was fetched from Metro and
  grepped. One occurrence of `localhost:5199`, zero of the real host.
  After killing and restarting Metro: zero and one.

  Two things came out of it. The app now banners which backend it is
  talking to, so a harness left running announces itself instead of
  looking like a broken app. And the teardown is written down here,
  because "delete the env file" is the obvious wrong answer and I gave
  it.

  **The banner's first version was itself a lie**, caught on review
  before anyone saw it: it inferred "fixture data" from "not https",
  which is equally true of a local Supabase stack on
  `http://localhost:54321` — the user's own REAL data, labeled fake. A
  warning that cries wolf teaches people to ignore the one that matters.
  Fixture is now DECLARED (`EXPO_PUBLIC_FIXTURE=1`, set by the harness
  and nothing else), with one bounded fallback on the harness's own port
  for when the flag is forgotten; plain http that is not the harness gets
  a quieter and different message that does not claim the data is fake.
  `lib/backend.ts` is pure so the classification is tested rather than
  eyeballed.

- **"Has an expect()" is not coverage; mutation is** (2026-10-08,
  `mobile/scripts/mutate.mjs`). Three times in one week the finding was
  that a passing count implied coverage it did not have — a form verified
  standalone while its routing was not, 57 green assertions on a scope
  sheet whose editor never opened, and a test written for an unexported
  component that asserted literally nothing and was only caught because
  it failed to compile.

  So the renderer suite was audited by breaking things. 22 mutations, one
  per claim the suite makes: drop the occurrence option, let `rowTarget`
  return the wrong item, skip the delete confirm, make validation always
  pass, ignore `busy`, hand the history row's editor the wrong entry,
  rest the sparkline on the first reading instead of the last. **All 22
  were caught, and all 17 tests die to at least one** — which is the
  direction that matters, because a test nothing can kill is decoration.
  The runner reports both and exits non-zero on either.

  Its limit is worth stating with the result: it only covers what someone
  thought to break. It replaces nothing about reading a test and asking
  what it would miss; it catches the case where the answer is
  "everything".

  The plain-node suites were scanned the same day for one-line
  tautologies — an assertion whose expected side is computed the same way
  as its actual side. None found.

- **The phone is DARK ONLY, and that is a decision** (2026-10-08). The
  web carries both themes and will keep doing so. The phone will not:
  this phone is used in dark mode and nowhere else, and a second theme is
  not one switch — it is a second set of values to pick, check against
  every surface, and keep correct on every screen added afterwards,
  forever. `lib/theme.ts` is a flat object of hex values with no mode in
  it, and that is the shape to keep until someone asks. If a user asks,
  it becomes a real piece of work rather than a thing half-carried.

- **A renderer for the phone, after the same bug twice** (2026-10-08,
  `mobile/__tests__`). jest-expo + @testing-library/react-native, 17
  tests, in `npm test`. It exists because a passing count implied
  coverage it did not have — twice in two days: a form verified
  standalone while its routing was not, then 57 green assertions on a
  scope sheet whose editor never opened.

  **It is deliberately not a second place to test logic.** Anything
  assertable without a renderer stays in `tests/mobile-edit.test.mjs`,
  which runs in milliseconds and has no framework. What belongs here is
  only what needs mounting: does pressing the thing open the thing, is
  the control disabled when it should be, does the handler receive what
  the screen was showing. The first test in the file is the bug —
  pressing "Edit just Dec 1" and asserting the editor is on screen — and
  the suite was checked against a deliberately broken host before being
  believed.

  Two notes for whoever maintains it. `render` is ASYNC in RNTL 14 and
  silently returns a promise with no query methods if you forget to await
  it, which looks exactly like a broken component. And the shared engine
  lives above this package, so `moduleNameMapper` points `@babel/runtime`
  at `mobile/node_modules` — the jest equivalent of what
  `metro.config.js` does with `nodeModulesPaths`.

- **Scrub, because a phone has no hover** (2026-10-08, `lib/charts.tsx`).
  The Dashboard's history lines were pictures of data: the one question
  they exist to answer, "what was it in August?", could not be asked,
  because the web gets that from a Recharts tooltip and a cursor. Drag
  across one and it snaps to the nearest reading and names it; release
  and it returns to the newest, which is the figure printed on the card.
  The whole plot is the touch target rather than the dots, PanResponder
  rather than a gesture library (one axis, no composition), and the
  responder claims a gesture only once it is more horizontal than
  vertical so a flick still scrolls the page under it.

- **The input is the headline, not the output** (2026-10-09, the
  phone's Ledger). It opened with a large "Ending balance" and showed
  the verified checking balance nowhere at all — the one number every
  row below is computed forward from was absent, while a projection
  derived from it was the biggest thing on the screen. A forecast
  printed larger than the fact it rests on teaches the wrong thing
  about which of the two to trust. The web has always had this the
  right way round; only the phone was inverted.

- **The copy lives in one place, not two** (2026-10-09,
  `src/content/`). Giving the phone an About page and a tour meant
  either duplicating thirteen sections and four stops, or extracting
  them. They are extracted: pure data, no React, no platform, imported
  by both clients, which render them differently — the web as a sidebar
  beside a panel, the phone as a chip row above a full screen. The
  swatches in the color legend stay live values from palette.ts rather
  than copy, so the page cannot describe a color the app does not use.
  Two copies of an explanation is how one goes stale, and this project
  has already paid that bill twice with screenshots and a README.

- **Five header items, one corner button** (2026-10-09,
  `components/Chrome.tsx`). The web header held Setup, About, Import,
  Export and Settings. Five do not fit at 390px and the tab bar belongs
  to the four things you DO, so everything you configure or read once
  sits behind one control in the corner — where iOS has trained people
  to look — and the tabs stay navigation rather than administration.

  **THE WEB CAME HALFWAY TO MEET IT, 2026-10-17.** Setup and About are
  Settings rows there too now, joined by a Tour row, because they are
  read-or-run once and were taking two of five header slots. Import
  and Export stayed in the web header, and that is a judgment rather
  than an oversight: they are the two controls that involve a FILE,
  they are used repeatedly and mid-task, the web has the room a
  390px header does not, and the phone has no Import at all. Copying
  the phone's Export placement would be copying a compromise instead
  of a decision.

  **The danger zone is on the Settings root, not behind Account.**
  Apple looks for in-app account deletion specifically, and three taps
  deep is three chances to conclude it is not there.

  Import is deliberately absent: picking a CSV on a phone is awkward,
  and import is where the duplicate-snapshot bug lived. Setup folds
  into onboarding, which is its own backlog item. Export is present and
  is the SHARE SHEET, not a download — a browser download has nowhere
  to land on iOS, and the share sheet is the platform's answer for
  moving data off a device.

- **Loans show what is, not what was projected** (2026-10-09). The
  per-reading "projected $X" and the loan card's "planned" figure are
  gone from both clients, and the phone's loan chart with them. The
  ENGINE is untouched: `computeLoanHistory` still annotates every
  reading with what amortization expected at that moment and
  `computeLoanProgress` still returns `expectedNow`. Forecast accuracy
  is deferred, not canceled, and loan projections are the cleanest
  signal to come back to — nothing outside those two display sites ever
  read them, which was checked before removing anything: not the ledger,
  not net position, not CSV or the JSON backup.

  What stays on the card is fact: percent paid off, the accrued-interest
  line when you owe more than you borrowed, the terms, and what you
  actually paid this month. A projected number printed beside a logged
  one invites a comparison the app is not yet good enough to stand
  behind.

  The phone's loan card is now the web card in one column, including the
  Log balance and Edit it never had — a loan balance could previously
  only be corrected from a laptop. Edit needed somewhere to go, so
  `LoanSheet` exists: terms only, no delete and no opening balance,
  because a button that does nothing is worse than no button.

- **Color maps to the ACCOUNT, and the index is STORED** (2026-10-09).
  A hue is an identity now: your Roth IRA is one color on its Dashboard
  card, its chart line and its slice of planned spending, and it keeps
  that color when another account is added or deleted. Loans all share
  one color, spending is slate, Other stays gray.

  **Why the index is stored, and why that is NOT a reversal of migration
  13.** Thirteen removed a stored color index from these same entities.
  That index was a USER'S ARBITRARY CHOICE, and an arbitrary choice
  carries no information — it said what a category was called, which its
  name already said. This one is an APP-ASSIGNED IDENTITY, and an
  identity that does not persist is not an identity: assignment by
  position was measured reshuffling three accounts' colors when the
  first of four was deleted, which is survivable for decoration and
  fatal for identity. Same field shape, opposite reason. Do not "clean
  this up" by deriving it again.

  Assignment is the lowest free index at creation, so a deleted
  account's color is reusable and no existing account's ever moves;
  backfilled in display order so nothing changes on upgrade. `order`
  cannot stand in — reordering rewrites it.

  **Eight hues, measured, then degrade.** Eight is what clears the gate's
  own floor all-pairs under four vision types with the loan, spending,
  Other and degraded colors reserved. The ninth account does NOT wrap
  onto someone else's color, which would break the guarantee silently:
  a bar draws an OUTLINE, because no fill can collide with a fill.

  **The pie is gone.** Measured on real data before dropping it: under
  this system a pie is 45%, 61% and 98% one slate wedge across the three
  accounts with data, because spending is most of every window by
  definition. The sorted bar it leaves behind needs no legend and no
  color-matching, reads identically under every vision type, and — the
  part that buys something — is no longer capped by how many colors a
  ramp can carry, so `foldForPie` and the second fold went with it.

  Three things the gate caught while picking the colors, each recorded
  because each was a plausible choice: a blue-gray loan color sat ΔE2000
  4.3 from Other's gray under protanopia (two grays for two meanings);
  a magenta account hue sat 8.6 from the expense red under tritanopia;
  and the gate itself was checking only the WEB's red, so a candidate
  came within 1.7 of the phone's. It now checks each client's red
  against the modes that client renders, which is accurate rather than
  merely strict — the phone is dark-only, so holding light colors to its
  red would be inventing a constraint.

- **`kind` decides a SIGN, so normalize validates it** (2026-10-09,
  `inferCategoryKind`). It was `if (cat.kind) return cat.kind` — a
  truthiness test, not an enum check — so any non-empty junk survived
  normalization and read as an asset everywhere downstream.

  That is not a display concern. An asset's latest snapshot is ADDED to
  net position and a debt's is SUBTRACTED, so a $4,000 loan filed as an
  asset moves the number by $8,000 in the wrong direction and silently
  loses amortization, payoff and accrued interest with it, because
  `isLoanConfigured` reads `kind` too. Measured, and now asserted in the
  harness as arithmetic rather than described as a risk. The FORECAST is
  untouched: a transaction's direction comes from the fixed category
  table and never consults `kind`, so the ledger and every projected
  balance were always right.

  The Category Manager wrote `kind: 0` for two days after migration 13
  dropped a parameter. The only reason that window did not corrupt
  anyone's net worth is that zero is FALSY and so hit the inference
  path; `1` or `"savings"` would have sailed through. Luck, not design.

  Two changes. The enum is checked by value, and **loan terms now beat
  the name**: only the loan setup form writes `originalPrincipal`, so a
  category carrying it is a loan whatever it is called — which catches
  the loan someone named "Discover", where word-matching does not.

  `scripts/audit_kinds.mjs` answers the question against live data and
  prints what net position would be if each misfiled row were refiled.
  Run 2026-10-09 across all four accounts: **nothing misfiled, no
  invalid kinds**. Every loan had been created through the loan setup
  form, which passes a literal, rather than through the generic add.

- **A surface with no exit, reported twice** (2026-10-08,
  `mobile/components/DatePicker.tsx`). The Ledger's "through <date>" chip
  opened a date picker that could not be closed — not by choosing a date,
  not by tapping outside. Shipped in the very first Expo commit and
  untouched since.

  **Why the one-modal fix did not cover it, which is the part worth
  keeping.** That fix was about `Modal` presentation races. This picker
  is not a Modal at all: on iOS `display="inline"` renders it straight
  into the component tree, so the single host never saw it. And it was
  not a race but a missing dismissal — `setPicking(Platform.OS === "ios")`
  evaluates to `setPicking(true)`, so choosing a date RE-OPENED it, and
  with no modal there was no scrim to tap. A second dismissal path, with
  nothing on it.

  Two things, because fixing the one screen would have left the pattern.
  Every date picker in the app is now one component that owns all three
  exits — pick, Done, and Android's own cancel — so a caller cannot
  create a pickerless-exit surface. And the Ledger's picker goes through
  the same `BottomSheet` as its sheets, which is what makes "tap outside
  to dismiss" true of every transient surface on that screen rather than
  of the ones someone remembered.

  The test opens it and closes it. "The chip exists" would have passed
  for the entire time it was broken.

- **One modal per screen; a sheet changes its CONTENT, never presents a
  second** (2026-10-08, `mobile/components/BottomSheet.tsx`). Picking
  "Edit just this date" from the scope sheet did nothing at all: the
  scope sheet's `Modal` unmounted and the editor's `Modal` mounted in one
  React commit, and iOS will not present a modal while another is
  dismissing, so the second presentation was swallowed. Delete kept
  working, which is the tell — an `Alert` is not a `Modal`.

  The usual fix is to present the editor from the first sheet's
  `onDismiss`. It was not taken. `Modal.onDismiss` is **iOS-only**, so
  Android would never open the editor at all, and sequencing leaves the
  two-modal structure in place for the next pair of sheets to rediscover.
  One host, with the body swapped, means there is no race to sequence
  around. The same reasoning then caught a second instance before it
  shipped: reset and delete used to close the sheet and then write, so a
  fast failure would present the failure modal into a dismissing sheet —
  they now hold the sheet open until the write lands.

  **The 57 assertions on `mobile/lib/edit.ts` all passed while this was
  broken**, and that is the finding worth keeping rather than the fix.
  That file has no React in it on purpose, which is what makes it
  testable in plain node — and is exactly why it cannot see a
  presentation bug. It is the standalone-form failure one layer up:
  the logic was verified, the thing the logic was wired into was not.
  Covering it needs a renderer the phone's test setup does not have
  (jest + the RN preset + testing-library), which is a real gap and is
  named as one here rather than implied to be covered.

- **The tapped row is resolved ONCE** (2026-10-08, `rowTarget`). The
  sheet's heading, its button labels and the mutation its buttons run all
  come from one lookup. They used to come from two — a `rowsById` in the
  view for the name and a `findItem` in the handler for the item — which
  is a sheet that can say "Delete Paycheck" while deleting something
  else. The two agreed; the point is that nothing made them.

- **Scope is chosen BEFORE the editor opens, on the phone** (2026-10-08,
  `mobile/components/ScopeSheet.tsx`). The web asks inside the form, with
  a segmented "This date / Every time" that hides the rule's fields in
  occurrence scope. The reasoning carries over — scope up front rather
  than on save, because the fields mean different things in each — but
  the control does not: a form whose fields appear and disappear as you
  flip a toggle at the top is much harder to follow at 390px than on a
  laptop, and iOS already has an answer everyone knows, which is that
  tapping a repeating event in Calendar asks first. Taking the platform's
  pattern costs zero learning and leaves an editor with no mode at all.

  ORDER IS THE DEFAULT. "Edit just Oct 12" is first because the two
  mistakes are not symmetric, which is the same argument that made
  "This date" the web's default: someone meaning the rule who changes one
  date notices next month, while someone meaning one date who rewrites
  the rule silently changes months already reconciled.

  **Delete carries the same ambiguity and is answered the same way.** It
  lives in the same sheet, labeled by what it removes — "Delete Rent",
  with "Removes the rule and every date it generates" under it — so it
  cannot be read as "delete Oct 12", and it goes through a native
  destructive `Alert`. There is deliberately NO "delete just this date":
  the engine has no concept of a skipped occurrence, only an override of
  one's amount, so the button would be for a thing that does not exist.
  The nearest real action, resetting a date back to the rule's amount, IS
  offered — and only on a date that has its own amount to reset. Adding a
  true per-occurrence skip is a data-model change (a new exception list,
  a migration, `generate.ts`, both clients) and is not in this.

- **The phone's stash is reported, never replayed** (2026-10-08,
  `mobile/lib/stash.ts`). It ships in the same commit as transaction
  editing, because shipping bulk editing onto a client with no stash is
  shipping the gap rather than approaching it. It is awaited before the
  optimistic apply, so the copy exists before the thing it copies is at
  risk; AsyncStorage has no synchronous write, so a hard kill inside that
  window still loses the write. That is the right side to fail on —
  missing is recoverable, wrong is corruption.

  The designed-looking option was rejected and the rejection is the
  interesting part. Fingerprint the state the stash was built on, and on
  relaunch offer to re-apply when the fingerprint still matches: careful,
  conservative, and **it runs when an app is killed inside a few hundred
  milliseconds, perhaps once a year per user.** Nothing real would ever
  exercise that branch — which is precisely how this week's four worst
  bugs survived (the tombstone collision, the `@ts-check` false positive,
  a form verified standalone while its wiring was not, and a simulation
  nobody checked against a known answer). A rare branch that WRITES is
  the worst kind to get wrong, and the failure mode is a silent bad
  write. So the stash names what was lost and discards it. The cost is
  retyping one transaction almost never.

- **A measuring instrument nobody measured** (2026-10-06). The palette
  gate reported that two Dashboard colors were ΔE2000 **2.3** apart under
  deuteranopia — indistinguishable. The real answer is about **10.4**. Its
  dichromat simulation was applying a set of RGB→RGB coefficients that are
  specified for GAMMA-ENCODED sRGB to linearized values, which exaggerated
  every collapse by three to four times.

  The damage was not the wrong number, it was what got built on it. Within
  the hour the gate had been *relaxed* — the ramp and the card set exempted
  from their CVD floors — on an argument constructed to accommodate the
  bug, and the spec had gained a finding ("this card set cannot carry
  meaning under CVD") that was simply false. The reasoning was coherent.
  It was reasoning about a fiction.

  This is the same failure as every other one in this log, wearing its
  most dangerous costume: **the thing that was never verified was the
  verifier.** Rule 5 says prove a check can fail before believing it
  passed, and that was done — each arm of the gate was driven red on
  purpose. What was never done is check that a passing number was the
  RIGHT number. A test that can fail and a test that is correct are two
  different claims.

  The fix is structural, not a patched function. The color maths moved to
  `scripts/colorMath.mjs` so it can be imported without running the gate;
  `tests/cvd-reference.test.mjs` compares every pair the gate measures
  against coloraide 8.13 under three published models, and runs in CI.
  Agreement with Viénot is exact to 0.00 across 141 comparisons — the last
  residual was the instrument rounding simulated colors to 8-bit hex
  before measuring them, which is right for a pixel and wrong for a
  measurement. The reference file records how it was generated. With the
  simulation fixed, the palette passes the originally specified thresholds
  unchanged; the relaxation and the false finding are both gone.

  Two cheap habits that would have caught it, now in the test: compare
  against an independent implementation, and keep one spot value with a
  known answer (a protanope and a deuteranope both see pure red as a dark
  yellow with R and G equal — the broken version got that visibly wrong
  and nobody looked).

- **Removing a feature is a documentation change, and that is the half
  that gets missed** (2026-10-05, from a full sweep of the spec, the
  README, the About page and in-app copy). Rule 1 held for everything
  ADDED; every stale sentence found was about something taken away or
  renamed. Adding a feature makes you write about it, so the doc update
  rides along; removing one makes you delete code, and the sentences
  describing it sit somewhere else entirely and go on reading as though
  they were maintained.

  The sweep's worst find was not copy at all. `README.md` told a new
  contributor to run `supabase/schema.sql`, which creates `budget_states`
  — the single-document table frozen two days earlier. Following the
  README exactly would have produced a database the app cannot use, with
  no error pointing at the cause. Next to that: the README still described
  storage as "a single JSON document per user, stored as jsonb", and §5
  still documented the whole-document `updated_at` guard as the write
  model, four days after per-entity versions replaced it.

  The structural fix is the one already applied to the screenshots:
  **delete the second copy rather than promise to keep it in sync.**
  `docs/screenshots/` was a hand-made set the README displayed; it was
  eight months stale behind a README that looked maintained. There is now
  one generated set, in `public/screenshots/`, used by both the README and
  the landing page. A second copy of anything is a copy that will rot.

- **The untrack nudge is an observation, not a warning** (2026-10-03).
  A fixed $150 payment flagged "track actual vs budgeted" has no
  variance to measure, but the app does not argue at the moment of
  flagging: `fixedSoFar` waits until at least three logged months have
  matched their expectation exactly, then offers one line — "$300 every
  month across 3 months. Nothing to track here. Untrack it." A warning
  about what might happen is a guess; a statement about what did happen
  is not, and it also catches the bill that genuinely was variable and
  has become fixed, which a warning at flag-time never would.

- **Every TextInput on the phone states its own text attributes**
  (2026-10-17). From a device: the Amount placeholder in setup read
  "0 . 0 0". The JS was innocent — no field in the app carries
  `letterSpacing` except the sign-in code box, and a renderer probe
  confirmed the style resolving on that input was exactly what the
  stylesheet says.

  The cause is iOS under the New Architecture: Fabric RECYCLES native
  text-input views between screens, and `RCTTextInputComponentView`'s
  `prepareForRecycle` does not clear `defaultTextAttributes`. An
  attribute one field sets and the next one does not mention therefore
  rides the pooled view across. The code box kerns at 8 so six digits
  read as six characters; setup is the screen a new account sees
  IMMEDIATELY after signing in with that code, so its Amount field was
  routinely handed the code box's view and its kern. Upstream:
  facebook/react-native#42589, closed "cannot reproduce" in March 2024
  and reported again since against 0.87.

  **The fix is a value, because absence is what the stale value fills.**
  `mobile/lib/fields.ts` exports `FIELD_TEXT` — `letterSpacing: 0` and
  `fontVariant: []` — and every field style spreads it; the code box
  then overrides the first on purpose. Both attributes are pinned
  rather than just the one that was seen, because the leak is not
  specific to kerning and those two are the only text attributes this
  app ever sets.

  `tests/mobile-fields.test.mjs` reads the SOURCE rather than a
  rendered tree, which is the only honest way to test this: the thing
  that goes wrong is invisible to the renderer, since the JS was always
  right. It finds every `<TextInput>` in the app, works out which
  stylesheet entries it wears, and fails if none of them pins the
  attributes.

  THE LESSON IS ABOUT WHERE TO LOOK. Three sessions of reasoning about
  the stylesheet would never have found this, because the stylesheet
  was correct. What settled it was proving the JS right (a probe that
  printed the resolved style) and then reading the platform's own
  recycling code — and the owner's first guess, "letter-spacing meant
  for the 6-digit code box", was the right one.

- **No text field on the phone kerns at all** (2026-11-11). A tester's
  setup form drew typed text letter by letter, "s p o t i f y", on build
  13, which already had `FIELD_TEXT` from 2026-10-17. That fix pinned
  the field's DEFAULT text attributes, which is what the placeholder
  ("0 . 0 0") is drawn with. Typed text is drawn with the field's TYPING
  attributes. React Native copies those from the text already in the
  field (`RCTTextInputComponentView _updateTypingAttributes`), UIKit
  keeps them on the reused view, and `_setAttributedString` skips any
  update whose text matches. Nothing a later field's style says resets
  them. The simulator was busy installing that day, so this path was
  read in the source, not watched on a device.
  **So the kern has no source now.** The sign-in code box was the only
  field that kerned (letterSpacing 8), and it is setup's direct
  predecessor. It now draws its six digits in six cells, laid out with
  gaps, under the real field, which has transparent text, a hidden caret
  and no kern. The field still does the typing, the one-time-code
  autofill and VoiceOver. `FIELD_TEXT` stays as the second line.
  `tests/mobile-fields.test.mjs` now fails if ANY TextInput sets a
  letterSpacing other than 0 (checked by putting the 8 back: it fails).
  It also checks that the code box keeps its cells, and
  `signin.test.tsx` checks that the cells show what was typed.

- **The balance is setup's first question, and income is asked rather
  than assumed** (2026-10-17). Two changes to the same flow, for the
  same reason: the order and the wording both assumed a life.

  The balance was fifth of six, behind four questions about money
  moving. It is the only answer the Ledger cannot be built without —
  everything is counted forward from it — it is the only step that
  cannot be passed, and it is the one question every adult can answer.
  As step five, that gate arrived after four Skips had taught that the
  flow was optional; as step one it is simply what the app needs to
  know. Someone who quits on step two now leaves with a working
  balance.

  The income step asked "What's your take-home pay?", named the rule
  "Paycheck", and offered no way to say otherwise — which quietly told
  everyone whose money is benefits, a pension, a stipend or an invoice
  that the app was built for somebody else. It is now "Any regular
  income?", its intro says out loud that skipping is a normal answer,
  and a Name field arrives holding "Paycheck" so the common case still
  costs a glance. `DEFAULT_INCOME_NAME` lives in the engine rather than
  in the copy, because it is both the field's default and the rule's
  fallback and content must not import the engine.

  RAISED HERE AND FIXED THE SAME DAY: the Budget's take-home row
  classified an income rule by NAME, which the Name field made
  reachable from setup for the first time. See the next entry.


- **Take-home is recurring income, not income that sounds like a
  paycheck** (2026-10-17). The Budget's take-home row was every income
  event whose NAME matched `/pay|salary|take.?home/i`; everything else
  income fell into "other in". So the grid's single most load-bearing
  figure — what comes in every month — depended on a word. "Disability",
  "Pension", "SSI", "Unemployment", "Stipend", "Child support": none of
  them is a word that regex knows, and all of them are somebody's whole
  income. It was always wrong and the income step's new Name field made
  it reachable without ever opening the Ledger, which is what forced it.

  The split is structural now: a recurring rule is take-home, a one-off
  is other in. That is the question the row is actually asking — income
  you can count on arriving again, against money that came once — and
  it cannot be gotten wrong by typing, because the cadence is picked
  from a list rather than spelled. `BudgetEvent` carries a `recurring`
  flag for it, set by `makeEvent`'s caller rather than sniffed off the
  item, so a rule that somehow landed in `oneoffs` with a cadence on it
  cannot be counted as income you can rely on.

  THIS CHANGES EXISTING ACCOUNTS, intentionally. Anything recurring and
  named unlike a paycheck moves up into take-home; a one-off called
  "Salary top-up" moves down into other in. Nothing moves between money
  in and money out, so every total, net and cumulative figure is
  unchanged — only which row a number is printed on. Nothing is stored,
  so there is no migration: the grid is recomputed from the rules.

  About's Budget section says the new rule in the owner's words, and
  `incomeItemsExceptPay` is gone. tests/engine.test.mjs scenario B is
  now the pair of cases that matter: a recurring "Disability" counts,
  and a one-off "Salary top-up" does not.

- **The Dashboard's account cards put the buttons beside the value,
  not above it** (2026-10-17). Stacking Edit under Log (earlier the
  same day) made the card's header row two buttons tall, and a row
  centers its children: the account name floated in the middle of
  seventy-odd points of button, with the card's big value stranded
  below the whole stack. The hole between the name and the number was
  the first thing anyone saw on the Dashboard.

  Fixed in the LAYOUT rather than by unstacking the buttons, which
  were stacked for their own good reason. The card's top block is a
  row of exactly two things: a text column holding the name line, the
  value and the dated line, and the button stack beside it. Both are
  top-aligned, so the buttons sit next to the name AND the value
  instead of pushing anything down, and a card with one button
  (checking) is built the same way as a card with two.

  All three card kinds — checking, savings/investment and loan —
  share it. The loan card's pair had been under its paragraph, the
  one place on the screen they were not in the header; they are
  beside the name now like everyone else's. The name line wraps
  rather than squeezing its role tag off the edge, since the text
  column is narrower than the card. Web is unchanged: its cards never
  stacked the pair.


- **Skipping the income step is an answer, and the Ledger's guide
  takes it** (2026-10-18). Setup stopped assuming everyone has a
  paycheck the day before; the Ledger's "Start here" card did not get
  the memo and went on listing "Add your paycheck" as the one thing
  left to do. A skip offered as normal, answered honestly, and then
  treated as an outstanding task is worse than never offering it.

  The card could not have known. Its only evidence was the absence of
  an income rule, and "has not got one" and "has not got round to it"
  look identical from there. So `settings.askedAboutIncome` records
  the ASKING — written by `applySetup`, which is where both clients
  land when the flow runs to its end, and written whether or not
  income was entered, because it is a fact about the question rather
  than the answer. Skipping the WIZARD does not write it: that is
  `markSetupSeen`, and closing a form is not answering what is inside
  it.

  Existing accounts inherit it from `hasSeenTour`, which only a
  completed setup writes — otherwise everybody who had already
  skipped the step, including whoever reported this, would have gone
  on being asked. That inheritance carries hasSeenTour's own
  imprecision for accounts older than 2026-10-16, where it came from
  `hasSeenOnboarding` and Skip writes that too: a long-standing
  account that skipped the whole wizard reads as "asked". The cost is
  a guide that does not nag someone who never answered, against a
  guide that nags someone who did.

  THE STEP HAS THREE STATES NOW, not two. "Income added" over an
  account with no income is a lie, and the person who skipped is the
  only one who ever reads that line, so `firstRunProgress` returns
  todo / done / skipped and the card prints "No regular income" for
  the third. Income is the only step that can reach it — a balance
  and an outflow are things every account has.

  The words follow setup's: "Any upcoming income?" with "Enter any
  income you know is coming up, recurring or not." It is the only
  step phrased as a question, which is the point — the other two
  cannot honestly be answered "none". The web has no such checklist,
  so nothing there changed, but the flag is account data and the web
  writes it through the same `applySetup`.

- **A form says what is wrong when you try to save it, not when you
  open it** (2026-10-18). The guide's "Add income" button opened the
  transaction form onto a red "Give it a name." before a single key
  had been pressed. Nothing was wrong: the form was empty, which is
  what empty looks like. An error over an untouched form reads as the
  app refusing something nobody asked for.

  Both forms that did this now hold the message until Save is pressed
  — the transaction sheet and the loan sheet — and both stopped
  disabling the button, because a hidden reason behind a dead button
  is worse than either half alone. That is the pattern CategorySheet
  has argued for since it was written ("a disabled button with no
  explanation is the thing people tap twice and then give up on");
  it is now what every form on the phone does.

  CHECKED, AND LEFT ALONE: the setup flow shows the balance step's
  reason as help text rather than an error, and its account rows only
  complain once a row has been started. LogBalance and
  ContributionPrompt show no message at all — they disable their
  button, which is the dead-button half of the same problem but not
  the reported one. The web's EventForm does the same. Both are worth
  a pass and neither was in this batch.

- **A form opened FOR something opens on it** (2026-10-18). The
  guide's income button opened the add form on One-off — the right
  default for a form nobody opened for anything, and the wrong one
  for the button whose entire job is the income step. `blankDraft`
  takes a `presetCategory` and the Ledger passes "income"; picking a
  cadence afterwards no longer flips it to Fixed bill, because a
  preset outranks the Repeats chips. The rule and the argument were
  already in `src/shared/entryDefaults.ts` for the web's "+ Add a
  loan" shortcut; the phone just never had a caller for it until now.
  "Add a bill" still opens on the plain default — a bill preset would
  have to choose a cadence as well, which is a decision rather than a
  fix.
