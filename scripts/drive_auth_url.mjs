// The address bar after a sign-in comes back, in a real Chrome.
//
//   node scripts/drive_auth_url.mjs
//
// 2026-11-23: after Google sign-in the bar kept
// /app#access_token=...&refresh_token=... . See src/authUrl.ts. Each case
// loads /app the way a sign-in returns to it, then checks the address
// bar, the length of history (a pushed entry keeps the old URL one Back
// away), whether a session exists, and what the sign-in screen says.
// Supabase is faked at the network, as in fixtureApp.mjs.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { readFileSync } from "node:fs";

const SUPABASE = readFileSync(".env.local", "utf8").match(/^VITE_SUPABASE_URL\s*=\s*(.+)$/m)[1].trim().replace(/\/+$/, "");
const REF = new URL(SUPABASE).hostname.split(".")[0];
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = await new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const ORIGIN = `http://localhost:${port}`;
const vite = spawn("npx", ["vite", "--port", String(port), "--strictPort"], { stdio: "ignore", detached: true });
const stop = () => { try { process.kill(-vite.pid, "SIGKILL"); } catch { /* gone */ } };
process.once("exit", stop);
for (const t = Date.now(); ;) {
  try { if ((await fetch(ORIGIN)).ok) break; } catch { /* not yet */ }
  if (Date.now() - t > 45_000) throw new Error("vite never answered");
  await new Promise((r) => setTimeout(r, 250));
}
const browser = await puppeteer.launch({ executablePath: CHROME, headless: "shell" });

const userId = "00000000-0000-4000-8000-000000000001";
const now = Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: userId, exp: now + 3600, role: "authenticated", aud: "authenticated" })}.x`;
const user = { id: userId, aud: "authenticated", role: "authenticated", email: "sam@example.com", app_metadata: { providers: ["google"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: jwt, refresh_token: "r-1", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user };

let failures = 0, checks = 0;
function eq(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`}`);
}

async function land(path, { verifier = false } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const requests = [];
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith(SUPABASE)) return req.continue();
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: cors });
    requests.push(url.replace(SUPABASE, ""));
    const send = (b, status = 200) => req.respond({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(b) });
    if (url.includes("/auth/v1/token?grant_type=pkce")) {
      const body = JSON.parse(req.postData() || "{}");
      return body.auth_code === "good-code" && body.code_verifier === "the-verifier"
        ? send(session) : send({ code: 400, error_code: "bad_code_verifier", msg: "invalid" }, 400);
    }
    if (url.includes("/auth/v1/user")) return send(user);
    return send([]);
  });
  // History as the page found it, so a pushed entry shows up as growth.
  await page.evaluateOnNewDocument(() => { window.__h0 = history.length; });
  if (verifier) {
    await page.evaluateOnNewDocument((key) => localStorage.setItem(key, JSON.stringify("the-verifier")), `sb-${REF}-auth-token-code-verifier`);
  }
  await page.goto(`${ORIGIN}${path}`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 1200));
  const out = await page.evaluate((key) => ({
    path: location.pathname + location.search + location.hash,
    history: history.length - window.__h0,
    signedIn: !!localStorage.getItem(key),
    says: document.querySelector(".text-expense")?.textContent ?? null,
  }), `sb-${REF}-auth-token`);
  out.requests = requests;
  await ctx.close();
  return out;
}

const NOT_HERE = "That sign-in link didn't finish in this browser. Try again here, or enter the 6-digit code from the same email.";

console.log("\n== Google (or an email link) coming back with a PKCE code ==");
{
  const r = await land("/app?code=good-code", { verifier: true });
  eq("the code is traded for a session", r.signedIn, true);
  eq("the bar is plain /app", r.path, "/app");
  eq("and nothing was added to history", r.history, 0);
}

console.log("\n== an old implicit URL with the tokens in it (e.g. from the bar's suggestions) ==");
{
  const r = await land(`/app#access_token=${jwt}&expires_at=${now + 3600}&expires_in=3600&refresh_token=r-1&token_type=bearer&provider_token=ya29.x`);
  eq("the tokens are gone from the bar", r.path, "/app");
  eq("without a history entry", r.history, 0);
  eq("they are not used to sign in", r.signedIn, false);
  eq("the sign-in screen says it didn't finish", r.says, NOT_HERE);
}

console.log("\n== an email link opened in another browser (code, no verifier) ==");
{
  const r = await land("/app?code=good-code");
  eq("the code is gone from the bar", r.path, "/app");
  eq("no exchange is attempted", r.requests.some((u) => u.includes("grant_type=pkce")), false);
  eq("the screen points to the 6-digit code", r.says, NOT_HERE);
}

console.log("\n== a code that the server refuses ==");
{
  const r = await land("/app?code=used-code", { verifier: true });
  eq("the code is gone from the bar anyway", r.path, "/app");
  eq("no session", r.signedIn, false);
}

console.log("\n== Google said no ==");
{
  const r = await land("/app?error=access_denied&error_description=The+user+denied+access");
  eq("the error is gone from the bar", r.path, "/app");
  eq("the screen says try again", r.says, "Sign-in didn't finish. Please try again.");
  const h = await land("/app#error=server_error&error_code=bad_oauth_state&error_description=OAuth+state+expired");
  eq("an error in the fragment goes too", h.path, "/app");
}

console.log("\n== nothing else is touched ==");
{
  const r = await land("/app?tab=budget#notes");
  eq("an unrelated query and fragment stay", r.path, "/app?tab=budget#notes");
  eq("and no message", r.says, null);
}

console.log("\n== starting Google sign-in asks for PKCE ==");
{
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setRequestInterception(true);
  let authorize = null;
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/auth/v1/authorize")) { authorize = url; return req.respond({ status: 200, contentType: "text/html", body: "<p>google</p>" }); }
    if (!url.startsWith(SUPABASE)) return req.continue();
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: cors });
    req.respond({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: "[]" });
  });
  await page.goto(`${ORIGIN}/app`, { waitUntil: "networkidle0" });
  const clicked = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /google/i.test(x.textContent));
    b?.click();
    return !!b;
  });
  await new Promise((r) => setTimeout(r, 1500));
  eq("there is a Google button", clicked, true);
  const u = authorize ? new URL(authorize) : null;
  eq("the authorize request carries a code challenge", !!u?.searchParams.get("code_challenge"), true);
  eq("hashed with S256", u?.searchParams.get("code_challenge_method")?.toLowerCase(), "s256");
  eq("and still returns to /app", u?.searchParams.get("redirect_to"), `${ORIGIN}/app`);
  await ctx.close();
}

await browser.close();
stop();
console.log(`\n${failures ? `FAILED ${failures} of ${checks}` : `ALL PASS (${checks} checks)`}`);
process.exit(failures ? 1 : 0);
