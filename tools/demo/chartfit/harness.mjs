// Each chart gets its own test. It opens a fresh context for each scenario, while the worker owns Chromium.
import { expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { readers } from "./readers.mjs";
import { routeFonts } from "../fixture.mjs";

export { sleep };
export const W = 1440, H = 900, LOCALE = "en-US";
/** A phone's window width: the charts' boxes are 343px wide in it. */
export const PHONE = 417;
const SHOTS = process.env.SHOTS;
/** A request the demo server dropped, by its failure, and the loads of a page tried before the run stops on it. */
const DROPPED = /net::ERR_(CONNECTION_RESET|SOCKET_NOT_CONNECTED)\b/, LOADS = 3;

/** Keep checking after a failed measurement and report its figures with the test. */
export const line = (what, ok, detail = "") => {
  expect.soft(ok, detail ? `${what} (${detail})` : what).toBeTruthy();
  return ok;
};
/** Polls f until its value passes ok, for up to 4s, and gives its last value: what failed, when nothing passed. */
export async function until(f, ok = Boolean) {
  for (const end = Date.now() + 4000; ; await sleep(50)) {
    const v = await f();
    if (ok(v) || Date.now() > end) return v;
  }
}

export async function run(browser, BASE, check) {
  /** What the pages reported: CSP violations, console errors and page errors. */
  const reported = [];
  /** The requests the server dropped after their page's kept load: named when a check then stops the run. */
  const late = [];
  try {
    const h = {
      BASE,
      /** The server's JSON answer for a path. */
      json: async path => (await fetch(`${BASE}${path}`)).json(),
      /** Answers a routed request with the server's JSON changed by f, which may be async to hold the answer back. A request
       *  the server drops (a connection reset, on a loaded machine) fails in the page, where the check of what the pages
       *  reported names it, instead of ending the run. */
      async answer(route, f) {
        let res;
        try { res = await route.fetch(); } catch { await route.abort("connectionreset").catch(() => {}); return; }
        await route.fulfill({ response: res, json: await f(await res.json()) }).catch(() => {});
      },
      /** A page on path with the chart under root drawn (ready(page) resolves once it is), logging what the page reports
       *  under name. page.requests lists the /api/ requests it makes; page.done(except) records its reports, but those
       *  except(report) lets go, and closes it.
       *  setup, when given, runs in the page before its scripts, before init; with answer, the chart's payload (the request
       *  data matches) is answer(payload). */
      async open({ path, root, ready, setup = null, data = null, answer = null }, name, options = {}, init = null) {
        // On a loaded machine the demo server can drop connections, and a page whose script chunk or
        // /api/ request is dropped may never draw. So a load with a dropped request is thrown away and the page loaded
        // afresh, in a new context, up to LOADS times. This must never hide anything else: a discarded load's other console
        // errors, page errors and CSP violations are still reported, a drop on every load stops the run naming the page,
        // and a drop after the kept load is drawn (during the checks) is reported as before.
        for (let load = 1; ; load++) {
          const ctx = await browser.newContext({ viewport: { width: W, height: H }, locale: LOCALE, colorScheme: "light", reducedMotion: "reduce", ...options });
          await routeFonts(ctx);
          const page = await ctx.newPage();
          page.errors = [];
          page.requests = [];
          let dropped = null, kept = false, onDrop;
          const drop = new Promise((_, reject) => { onDrop = reject; });
          drop.catch(() => {});
          page.on("console", m => { if (m.type() === "error") page.errors.push(`console: ${m.text()} ${m.location().url}`); });
          page.on("pageerror", e => page.errors.push(`page error: ${e.message}`));
          page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api/")) page.requests.push(r.url()); });
          page.on("requestfailed", r => {
            if (!DROPPED.test(r.failure()?.errorText ?? "")) return;
            if (kept) return void late.push(`${name}: ${r.url()}`);
            if (dropped) return;
            dropped = r.url();
            onDrop(new Error(`dropped ${dropped}`));
          });
          await page.addInitScript(readers, root);
          if (setup) await page.addInitScript(setup);
          if (init) await page.addInitScript(init);
          if (answer) await page.route(data, route => h.answer(route, answer));
          /** Records what the page reported, under name, and closes it; except lets some reports go. */
          const close = async (except = () => false) => {
            // A refetch may still be on its way through a route: let it go, or its failed fetch ends the run.
            await page.unrouteAll({ behavior: "ignoreErrors" });
            const csp = await page.evaluate(() => window.__csp ?? []).catch(() => []);
            for (const v of csp) reported.push(`${name}: CSP ${v}`);
            for (const e of page.errors) if (!except(e)) reported.push(`${name}: ${e}`);
            await ctx.close();
          };
          page.done = except => close(except);
          try {
            const loading = (async () => { await page.goto(`${BASE}${path}`); await ready(page); })();
            loading.catch(() => {}); // after a drop it fails on the closed page, unheard
            await Promise.race([loading, drop]);
            if (!dropped) { kept = true; return page; }
          } catch (e) {
            if (!dropped) throw e;
          }
          // Only the drops of a discarded load go unreported: whatever else it logged still fails the run.
          await close(e => e.startsWith("console: Failed to load resource:") && DROPPED.test(e));
          if (load === LOADS) throw new Error(`${name}: the demo server kept dropping the connection on each of ${LOADS} loads of ${path}, last ${dropped}`);
          await sleep(500 * load);
        }
      },
      /** With SHOTS=<dir>, a screenshot of the element at root, as <dir>/<file>.png. */
      async shot(page, root, file) {
        if (!SHOTS) return;
        mkdirSync(SHOTS, { recursive: true });
        await page.locator(root).screenshot({ path: join(SHOTS, `${file}.png`) });
      },
    };
    await check(h);
    expect(reported, "CSP violations, console errors and page errors").toEqual([]);
  } catch (error) {
    if (late.length) console.error(`The demo server dropped ${late.join(", ")}`);
    throw error;
  }
}
