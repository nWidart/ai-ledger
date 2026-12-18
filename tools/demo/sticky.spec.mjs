// Checks in a real browser that no page keeps more than two bars stuck to the top, the nav and the scope bar, at 1440 x 900 and
// 390 x 844, on every page and Activity's Judgments view, once scrolled; that the scope bar sits right under the nav; that the
// narrow bar is one row and the page has no sideways scroll at 390 x 844, with a picked project and its Overview link both in sight;
// and that Errors' type header and example bar stick under both bars. A page bar is an element with position sticky or fixed, stuck at its top, at least 60% of the window wide:
// Errors' type header and example bar stay inside the detail pane, which is half the window at 1440.
import { expect, test } from "./fixture.mjs";

const SIZES = [[1440, 900], [390, 844]];
const PAGES = ["/live", "/limits?range=30", "/usage?range=30", "/usage?view=judgments&range=30", "/cost?range=30", "/models?range=30", "/context?range=30", "/errors?range=30",
  "/project?project=atlas-api&range=30"];

/** The page bars stuck to the top after a scroll to y, and the two bars' boxes. */
const read = (page, y) => page.evaluate(y => {
  scrollTo(0, y);
  const bars = [...document.querySelectorAll("body *")].filter(el => {
    const cs = getComputedStyle(el);
    if (cs.position !== "sticky" && cs.position !== "fixed") return false;
    const r = el.getBoundingClientRect(), top = parseFloat(cs.top);
    if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight / 3 || Number.isNaN(top) || Math.abs(r.top - top) > 1) return false;
    return r.width >= innerWidth * .6;
  }).map(el => el.className || el.tagName);
  const box = s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom } : null; };
  return { bars, nav: box(".appnav"), scope: box(".scopebar"), wide: document.documentElement.scrollWidth - innerWidth, scrolled: scrollY };
}, y);

for (const [width, height] of SIZES) {
  for (const path of PAGES) {
    test(`Sticky bars at ${width}x${height} on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      // The Project page loads its blocks independently. Wait for those too before measuring scroll.
      await page.locator("main#content.wrap:not([aria-busy=true]):not(:has(.panel[aria-busy=true]))").waitFor();
      await page.locator(".scopebar").waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const y of [400, 1200, 100000]) {
        const r = await read(page, y);
        const what = `${width}x${height} ${path} scrolled to ${Math.round(r.scrolled)}px`;
        const line = `${what}: ${r.bars.length} bars stuck (${r.bars.join(", ")})`;
        expect.soft(r.bars.length, line).toBeLessThanOrEqual(2);
        expect.soft(Math.abs(r.scope.top - r.nav.bottom), line).toBeLessThanOrEqual(1);
        if (width < 600) expect.soft(r.scope.bottom - r.scope.top, line).toBeLessThanOrEqual(r.nav.bottom - r.nav.top + 1);
        expect.soft(r.wide, line).toBeLessThanOrEqual(0);
      }
    });
  }
}

test("Project and Overview fit on one row with Filters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cost?project=atlas-api&range=30");
  await page.locator(".scopebar .filters-brief").waitFor();
  const n = await page.evaluate(() => {
    const r = s => { const e = document.querySelector(s); return e && { ...e.getBoundingClientRect().toJSON(), cut: e.scrollWidth > e.clientWidth }; };
    return { button: r(".scopebar-toggle"), chip: r(".scopebar-chip"), name: r(".scopebar-chip > span:last-child"), brief: r(".scopebar .filters-brief") };
  });
  const phoneLine = `390x844 /cost with atlas-api: Filters ${Math.round(n.button.left)}-${Math.round(n.button.right)}px, project ${n.chip ? `${Math.round(n.chip.left)}-${Math.round(n.chip.right)}px${n.name.cut ? " (cut)" : ""}` : "missing"}, Overview ${n.brief ? `${Math.round(n.brief.left)}-${Math.round(n.brief.right)}px` : "missing"}`;
  const row = n.chip && n.brief && [n.chip, n.brief].every(e => Math.abs(e.top + e.height / 2 - (n.button.top + n.button.height / 2)) < 4);
  expect(row && !n.name.cut && n.brief.right <= 390 - 16 && n.chip.right <= n.brief.left, phoneLine).toBeTruthy();
});

test("Errors type header and example bar stack under both bars", async ({ page }) => {
  await page.goto("/errors?range=30");
  await page.locator(".pg-errors .types .tbtn").first().click(); // the busiest type
  await page.locator("#detail .exbar").waitFor();
  for (const past of [200, 600]) {
    const e = await page.evaluate(past => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      // `past` px past where the example bar starts to stick, under the bars and the type header.
      scrollTo(0, r("#detail .exbar").top + scrollY - r(".scopebar").bottom - r("#detail .dhead").height + past);
      return { scope: r(".scopebar").bottom, dhead: r("#detail .dhead"), exbar: r("#detail .exbar"), end: r("#detail").bottom };
    }, past);
    const line = `1440x900 /errors, ${past}px into the detail: bars end at ${Math.round(e.scope)}px, type header at ${Math.round(e.dhead.top)}-${Math.round(e.dhead.bottom)}px, example bar at ${Math.round(e.exbar.top)}px, detail ends at ${Math.round(e.end)}px`;
    expect.soft(e.end, line).toBeGreaterThanOrEqual(e.exbar.bottom + 100);
    expect.soft(Math.abs(e.dhead.top - e.scope), line).toBeLessThanOrEqual(1);
    expect.soft(Math.abs(e.exbar.top - e.dhead.bottom), line).toBeLessThanOrEqual(1);
  }
});
