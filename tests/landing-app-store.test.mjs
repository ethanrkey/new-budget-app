// The landing page's App Store links, and Apple's badge kept as Apple made it.
//
//   node tests/landing-app-store.test.mjs     (runs in `npm test`, so in CI)
//
// 2026-12-21. See the comment above AppStoreBadge in src/components/Landing.jsx.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

let failures = 0, checks = 0;
function eq(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`}`);
}

const src = readFileSync(new URL("../src/components/Landing.jsx", import.meta.url), "utf8");
const svg = readFileSync(new URL("../public/app-store-badge.svg", import.meta.url));

eq("the link is the app's App Store page",
  src.includes('"https://apps.apple.com/app/key-budget/id6822133130"'), true);
eq("the badge appears twice, hero and bottom", (src.match(/<AppStoreBadge \/>/g) || []).length, 2);
eq("each beside a Try Key Budget button", (src.match(/>Try Key Budget<\/a>\s*<AppStoreBadge \/>/g) || []).length, 2);
eq("the footer has an App Store link", /href=\{APP_STORE\}[^>]*>App Store<\/a>/.test(src), true);
eq("it is Apple's badge, byte for byte (toolbox.marketingtools.apple.com, black, en-us)",
  createHash("sha256").update(svg).digest("hex"), "a26fc5b38380272c92e9019a2eb8b45542a66814b3e2b203772db8904b9fb99f");
eq("at least Apple's 40px minimum", Number(src.match(/const BADGE_H = (\d+)/)?.[1]) >= 40, true);
eq("Apple's credit line is in the footer", src.includes("App Store is a service mark of Apple Inc."), true);
eq("the footer's App Store link comes right after Privacy",
  /Privacy<\/a>\s*<a href=\{APP_STORE\}/.test(src), true);
eq("the badge says what it is to a screen reader", src.includes('alt="Download on the App Store"'), true);
eq("as tall as the button beside it (py-3 + text-base = 48px)", Number(src.match(/const BADGE_H = (\d+)/)?.[1]), 48);
eq("its width keeps the artwork's own proportions", src.includes("(119.66407 / 40) * BADGE_H"), true);
eq("which are the file's", svg.toString().includes('viewBox="0 0 119.66407 40"'), true);
eq("side by side from sm up, stacked below, in both places", (src.match(/flex flex-col sm:flex-row/g) || []).length, 2);
eq("the file carries no script", /<script/i.test(svg.toString()), false);

console.log(`\n${failures ? `FAILED ${failures} of ${checks}` : `ALL PASS (${checks} checks)`}`);
process.exit(failures ? 1 : 0);
