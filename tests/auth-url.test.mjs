// What a sign-in leaves in the web address bar, and what is taken out.
//
//   node tests/auth-url.test.mjs     (runs in `npm test`, so in CI)
//
// 2026-11-23: after Google sign-in the owner's bar kept
// /app#access_token=...&refresh_token=... . See src/authUrl.ts. The real
// browser half (PKCE exchange, history length, the sign-in screen's
// message) is scripts/drive_auth_url.mjs, run by hand.
import { readFileSync } from "node:fs";
import { hasAuthParams, withoutAuthParams, authErrorIn, urlSignInProblem } from "../src/authUrl.ts";

let failures = 0, checks = 0;
const show = (v) => JSON.stringify(v);
function eq(label, got, want) {
  checks++;
  const ok = show(got) === show(want);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got  ${show(got)}\n        want ${show(want)}`}`);
}

const APP = "https://keybudget.app/app";
const IMPLICIT = `${APP}#access_token=eyJ.a.b&expires_at=1&expires_in=3600&provider_token=ya29.x&refresh_token=abc123&token_type=bearer&type=signup`;

console.log("\n== the implicit flow's tokens ==");
eq("are a sign-in result", hasAuthParams(IMPLICIT), true);
eq("and are removed, fragment and all", withoutAuthParams(IMPLICIT), APP);
eq("a refresh token alone is enough to go", withoutAuthParams(`${APP}#refresh_token=x`), APP);
eq("the `/app#` supabase-js leaves behind loses its `#`", withoutAuthParams(`${APP}#`), APP);

console.log("\n== the PKCE flow's code ==");
eq("is a sign-in result", hasAuthParams(`${APP}?code=xyz`), true);
eq("is removed", withoutAuthParams(`${APP}?code=xyz`), APP);
eq("with its flow id", withoutAuthParams(`${APP}?code=xyz&sb_flow_id=f1`), APP);
eq("and other query parameters stay", withoutAuthParams(`${APP}?tab=budget&code=xyz`), `${APP}?tab=budget`);

console.log("\n== errors, in either place ==");
const QERR = `${APP}?error=access_denied&error_description=The+user+denied+access`;
const HERR = `${APP}#error=server_error&error_code=bad_oauth_state&error_description=OAuth+state+expired`;
eq("a query error is a sign-in result", hasAuthParams(QERR), true);
eq("and is removed", withoutAuthParams(QERR), APP);
eq("a fragment error is removed", withoutAuthParams(HERR), APP);
eq("the description is what it said", authErrorIn(QERR), "The user denied access");
eq("from the fragment too", authErrorIn(HERR), "OAuth state expired");
eq("tokens are not an error", authErrorIn(IMPLICIT), null);

console.log("\n== nothing else is touched ==");
eq("plain /app is not a sign-in", hasAuthParams(APP), false);
eq("and is left as it is", withoutAuthParams(APP), APP);
eq("an unrelated fragment stays", withoutAuthParams(`${APP}#notes`), `${APP}#notes`);
eq("an unrelated query and fragment stay", withoutAuthParams(`${APP}?tab=budget#notes`), `${APP}?tab=budget#notes`);

console.log("\n== what the sign-in screen says ==");
eq("signed in: nothing", urlSignInProblem(`${APP}?code=xyz`, true), null);
eq("no sign-in in the URL: nothing", urlSignInProblem(APP, false), null);
eq("an error: try again", urlSignInProblem(QERR, false), "Sign-in didn't finish. Please try again.");
eq("a code that did not finish here: the 6-digit code",
  urlSignInProblem(`${APP}?code=xyz`, false),
  "That sign-in link didn't finish in this browser. Try again here, or enter the 6-digit code from the same email.");

console.log("\n== the client is built for it ==");
{
  const src = readFileSync(new URL("../src/supabase.js", import.meta.url), "utf8");
  eq("the web client uses PKCE", /flowType:\s*"pkce"/.test(src), true);
  eq("the URL is read before the client is created", src.indexOf("const landedHref") < src.indexOf("createClient(url"), true);
  eq("and cleaned with replaceState, never by assigning the hash",
    [/history\.replaceState\(/.test(src), /location\.hash\s*=/.test(src)], [true, false]);
}

if (checks < 10) { console.log(`only ${checks} checks ran`); process.exit(1); }
console.log(`\n${failures ? `FAILED ${failures} of ${checks}` : `ALL PASS (${checks} checks)`}`);
process.exit(failures ? 1 : 0);
