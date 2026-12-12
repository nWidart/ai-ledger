// Checks Live's layout in a real browser, which the jsdom tests cannot lay out. At 1440 x 900, 1280 x 800, 760 x 900 and
// 390 x 844: no rail entry's state tag is cut while its project still shows, or reaches the context or past the card, the
// rail entries share one height and so do the Wall tiles, hovering each `?` in the strip moves none of its figures,
// wheeling the event list back to its foot turns Follow on again, as does one jump to the foot after the rows grew with
// Follow off, the Full text warning moves nothing and is gone after 7 s, and the pulse's readout stays on the screen with
// no horizontal scroll. On desktop the 10 min pulse is at least 200px wide; at 1440 x 900 the stream is wider than 798px
// and the rail holds the sessions without scrolling; at 390 x 844 the page has no horizontal scroll and the first event is
// on the first screen, and the strip of the session running the long MCP tool does not scroll it either. On every Wall
// no part of a tile's top row, pinned or not, passes the tile. On the Wall it pins two sessions and measures them.
// The live list and sessions are answered from the web tests' fixtures (12 sessions with real shapes: long titles, a long
// MCP tool, here given a longer name still, a 30-character branch), so the figures do not depend on a replay. Each session gets its own detail: its list
// entry over the Claude Code or Codex fixture, with that fixture's events repeated enough times for the stream to scroll.
import { expect, fixture, test } from "./fixture.mjs";

const list = fixture("live.ts"), claude = fixture("live-session.ts"), codex = fixture("live-session-codex.ts");
// The MCP tool a session runs, by the longest name the real app showed: too long for a rail entry, which must cut it.
const mcp = list.sessions.find(s => s.state.kind === "tool" && s.state.tool?.startsWith("mcp__"));
mcp.state = { ...mcp.state, tool: "mcp__t3-code__t3_environment_preferences_update" };
mcp.errors = 3; // and errors, so its tile's top row holds the state, the badge and Pinned at once
/** The active list, with or without query string; not /api/live/session or /api/live/events. */
const LIST = /\/api\/live(\?|$)/;
const shift = (ts, sec) => ts && new Date(Date.parse(ts) - sec * 1000).toISOString();
/** Session i's detail: its list entry over its source's fixture, the fixture's events copied 4 + i times, each copy a
 *  minute before the last, so no two sessions show the same stream. */
const details = new Map(list.sessions.map((entry, i) => {
  const base = entry.source === "codex" ? codex : claude;
  const events = Array.from({ length: 4 + i }, (_, j) => base.events.map(e => j === 0 ? e : {
    ...e, key: `${e.key}~${j}`, ...(e.id ? { id: `${e.id}~${j}` } : {}), ts: shift(e.ts, j * 60),
    ...(e.start ? { start: shift(e.start, j * 60) } : {}), ...(e.end ? { end: shift(e.end, j * 60) } : {}),
  })).reverse().flat();
  return [entry.session_id, { ...base, ...entry, events }];
}));
const answer = route => {
  const id = new URL(route.request().url()).searchParams.get("id");
  return route.fulfill({ json: details.get(id) ?? { ...claude, session_id: id } });
};

test.beforeEach(async ({ page }) => {
  await page.route(LIST, route => route.fulfill({ json: list }));
  await page.route(/\/api\/live\/session\?/, answer);
});

async function open(page, width, height, path, wait = ".stream .ev") {
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await page.locator(wait).first().waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
}

const measure = page => page.evaluate(() => {
  const r = el => el && el.getBoundingClientRect(), stream = document.querySelector(".pg-live .main .stream, .pg-live .pin .stream");
  // The first event the stream's box shows: Follow scrolls the box to its newest rows.
  const rail = document.querySelector(".pg-live .rail"), ev = [...document.querySelectorAll(".pg-live .stream .ev")].find(e => r(e).bottom > r(stream).top);
  const d = document.documentElement;
  return {
    stream: Math.round(r(stream).width), streamTop: Math.round(r(stream).top),
    // What the sessions need: the rail's children (heading, groups, footer) stacked, not scrollHeight, which is never less than
    // the room the rail has, so it would hide how much is to spare.
    railRoom: rail ? rail.clientHeight : null,
    railContent: rail ? Math.round([...rail.children].reduce((a, c) => a + c.getBoundingClientRect().height, 0)) : null,
    firstEvent: { top: Math.round(r(ev).top), bottom: Math.round(r(ev).bottom) },
    hscroll: d.scrollWidth > d.clientWidth, clientWidth: d.clientWidth,
  };
});
/** The distinct rounded heights of the elements sel matches. */
const heights = (page, sel) => page.evaluate(s => [...new Set([...document.querySelectorAll(s)].map(e => Math.round(e.getBoundingClientRect().height)))], sel);
const rects = page => page.evaluate(() => [...document.querySelectorAll(".pg-live .strip b")].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round).join(","); }));

const n = list.sessions.length;
for (const [width, height] of [[1440, 900], [1280, 800], [760, 900], [390, 844]]) {
  const at = `${width}x${height}`, phone = width < 721;
  test(`Live stream at ${at}`, async ({ page }) => {
    await page.clock.install();
    await open(page, width, height, "/live?session=s1");
    const m = await measure(page);

    if (width === 1440) {
      const spare = m.railRoom - m.railContent;
      // The spec asks for 8 sessions without scrolling; the list holds more, so the entries past the 8th may overflow.
      const entry = await page.evaluate(() => document.querySelector(".pg-live .rail button[data-session]")?.getBoundingClientRect().height ?? 0);
      expect.soft(-spare, "rail holds at least eight sessions").toBeLessThanOrEqual(Math.max(0, n - 8) * entry);
      // The width the stream had beside the agent panel, which this layout must beat (live-dashboard spec: Stream width).
      expect.soft(m.stream).toBeGreaterThan(798);
    }
    const status = page.locator(".pg-live .status-toggle");
    const strip = page.locator(".pg-live .strip");
    if (phone) {
      expect.soft(m.hscroll).toBe(false);
      expect.soft(m.firstEvent.top).toBeGreaterThanOrEqual(0);
      expect.soft(m.firstEvent.bottom).toBeLessThanOrEqual(height);
      await expect(page.locator(".pg-live .latest")).toBeInViewport({ ratio: 1 });
      await expect(strip).toBeHidden();
      await status.press("Enter");
      await expect(strip).toBeVisible();
    }

    // The rail: a state tag cut only once its project is gone, never reaching the context or past its card; every entry
    // one height.
    const { cut, over } = await page.evaluate(() => {
      const r = { cut: [], over: [] };
      for (const b of document.querySelectorAll(".pg-live .rail button[data-session]")) {
        const st = b.querySelector(".sub .state"), s = st.getBoundingClientRect(), ctx = b.querySelector(".ctx")?.getBoundingClientRect();
        const proj = b.querySelector(".sub .proj")?.getBoundingClientRect().width ?? 0, name = st.textContent;
        if (st.scrollWidth > st.clientWidth && proj > 0) r.cut.push(name);
        if (s.right > b.getBoundingClientRect().right || (ctx && s.right > ctx.left)) r.over.push(name);
      }
      return r;
    });
    const rail = await heights(page, ".pg-live .rail button[data-session]");
    expect.soft(cut, "state tags cut beside a project").toEqual([]);
    expect.soft(over, "state tags overlapping context or leaving the card").toEqual([]);
    expect.soft(rail, "rail entry heights").toHaveLength(1);

    // The strip: hovering a `?` opens its tip over the page, moving no figure; the pulse fills its column on desktop.
    const before = await rects(page), tips = await page.locator(".pg-live .strip .tt").all();
    expect(tips.length).toBeGreaterThan(0);
    for (const tip of tips) {
      await tip.hover();
      await page.locator(".pg-live .strip .tt-pop").waitFor();
      expect.soft(await rects(page), await tip.getAttribute("aria-label")).toEqual(before);
      await page.mouse.move(0, 0);
      await page.locator(".pg-live .strip .tt-pop").waitFor({ state: "hidden" });
    }
    const pulse = await page.evaluate(() => Math.round(document.querySelector(".pg-live .strip .pulse")?.getBoundingClientRect().width ?? 0));
    if (!phone) expect.soft(pulse).toBeGreaterThanOrEqual(200);
    if (phone) {
      await status.press("Space");
      await expect(strip).toBeHidden();
    }

    // Follow: a wheel up turns it off; wheeling back to the foot turns it on.
    const box = page.locator(".pg-live .main .stream");
    const follow = page.getByRole("checkbox", { name: "Follow" });
    expect(await box.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThanOrEqual(50);
    await expect(follow).toBeChecked();
    await box.hover();
    await page.mouse.wheel(0, -400);
    await expect(follow).not.toBeChecked();
    await page.mouse.wheel(0, 600);
    await expect(follow).toBeChecked();

    // Grow the last row while Follow is off. Give the ResizeObserver a frame to see the new
    // scroll range before jumping to its foot in a single scroll, as End or the scrollbar would.
    await page.mouse.wheel(0, -400);
    await expect(follow).not.toBeChecked();
    await box.evaluate(async el => {
      const row = [...el.querySelectorAll(".ev")].at(-1);
      row.style.paddingBottom = "600px";
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      el.scrollTop = el.scrollHeight;
    });
    await expect(follow).toBeChecked();
    await box.evaluate(el => { [...el.querySelectorAll(".ev")].at(-1).style.paddingBottom = ""; });
    await page.mouse.move(0, 0);

    // Advance the page's clock through the warning's lifetime without sleeping in the worker.
    await page.getByRole("checkbox", { name: "Full text" }).check();
    const warning = page.locator(".pg-live .ft-warn");
    await expect(warning).toBeVisible();
    expect.soft((await measure(page)).streamTop, "Full text warning moves the stream").toBe(m.streamTop);
    await page.clock.fastForward(7000);
    await expect(warning).toHaveCount(0);

    {  // the pulse's readout, opened by keyboard on its last minute, stays on the screen
      if (phone) await status.press("Enter");
      await page.locator(".pg-live .strip .pulse .chart").focus();
      await page.keyboard.press("End");
      await page.locator(".pg-live .pulse .readout").waitFor();
      const ro = await measure(page), r = await page.evaluate(() => { const el = document.querySelector(".pg-live .pulse .readout"), r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), text: el.textContent }; });
      expect.soft(r.text).toBeTruthy();
      expect.soft(ro.hscroll).toBe(false);
      expect.soft(r.left).toBeGreaterThanOrEqual(0);
      expect.soft(r.right).toBeLessThanOrEqual(ro.clientWidth);
    }
  });

  test(`Live wall at ${at}`, async ({ page: wall }) => {
    await open(wall, width, height, "/live?view=wall", ".pg-live .tile");
    const tiles = await heights(wall, ".pg-live .tile");
    expect.soft(tiles, "wall tile heights").toHaveLength(1);

    // A tile's top row, pinned or not: nothing in it passes the tile's right edge. s6 runs the long MCP tool and is pinned;
    // the others are not.
    await open(wall, width, height, "/live?view=wall&pin=s6", ".pg-live .tile");
    const topOver = await wall.evaluate(() => {
      const r = { pinned: 0, over: [] };
      for (const t of document.querySelectorAll(".pg-live .tile")) {
        const edge = t.getBoundingClientRect().right, pinned = t.classList.contains("pinned");
        for (const c of t.querySelector(".top").children) {
          if (c.getBoundingClientRect().right > edge + 0.5) r.over.push(`${t.dataset.session}${pinned ? " (pinned)" : ""}: ${c.className}`);
        }
        if (pinned) r.pinned++;
      }
      return r;
    });
    expect(topOver.pinned).toBeGreaterThan(0);
    expect(topOver.over, "top row passes the tile edge").toEqual([]);
  });

  if (phone) {
    test("Long MCP tool on a phone", async ({ page: long }) => {
      await open(long, width, height, "/live?session=s6");
      await long.locator(".pg-live .status-toggle").click();
      await expect(long.locator(".pg-live .strip .now")).toBeVisible();
      const lm = await measure(long);
      expect.soft(lm.hscroll).toBe(false);
      const pill = await long.evaluate(() => Math.round(document.querySelector(".pg-live .strip .now").getBoundingClientRect().height));
      expect.soft(pill).toBeLessThanOrEqual(80);
      expect.soft(lm.firstEvent.bottom).toBeLessThanOrEqual(height);
    });
  }
}

test("Two pinned streams fit on the wall", async ({ page: wall }) => {
  await open(wall, 1440, 900, "/live?view=wall&pin=s1,s2", ".pg-live .pin .stream .ev");
  await expect(wall.locator(".pg-live .pin .stream")).toHaveCount(2);
  const hs = await wall.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(hs).toBe(false);
});
