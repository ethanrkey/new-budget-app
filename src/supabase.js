// @ts-check
/// <reference types="vite/client" />
// ---- Supabase client ----
// The one place that knows how to reach the backend. storage.js and auth.js
// both import this; nothing else should need to.
import { createClient } from "@supabase/supabase-js";
import { urlSignInProblem, withoutAuthParams } from "./authUrl.ts";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error(
    "Missing Supabase env vars — create a .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example)."
  );
}

// Read BEFORE the client exists: the client starts reading the URL as
// soon as it is constructed. See src/authUrl.ts.
const landedHref = typeof window === "undefined" ? null : window.location.href;

export const supabase = createClient(url, anonKey, {
  auth: {
    // PKCE, NOT THE IMPLICIT DEFAULT (2026-11-23). The implicit flow
    // returns the access and refresh tokens in the URL fragment, and on
    // 2026-11-23 they stayed in the owner's address bar after Google
    // sign-in. PKCE returns a one-use `?code=` that is worthless without
    // the verifier this browser stored when sign-in began; the client
    // trades it for the session and removes it. The same flow covers the
    // email link. A link opened in a different browser now does not
    // sign in at all, so the sign-in screen points to the 6-digit code
    // from the same email. Before, that link signed in the wrong browser.
    flowType: "pkce",
    // Stay signed in across reloads/reopens until an explicit Sign Out —
    // these are actually the SDK's own defaults in a browser, but made
    // explicit here so it's not left to an implicit default that could
    // change, and so it's obvious this was a deliberate choice.
    persistSession: true, // session (and refresh token) saved to localStorage
    autoRefreshToken: true, // silently refresh the access token before it expires
    detectSessionInUrl: true, // required to complete the Google OAuth redirect back
  },
});

/**
 * THE ADDRESS BAR IS CLEANED WHATEVER HAPPENED. Resolves once the
 * client has read the URL, after removing every sign-in parameter with
 * `replaceState` (no history entry). supabase-js only cleans up on
 * success, and its implicit-flow cleanup pushed a history entry. Resolves
 * to what the sign-in screen should say, or null.
 */
export const landing = landedHref
  ? supabase.auth.initialize().then(async () => {
      const now = window.location.href;
      const clean = withoutAuthParams(now);
      if (clean !== now) window.history.replaceState(window.history.state, "", clean);
      const { data } = await supabase.auth.getSession();
      return urlSignInProblem(landedHref, !!data?.session);
    }, () => null)
  : Promise.resolve(null);
