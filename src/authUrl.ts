// What a sign-in leaves in the web address bar, and how to take it out.
// Web only.
//
// THE OWNER'S REPORT, 2026-11-23: after Google sign-in the bar stayed on
// /app#access_token=...&refresh_token=... . Two things in supabase-js
// (2.115) caused it, both reproduced in headless Chrome:
//
//  1. On success it clears the tokens with `location.hash = ''`. That
//     leaves `/app#`, and assigning the hash PUSHES a history entry, so
//     the token URL stays one Back press away and in the address bar's
//     suggestions.
//  2. On any failure it leaves the URL exactly as it was. That includes
//     a failed /user check, a stale link, an expired token reopened from
//     those same suggestions, or a URL from the wrong flow. The tokens
//     then sit in the bar for good.
//
// The web now uses the PKCE flow (src/supabase.js), so a sign-in comes
// back as `?code=`: one use, and worthless without the verifier this
// browser kept. This module is the backstop for every outcome. Once the
// client has read the URL, these parameters go, whether or not the
// sign-in worked, and with `replaceState`, so nothing is added to history.

// In the fragment: the implicit flow's tokens, and the error any flow
// can come back with. Any one of these means the fragment is a sign-in
// result, and the whole of it goes.
const HASH_SIGNS = ["access_token", "refresh_token", "provider_token", "provider_refresh_token", "error", "error_code", "error_description"];

// In the query: the PKCE flow's code and flow id, and its errors. Only
// these go; any other parameter is left alone.
const QUERY_KEYS = ["code", "sb_flow_id", "error", "error_code", "error_description"];

function hashParams(url: URL): URLSearchParams {
  return new URLSearchParams(url.hash.replace(/^#/, ""));
}

/** Does this URL carry a sign-in result, successful or not? */
export function hasAuthParams(href: string): boolean {
  const url = new URL(href);
  const h = hashParams(url);
  return HASH_SIGNS.some((k) => h.has(k)) || QUERY_KEYS.some((k) => url.searchParams.has(k));
}

/** Did the sign-in come back with an error, and if so, what did it say? */
export function authErrorIn(href: string): string | null {
  const url = new URL(href);
  const h = hashParams(url);
  for (const p of [url.searchParams, h]) {
    if (p.has("error") || p.has("error_code") || p.has("error_description")) {
      return p.get("error_description") || p.get("error") || p.get("error_code") || "unknown";
    }
  }
  return null;
}

/** The same URL with every sign-in parameter removed, and no dangling `?` or `#`. */
export function withoutAuthParams(href: string): string {
  const url = new URL(href);
  for (const k of QUERY_KEYS) url.searchParams.delete(k);
  const h = hashParams(url);
  if (HASH_SIGNS.some((k) => h.has(k))) url.hash = "";
  let out = url.toString();
  // URL keeps an empty `#` or `?` it was handed; neither belongs in the bar.
  out = out.replace(/#$/, "");
  out = out.replace(/\?(#|$)/, "$1");
  return out;
}

/**
 * What the sign-in screen should say when the address bar carried a
 * sign-in that did not end with a session in this browser, or null
 * when there is nothing to say.
 */
export function urlSignInProblem(href: string, signedIn: boolean): string | null {
  if (signedIn || !hasAuthParams(href)) return null;
  if (authErrorIn(href)) return "Sign-in didn't finish. Please try again.";
  // A PKCE code needs the verifier this browser saved when sign-in
  // started. An email link opened in a different browser, which is the
  // common way to get here, has no verifier.
  return "That sign-in link didn't finish in this browser. Try again here, or enter the 6-digit code from the same email.";
}
