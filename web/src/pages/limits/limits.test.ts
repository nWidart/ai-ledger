import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LimitHistoryRow, LimitWindow, LimitsAlert, LimitsPayload } from "../../api";
import limits from "../../__fixtures__/limits";
import { usd } from "../../format";
import { alertKey, alertText, barKey, barName, caption, capText, CHART_ROWS, chartRows, closedWindow, coneCrosses, hasScenario, headroom, historyStrips, paceRates, planName, safeAt, safePace, span, status, STRIP_BARS, stripNote, stripSummary, windowNotes, nearestPoint, pace, readPoints, readText, recentText, shareText, surfacesText, tipPlace, usedHint, usedHref, usedRange, usedRangeName, whenDay } from "./limits";

const claude = (limits as LimitsPayload).windows[0]!;
const win = (over: Partial<LimitWindow>): LimitWindow => ({ ...claude, ...over });
const past = [
  { t: "2026-11-07T10:00:00.000Z", pct: 40, measured: true },
  { t: "2026-11-07T11:00:00.000Z", pct: 42, measured: false },
];
const curve = [
  { t: "2026-11-07T11:00:00.000Z", mid: 42, lo: 42, hi: 42, recent: null }, // "now" again, as the payload sends it
  { t: "2026-11-07T12:00:00.000Z", mid: 50, lo: 45.04, hi: 60.46, recent: null },
  { t: "2026-11-07T13:00:00.000Z", mid: 58, lo: 58, hi: 58, recent: 72.34 },
];
const fc = (c: typeof curve) => ({ ...claude.forecast!, curve: c });

describe("planName", () => {
  it("keeps the tier: its multiplier, or the tier itself in brackets", () => {
    expect(planName("max/default_claude_max_20x")).toBe("max 20x");
    expect(planName("pro/default_claude_ai")).toBe("pro (default_claude_ai)");
    expect(planName("plus")).toBe("plus");
    expect(planName(null)).toBeNull();
  });
});

describe("readPoints", () => {
  it("lists the past points, then the forecast points after now, with no duplicate at now", () => {
    const pts = readPoints(win({ series: past, forecast: fc(curve) }));
    expect(pts.map(p => [p.kind, p.t.slice(11, 13)])).toEqual([["past", "10"], ["past", "11"], ["forecast", "12"], ["forecast", "13"]]);
    expect(readPoints(win({ series: [], forecast: fc(curve) }))).toHaveLength(3); // no past point: the whole curve
  });
});

describe("nearestPoint", () => {
  const pts = readPoints(win({ series: past, forecast: fc(curve) }));
  const at = (h: number) => Date.parse(`2026-11-07T${String(h).padStart(2, "0")}:00:00.000Z`);

  it("finds the point nearest in time, clamping beyond either end", () => {
    expect(nearestPoint(pts, at(10) + 20 * 60000)).toBe(0);
    expect(nearestPoint(pts, at(10) + 40 * 60000)).toBe(1);
    expect(nearestPoint(pts, at(12) + 10 * 60000)).toBe(2);
    expect(nearestPoint(pts, at(1))).toBe(0);
    expect(nearestPoint(pts, at(23))).toBe(3);
  });
});

describe("readText", () => {
  const [a, b] = readPoints(win({ series: past, forecast: fc(curve) }));
  const f = readPoints(win({ series: past, forecast: fc(curve) }));

  it("reads a past point as time, percent and measured or estimated, and a forecast point with its likely range, at most one decimal", () => {
    expect(readText(a!)).toBe(`${whenDay(past[0]!.t)} · 40% · measured`);
    expect(readText(b!)).toBe(`${whenDay(past[1]!.t)} · 42% · estimated`);
    expect(readText(f[2]!)).toBe(`${whenDay(curve[1]!.t)} · forecast 50% (45–60.5%)`);
  });

  it("leaves out the range when low and high read the same, and adds the last-24-hours line when it is drawn and the point has one", () => {
    expect(readText(f[3]!, true)).toBe(`${whenDay(curve[2]!.t)} · forecast 58% · last 24 h pace 72.3%`);
    expect(readText(f[3]!)).toBe(`${whenDay(curve[2]!.t)} · forecast 58%`); // the line is not drawn: the readout does not name it
    expect(readText(f[2]!, true)).not.toMatch(/last 24 h/); // drawn, but this point has none
  });
});

describe("safePace", () => {
  // Wed noon at 40%, resetting Sun noon: four days to cover 60 points.
  const now = "2026-11-04T12:00:00.000Z", w = win({ current: 40, at_limit: false, start: "2026-10-31T12:00:00.000Z", resets_at: "2026-11-08T12:00:00.000Z" });

  it("runs straight from now at the percent used now to 100% at the reset", () => {
    expect(safePace(w, now)).toEqual({ from: { t: now, v: 40 }, to: { t: w.resets_at, v: 100 } });
    const line = safePace(w, now);
    expect(safeAt(line, "2026-11-06T12:00:00.000Z")).toBeCloseTo(70); // halfway in time, halfway to 100%
    expect(safeAt(line, w.resets_at)).toBe(100);
    expect(safeAt(line, "2026-11-04T11:00:00.000Z")).toBeNull(); // before now
    expect(safeAt(null, now)).toBeNull();
    // No line for a window at its limit, with no reading, at 100%, closed, or past its reset.
    expect(safePace({ ...w, at_limit: true }, now)).toBeNull();
    expect(safePace({ ...w, current: null }, now)).toBeNull();
    expect(safePace({ ...w, current: 100 }, now)).toBeNull();
    expect(safePace(w, null)).toBeNull();
    expect(safePace(w, w.resets_at)).toBeNull();
  });
});

describe("coneCrosses", () => {
  const f = claude.forecast!;
  it("tints the cone when its high bound reaches 100% before the reset, even when the middle resets first, and not otherwise", () => {
    expect(coneCrosses(win({ at_limit: false, forecast: { ...f, hits_at: null, hits_at_early: "2026-11-08T00:00:00.000Z", at_reset: 92 } }))).toBe(true);
    expect(coneCrosses(win({ at_limit: false, forecast: { ...f, hits_at: "2026-11-08T00:00:00.000Z", hits_at_early: "2026-11-07T00:00:00.000Z" } }))).toBe(true);
    // neutral when the high bound stays under 100%, without a forecast, and at the limit
    expect(coneCrosses(win({ at_limit: false, forecast: { ...f, hits_at: null, hits_at_early: null, hits_at_late: null } }))).toBe(false);
    expect(coneCrosses(win({ at_limit: false, forecast: null }))).toBe(false);
    expect(coneCrosses(win({ at_limit: true }))).toBe(false);
  });
});

describe("card header and footer", () => {
  const f = claude.forecast!;
  it("states one status: runs out, at its limit, about N% at reset, or no forecast", () => {
    expect(status(win({ at_limit: false, forecast: { ...f, hits_at: "2026-11-07T14:00:00.000Z" } }))).toEqual({ text: `runs out ${whenDay("2026-11-07T14:00:00.000Z")}`, out: true });
    expect(status(win({ at_limit: true }))).toEqual({ text: `at its limit until ${whenDay(claude.resets_at)}`, out: true });
    expect(status(win({ at_limit: false, forecast: { ...f, hits_at: null, at_reset: 99.7 } }))).toEqual({ text: "about 99% at reset", out: false });
    expect(status(win({ at_limit: false, forecast: null }))).toEqual({ text: "no forecast", out: false });
  });

  it("gives headroom as the percent left and the time to reset", () => {
    expect(headroom(win({ current: 20, resets_at: "2026-11-09T12:00:00.000Z" }), "2026-11-06T00:00:00.000Z")).toBe("80% left · resets in 3d 12h");
  });

  it("compares the forecast's pace with the safe pace, per day or per hour, and has none at the limit or without a forecast", () => {
    const behind = win({ at_limit: false, window_minutes: 10080, forecast: { ...f, pace_now: 10, pace_target: 80 / 3.5, pace: "behind" } });
    expect(paceRates(behind)).toEqual({ now: "10%/d", safe: "22.9%/d", hot: false });
    const hot = win({ at_limit: false, window_minutes: 10080, forecast: { ...f, pace_now: 18, pace_target: 7, pace: "ahead" } });
    expect(paceRates(hot)).toEqual({ now: "18%/d", safe: "7%/d", hot: true });
    const hour = win({ at_limit: false, window_minutes: 300, forecast: { ...f, pace_now: 48, pace_target: 480, pace: "behind" } });
    expect(paceRates(hour)).toEqual({ now: "2%/h", safe: "20%/h", hot: false });
    expect(paceRates(win({ at_limit: true }))).toBeNull();
    expect(paceRates(win({ at_limit: false, forecast: null }))).toBeNull();
    expect(paceRates(win({ at_limit: false, forecast: { ...f, pace_target: null } }))).toBeNull();
  });
});

describe("chartRows", () => {
  it("samples at most CHART_ROWS times from start to reset, plus now, in order and each once", () => {
    const w = (limits as LimitsPayload).windows[0]!, rows = chartRows(w, (limits as LimitsPayload).now);
    expect(rows.length).toBeLessThanOrEqual(CHART_ROWS + 1);
    expect(rows[0]!.p.t).toBe(w.series[0]!.t);
    expect(rows.filter(r => r.now)).toHaveLength(1);
    expect(rows.find(r => r.now)!.p.t).toBe(w.series.at(-1)!.t);
    const ts = rows.map(r => Date.parse(r.p.t));
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(new Set(ts).size).toBe(ts.length);
  });

  it("gives the safe pace on forecast rows only, and no row for a window with nothing to read", () => {
    const w = win({ series: past, forecast: fc(curve), current: 42, at_limit: false, start: "2026-11-07T10:00:00.000Z", resets_at: "2026-11-07T13:00:00.000Z" });
    const rows = chartRows(w, "2026-11-07T11:00:00.000Z");
    expect(rows.map(r => [r.p.kind, r.now, r.safe == null ? null : Math.round(r.safe)])).toEqual([
      ["past", false, null], ["past", true, null], ["forecast", false, 71], ["forecast", false, 100]]);
    expect(chartRows(win({ series: [], forecast: null }), null)).toEqual([]);
  });
});

describe("tipPlace", () => {
  const box = { w: 300, h: 168 }, tip = { w: 120, h: 20 };

  it("keeps the tip inside the box: right of the point, flipped left near the right edge, at the origin when wider than the box", () => {
    expect(tipPlace(box, tip, { x: 0, y: 60 })).toEqual({ left: 14, top: 50 });
    expect(tipPlace(box, tip, { x: -40, y: 60 }).left).toBe(0);
    expect(tipPlace(box, { w: 200, h: 20 }, { x: 150, y: 60 }).left).toBe(0); // flipped: 150 - 14 - 200 would be negative
    expect(tipPlace(box, tip, { x: 200, y: 60 }).left).toBe(66); // 200 - 14 - 120
    expect(tipPlace(box, tip, { x: 300, y: 60 }).left).toBe(166);
    expect(tipPlace(box, tip, { x: 900, y: 60 }).left).toBe(180); // box.w - tip.w
    expect(tipPlace(box, { w: 500, h: 20 }, { x: 150, y: 60 }).left).toBe(0);
    expect(tipPlace({ w: 100, h: 168 }, { w: 500, h: 20 }, { x: 99, y: 60 }).left).toBe(0);
    // and from the top and the bottom of the box
    expect(tipPlace(box, tip, { x: 100, y: 3 }).top).toBe(0);
    expect(tipPlace(box, tip, { x: 100, y: 400 }).top).toBe(148);
    expect(tipPlace({ w: 300, h: 10 }, tip, { x: 100, y: 5 }).top).toBe(0);
  });
});

describe("recentText", () => {
  const f = claude.forecast!;
  const hot = win({ at_limit: false, forecast: { ...f, recent_pace: 20, recent_hits_at: "2026-11-07T20:00:00.000Z", recent_at_reset: null } });
  const calm = win({ at_limit: false, forecast: { ...f, recent_pace: 3, recent_hits_at: null, recent_at_reset: 41.26 } });

  it("says when the last 24 hours reach 100%, or where they stand at the reset, and nothing at the limit, without a forecast or without a scenario", () => {
    expect(recentText(hot)).toBe(`If the last 24 hours continue: reaches 100% at ${whenDay("2026-11-07T20:00:00.000Z")}`);
    expect(recentText(calm)).toBe("If the last 24 hours continue: about 41% at its reset");
    expect(recentText({ ...hot, at_limit: true })).toBeNull();
    expect(recentText(win({ forecast: null }))).toBeNull();
    expect(recentText(win({ at_limit: false, forecast: { ...f, recent_pace: null, recent_hits_at: null, recent_at_reset: null } }))).toBeNull();
  });
});

describe("hasScenario", () => {
  it("is true when a curve point carries the last-24-hours value, even for a window at its limit, and false without a forecast or when no point carries it", () => {
    expect(hasScenario(win({ forecast: fc(curve) }))).toBe(true);
    expect(hasScenario(win({ at_limit: true, forecast: fc(curve) }))).toBe(true);
    expect(hasScenario(win({ forecast: null }))).toBe(false);
    expect(hasScenario(win({ forecast: fc(curve.map(p => ({ ...p, recent: null }))) }))).toBe(false);
  });
});

describe("a percent at the reset never reads 100 unless it is 100", () => {
  const f = claude.forecast!;
  const reset = (at: number, low = at, high = at, rest: Partial<typeof f> = {}) => win({ at_limit: false,
    forecast: { ...f, hits_at: null, hits_at_early: null, hits_at_late: null, at_reset: at, at_reset_low: low, at_reset_high: high, recent_pace: 3, recent_hits_at: null, recent_at_reset: at, ...rest } });

  it("reads 99% for 99.9 and 99.5, 100% for 100 and what num reads for the rest", () => {
    expect(recentText(reset(99.9))).toBe("If the last 24 hours continue: about 99% at its reset");
    expect(recentText(reset(99.5))).toBe("If the last 24 hours continue: about 99% at its reset");
    expect(recentText(reset(100))).toBe("If the last 24 hours continue: about 100% at its reset");
    expect(recentText(reset(66.4))).toBe("If the last 24 hours continue: about 66% at its reset");
    expect(caption(reset(99.9))).toBe("Resets first at about 99%");
    expect(caption(reset(99.9, 97.2, 99.9))).toBe("Resets first at about 99% (97–99%)");
    expect(caption(reset(100))).toBe("Resets first at about 100%");
    expect(caption(reset(66.4, 60.2, 80))).toBe("Resets first at about 66% (60–80%)");
  });

  it("never says nothing would go unused from a value below 100", () => {
    const verdict = (at: number) => pace(reset(at, at, at, { pace: "behind", pace_target: 10 }), (limits as LimitsPayload).now).verdict;
    expect(verdict(99.9)).toBe("behind pace: about 1% would go unused");
    expect(verdict(66.4)).toBe("behind pace: about 34% would go unused");
    expect(verdict(100)).toBe("behind pace: about 0% would go unused");
  });
});

describe("what used this window", () => {
  const now = "2026-11-06T12:00:00.000Z", zone = process.env.TZ;
  // The window's start at the beginning of the date that makes it `dates` local dates through today, inclusive.
  const began = (dates: number) => win({ start: new Date(Date.UTC(2026, 10, 6 - (dates - 1))).toISOString() });
  beforeAll(() => { process.env.TZ = "UTC"; });
  afterAll(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

  it("picks the smallest range preset that covers every date from the window's start", () => {
    expect([1, 7].map(n => usedRange(began(n), now))).toEqual([7, 7]);
    expect([8, 14].map(n => usedRange(began(n), now))).toEqual([14, 14]);
    expect([15, 30].map(n => usedRange(began(n), now))).toEqual([30, 30]);
    expect([31, 90].map(n => usedRange(began(n), now))).toEqual([90, 90]);
    expect([91, 400].map(n => usedRange(began(n), now))).toEqual([0, 0]);
    expect([usedRangeName(7), usedRangeName(0)]).toEqual(["last 7 days", "all time"]); // as the links name it
  });

  it("counts calendar dates, as Cost's range does: 7 days and 0 hours ago starts a date Cost's 7 days leave out", () => {
    // Cost's last 7 days begin at Oct 31 00:00: a window that began Oct 30 at noon is in 8 dates, so it needs 14.
    expect(usedRange(win({ start: "2026-10-30T12:00:00.000Z" }), now)).toBe(14);
    expect(usedRange(win({ start: "2026-10-30T23:59:00.000Z" }), now)).toBe(14);
    expect(usedRange(win({ start: "2026-10-31T00:00:00.000Z" }), now)).toBe(7);
    expect(usedRange(win({ start: "2026-11-05T23:00:00.000Z" }), now)).toBe(7); // an hour into yesterday
  });

  it("reads the dates in the reader's zone", () => {
    process.env.TZ = "America/Los_Angeles";
    try {
      // Nov 5, 8 PM in Los Angeles; the window began Oct 30 at midnight there: 7 local dates, though 8 in UTC.
      expect(usedRange(win({ start: "2026-10-30T07:00:00.000Z" }), "2026-11-06T04:00:00.000Z")).toBe(7);
    } finally { process.env.TZ = "UTC"; }
    expect(usedRange(win({ start: "2026-10-30T07:00:00.000Z" }), "2026-11-06T04:00:00.000Z")).toBe(14);
  });

  it("links to Cost with the project, the range, the window's source and automated sessions, which the drawer counts", () => {
    const w = win({ provider: "codex", start: began(10).start });
    expect(usedHref(w, now, "ai-ledger")).toBe("/cost?project=ai-ledger&range=14&source=codex&auto=1");
    expect(usedHref(w, now)).toBe("/cost?range=14&source=codex&auto=1");
    expect(usedHref(win({ provider: "claude", start: began(200).start }), now, "a b&c")).toBe("/cost?project=a+b%26c&range=0&source=claude&auto=1");
  });

  it("hints with the top project and its share", () => {
    const row = { cost: 5, points: null };
    expect(usedHint({ total: 10, projects: [{ project: "ai-ledger", share: 0.54, ...row }], models: [] })).toBe("ai-ledger 54%");
    expect(usedHint({ total: 10, projects: [{ project: "tiny", share: 0.001, ...row }], models: [] })).toBe("tiny <1%");
    expect(usedHint({ total: 10000, projects: [{ project: "tiny", share: 0.0001, ...row }], models: [] })).toBe("tiny <1%"); // the payload's smallest share
    expect(usedHint({ total: 10, projects: [], models: [{ model: "m", share: 1, ...row }] })).toBeNull(); // no project to name
  });
});

describe("shareText", () => {
  it("says how much of the weekly allowance the limit is and how much is used through it, in whole percents, and nothing without a share", () => {
    expect(shareText(win({ weekly_share: { used: 21, allowance: 50 } })))
      .toBe("This limit is 50% of the weekly allowance; 21% of the weekly allowance is used through it");
    expect(shareText(win({ weekly_share: { used: 0, allowance: 100 } })))
      .toBe("This limit is 100% of the weekly allowance; 0% of the weekly allowance is used through it");
    expect(shareText(win({ weekly_share: { used: 20.6, allowance: 49.5 } }))).toBe("This limit is 50% of the weekly allowance; 21% of the weekly allowance is used through it");
    expect(shareText(win({ weekly_share: null }))).toBeNull();
  });
});

describe("surfacesText", () => {
  const rows = (...p: [string, number][]) => win({ surfaces: { as_of: "2026-11-06T11:20:00.000Z", rows: p.map(([label, percent]) => ({ key: label.toLowerCase(), label, percent })) } });

  it("says when one surface made all the use", () => {
    expect(surfacesText(rows(["Claude Code", 100], ["Chats", 0], ["Cowork", 0]))).toBe("All of this week's use so far came from Claude Code");
    expect(surfacesText(rows(["Claude Code", 0], ["Chats", 100]))).toBe("All of this week's use so far came from Chats");
    expect(surfacesText(rows(["Claude Code", 0.4], ["Chats", 0]))).toBe("All of this week's use so far came from Claude Code"); // the only one with use
  });

  it("lists the surfaces with use, most first", () => {
    expect(surfacesText(rows(["Claude Code", 40], ["Chats", 60], ["Cowork", 0], ["Other", 0]))).toBe("This week's use by surface: Chats 60%, Claude Code 40%");
    expect(surfacesText(rows(["Claude Code", 80], ["Chats", 15], ["Cowork", 5]))).toBe("This week's use by surface: Claude Code 80%, Chats 15%, Cowork 5%");
  });

  it("rounds to whole percents, and a surface that rounds to nothing reads <1%", () => {
    expect(surfacesText(rows(["Claude Code", 60.4], ["Chats", 39.2], ["Cowork", 0.4]))).toBe("This week's use by surface: Claude Code 60%, Chats 39%, Cowork <1%");
  });

  it("never says all from one surface while another has use, and never reads 100% beside it", () => {
    expect(surfacesText(rows(["Claude Code", 99.5], ["Chats", 0.5]))).toBe("This week's use by surface: Claude Code 99%, Chats 1%");
    expect(surfacesText(rows(["Claude Code", 99.9], ["Chats", 0.1]))).toBe("This week's use by surface: Claude Code 99%, Chats <1%");
    expect(surfacesText(rows(["Claude Code", 100], ["Chats", 0.2]))).toBe("This week's use by surface: Claude Code 99%, Chats <1%");
  });

  it("is null when every surface is 0, with no rows or without a breakdown", () => {
    expect(surfacesText(rows(["Claude Code", 0], ["Chats", 0]))).toBeNull();
    expect(surfacesText(rows())).toBeNull();
    expect(surfacesText(win({ surfaces: null }))).toBeNull();
  });
});

describe("past-window bars", () => {
  const row = (over: Partial<LimitHistoryRow>): LimitHistoryRow => ({
    provider: "claude", provider_label: "Claude Code", label: "weekly", limit_id: "weekly_all", scope: "", window_minutes: 10080, plan: "max",
    start: "2026-10-31T14:00:00.000Z", closed_at: "2026-11-07T14:00:00.000Z", resets_at: "2026-11-07T14:00:00.000Z", final: 82,
    hit: false, hit_minutes: null, early: false, reason: null, estimated: false, ...over });

  it("names a bar with every signal its colour and hatching carry", () => {
    expect(barName(row({}))).toBe(`Claude Code weekly, ended ${whenDay("2026-11-07T14:00:00.000Z")}: 82%`);
    expect(barName(row({ hit: true, hit_minutes: 200, final: 100, early: true, reason: "plan change from max to pro", estimated: true })))
      .toBe(`Claude Code weekly, ended ${whenDay("2026-11-07T14:00:00.000Z")}: 100%, hit its limit for 3h 20m, ended early by a plan change, estimated`);
    expect(barName(row({ hit: true }))).toMatch(/: 82%, hit its limit$/);
    expect(barName(row({ early: true, reason: "early reset" }))).toMatch(/, ended early by an early reset$/);
    expect(barName(row({ estimated: true }))).toMatch(/: 82%, estimated$/);
  });

  it("tells a window from another by its limit, start and reset", () => {
    expect(barKey(row({}))).not.toBe(barKey(row({ scope: "Fable" })));
    expect(barKey(row({}))).not.toBe(barKey(row({ start: "2026-11-07T14:00:00.000Z" })));
    expect(barKey(row({}))).not.toBe(barKey(row({ resets_at: "2026-11-07T15:00:00.000Z", closed_at: "2026-11-07T15:00:00.000Z" })));
    expect(barKey(row({}))).toBe(barKey(row({ final: 3, hit: true })));
  });

  it("makes one strip per limit: provider in the given order, longest window first, then scope", () => {
    const codex = { provider: "codex", provider_label: "Codex" };
    const rows = [row({ ...codex, label: "5-hour", limit_id: "codex_300", window_minutes: 300 }),
      row({ label: "weekly · Fable", limit_id: "weekly_scoped", scope: "Fable" }), row({ ...codex, label: "weekly", limit_id: "codex_10080" }),
      row({ label: "5-hour", limit_id: "five_hour", window_minutes: 300 }), row({}),
      row({ label: "weekly · Fable", limit_id: "weekly_scoped", scope: "Fable", closed_at: "2026-11-08T00:00:00.000Z" })];
    expect(historyStrips(rows, ["claude", "codex"]).map(s => [s.name, s.bars.length])).toEqual([
      ["Claude Code weekly", 1], ["Claude Code weekly · Fable", 2], ["Claude Code 5-hour", 1], ["Codex weekly", 1], ["Codex 5-hour", 1]]);
    expect(historyStrips(rows, ["codex", "claude"]).map(s => s.name)[0]).toBe("Codex weekly");
    expect(historyStrips(rows, ["claude"]).map(s => s.name).slice(-2)).toEqual(["Codex weekly", "Codex 5-hour"]); // an unlisted provider goes last
    expect(historyStrips([], ["claude"])).toEqual([]);
  });

  it("makes a strip per limit id, even when two limits read alike, and one strip of a limit whose label changed", () => {
    const a = row({ limit_id: "codex_a_10080" }), b = row({ limit_id: "codex_b_10080", closed_at: "2026-11-08T00:00:00.000Z" });
    const strips = historyStrips([a, b, row({ limit_id: "codex_a_10080", closed_at: "2026-10-31T00:00:00.000Z", start: "2026-10-24T00:00:00.000Z" })], ["claude"]);
    expect(strips.map(s => [s.key, s.name, s.bars.length, s.total])).toEqual([
      ["claude|codex_a_10080|", "Claude Code weekly", 2, 2], ["claude|codex_b_10080|", "Claude Code weekly", 1, 1]]);
    // One limit whose window length (and label) changed: one strip, named as its newest window is, and one cap for all of it.
    const old = row({ label: "daily", window_minutes: 1440, start: "2026-10-01T00:00:00.000Z", closed_at: "2026-10-02T00:00:00.000Z" });
    const [one, ...rest] = historyStrips([old, row({})], ["claude"]);
    expect([rest.length, one!.name, one!.bars.length]).toEqual([0, "Claude Code weekly", 2]);
    const many = Array.from({ length: 70 }, (_, i) => row({ limit_id: i < 35 ? "a" : "b", closed_at: new Date(Date.UTC(2026, 0, 2 + i)).toISOString(), start: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }));
    expect(historyStrips(many, ["claude"]).map(s => [s.bars.length, s.total])).toEqual([[35, 35], [35, 35]]); // one limit cannot crowd out the other
  });

  it("runs a strip oldest to newest, whatever order the history came in", () => {
    const days = [3, 1, 2].map(d => row({ start: `2026-10-0${d}T00:00:00.000Z`, closed_at: `2026-10-0${d + 1}T00:00:00.000Z` }));
    expect(historyStrips(days, ["claude"])[0]!.bars.map(h => h.closed_at.slice(8, 10))).toEqual(["02", "03", "04"]);
  });

  it("keeps the most recent bars of a long history, and says so, and counts every hit in the range, not only the bars shown", () => {
    const many = Array.from({ length: 70 }, (_, i) => row({ hit: i < 5 || i === 69, start: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), closed_at: new Date(Date.UTC(2026, 0, 2 + i)).toISOString() }));
    const [strip] = historyStrips(many, ["claude"]);
    expect([strip!.bars.length, strip!.total, STRIP_BARS]).toEqual([60, 70, 60]);
    expect(strip!.bars[59]!.closed_at).toBe(many[69]!.closed_at);
    expect(strip!.bars[0]!.closed_at).toBe(many[10]!.closed_at);
    expect(stripNote(60, 70)).toBe("60 most recent of 70; the table lists all");
    expect(stripNote(60, 60)).toBeNull();
    expect([strip!.hits, strip!.provider, strip!.label]).toEqual([6, "claude", "weekly"]);
  });

  it("sums up a strip with its average left unused and its hits, and says what the average leaves out", () => {
    const [strip] = historyStrips([row({ hit: true }), row({ start: "2026-10-24T00:00:00.000Z", closed_at: "2026-10-31T00:00:00.000Z" })], ["claude"]);
    const u = { provider: "claude", provider_label: "Claude Code", label: "weekly", windows: 4, estimated: 1, early: 1, avg_unused: 60 };
    expect(stripSummary(strip!, [u])).toEqual({ text: "avg 60% unused · 1 hit",
      title: "Average share left unused at reset over 4 full-length windows, 1 estimated; left out: 1 window that ended early, by an early reset or a plan change." });
    expect(stripSummary({ ...strip!, hits: 0 }, [{ ...u, estimated: 0, early: 0 }])).toEqual({ text: "avg 60% unused · 0 hits",
      title: "Average share left unused at reset over 4 full-length windows." });
    expect(stripSummary(strip!, [{ ...u, windows: 0, avg_unused: null }]).text).toBe("no full-length windows · 1 hit");
    expect(stripSummary(strip!, [{ ...u, label: "5-hour" }]).text).toBe("no full-length windows · 1 hit"); // another limit's row
  });

  it("gives the chart a closed window: to its close, at its final percent, with no forecast", () => {
    const h = row({ hit: true, estimated: true, early: true, reason: "early reset", closed_at: "2026-11-05T00:00:00.000Z" });
    const w = closedWindow(h, past);
    expect([w.start, w.resets_at, w.current, w.forecast, w.series, w.at_limit]).toEqual([h.start, h.closed_at, 82, null, past, true]);
    expect(windowNotes(h)).toEqual(["at its limit", "ended early by an early reset", "estimated from counted usage"]);
    expect(windowNotes(row({}))).toEqual([]);
  });
});

describe("alertText", () => {
  const alert = (over: Partial<LimitsAlert>): LimitsAlert => ({ kind: "at_limit", provider: "claude", provider_label: "Claude Code", label: "weekly", current: 100,
    at: "2026-11-14T12:00:00.000Z", resets_at: "2026-11-14T12:00:00.000Z", measured: true, count: 1, ...over });
  it("says what each kind is, with the time in the page's format, and counts the other windows in alert", () => {
    expect(alertText(alert({}))).toBe(`Claude Code weekly is at its limit until ${whenDay("2026-11-14T12:00:00.000Z")}`);
    expect(alertText(alert({ kind: "runs_out", current: 64, at: "2026-11-13T08:00:00.000Z" }))).toBe(`Claude Code weekly is forecast to run out ${whenDay("2026-11-13T08:00:00.000Z")}`);
    expect(alertText(alert({ kind: "high", provider_label: "Codex", label: "5-hour", current: 93.4 }))).toBe("Codex 5-hour is at 93%");
    expect(alertText(alert({ kind: "high", current: 91, count: 2 }))).toBe("Claude Code weekly is at 91% (and 1 more)");
    expect(alertText(alert({ kind: "high", current: 91, count: 4 }))).toBe("Claude Code weekly is at 91% (and 3 more)");
  });
  it("says when the figure is an estimate, not a reading", () => {
    expect(alertText(alert({ measured: false }))).toBe(`Claude Code weekly is estimated to be at its limit until ${whenDay("2026-11-14T12:00:00.000Z")}`);
    expect(alertText(alert({ kind: "high", current: 93.4, measured: false }))).toBe("Claude Code weekly is at an estimated 93%");
    expect(alertText(alert({ kind: "high", current: 93.4, measured: false, count: 2 }))).toBe("Claude Code weekly is at an estimated 93% (and 1 more)");
    // a forecast is an estimate already
    expect(alertText(alert({ kind: "runs_out", at: "2026-11-13T08:00:00.000Z", measured: false }))).toBe(alertText(alert({ kind: "runs_out", at: "2026-11-13T08:00:00.000Z" })));
  });
});

describe("alertKey", () => {
  const alert = (over: Partial<LimitsAlert>): LimitsAlert => ({ kind: "at_limit", provider: "claude", provider_label: "Claude Code", label: "weekly", current: 100,
    at: "2026-11-14T12:00:00.000Z", resets_at: "2026-11-14T12:00:00.000Z", measured: true, count: 1, ...over });
  it("holds what the alert is: its kind, provider, label and measured flag, not the wording's figures that drift", () => {
    expect(alertKey(null)).toBe("");
    const key = alertKey(alert({}));
    expect(key).not.toBe("");
    for (const over of [{ kind: "runs_out" }, { provider: "codex" }, { label: "5-hour" }, { measured: false }] as const) expect(alertKey(alert(over))).not.toBe(key);
    // the time, the percent, the count
    expect(alertKey(alert({ at: "2026-11-14T13:00:00.000Z", resets_at: "2026-11-14T13:00:00.000Z", current: 99.5, count: 3, provider_label: "Claude" }))).toBe(alertKey(alert({})));
  });
  it("tells a label that holds the separator from two labels", () => {
    expect(alertKey(alert({ provider: "a", label: "b|c" }))).not.toBe(alertKey(alert({ provider: "a|b", label: "c" })));
  });
});

describe("limit text", () => {
  const fixture = limits as LimitsPayload, fable = fixture.windows[1]!, codex = fixture.windows[2]!;
  // Codex weekly at 100% now, until its reset.
  const capped: LimitWindow = { ...codex, current: 100, at_limit: true, forecast: { ...codex.forecast!, at_reset: 100, at_reset_low: 100, at_reset_high: 100 } };

  it("captions a run-out, a reset-first, a window at its limit and a window without forecast", () => {
    const f = claude.forecast!;
    expect(caption(claude)).toBe(`Reaches 100% at ${whenDay(f.hits_at)} (between ${whenDay(f.hits_at_early)} and ${whenDay(f.hits_at_late)})`);
    expect(caption(codex)).toBe("Resets first at about 33% (29–33%)");
    expect(caption({ ...codex, forecast: { ...codex.forecast!, at_reset_low: 32.7 } })).toBe("Resets first at about 33%"); // no "(33–33%)"
    expect(caption(capped)).toBe(`At its limit until ${whenDay(codex.resets_at)}`);
    expect(caption(fable)).toBe("Not calibrated yet: a window has to reach 5% while its usage is counted");
  });

  it("shows headroom and pace: behind pace leaves room", () => {
    // Codex weekly at 20% with 3.5 of 7 days left.
    const w: LimitWindow = { ...codex, current: 20, resets_at: "2026-11-09T12:00:00.000Z",
      forecast: { ...codex.forecast!, pace_target: 80 / 3.5, pace_now: 10, pace_usual: 10, pace: "behind", at_reset: 55 } };
    expect(pace(w, "2026-11-06T00:00:00.000Z")).toEqual({ left: "80% left", reset: "3d 12h to reset",
      rate: "usual pace 10.0% a day; 22.9% a day would use it all", verdict: "behind pace: about 45% would go unused" });
    expect(pace(claude, fixture.now).verdict).toBe("ahead of pace: runs out before the reset");
    expect(pace(claude, fixture.now).rate).toBe("usual pace 17.7% a day; this window 13.2% a day over its last day; 5.9% a day would use it all");
    const hour: LimitWindow = { ...w, window_minutes: 300, forecast: { ...w.forecast!, pace_usual: 24, pace_window: 1320, pace_window_hours: 300 / 7 / 60 } };
    expect(pace(hour, "2026-11-06T00:00:00.000Z").rate).toBe("usual pace 1.0% an hour; this window 55.0% an hour over its last 43m; 1.0% an hour would use it all");
    expect(pace(capped, fixture.now)).toEqual({ left: "0% left", reset: "6d 16h to reset", rate: null, verdict: null });
    expect(span(45 * 60000)).toBe("45m");
  });

  it("states the cap in money for each period, with the calibration behind it, and nothing without a calibration", () => {
    const cal = (calibration: LimitWindow["calibration"], window_minutes: number | null = 10080): LimitWindow => ({ ...codex, calibration, window_minutes });
    expect(capText(cal({ per_pct: 4.2, points: 37, windows: 2 }))).toBe(`100% ≈ ${usd(420)} a week at list prices, from 37 points over 2 windows`);
    expect(capText(cal({ per_pct: 0.05, points: 9.4, windows: 3 }, 300))).toBe(`100% ≈ ${usd(5)} per 5 hours at list prices, from 9 points over 3 windows`);
    expect(capText(cal({ per_pct: 1, points: 40, windows: 4 }, null))).toBe(`100% ≈ ${usd(100)} a window at list prices, from 40 points over 4 windows`);
    expect(capText(cal({ per_pct: 2.5222, points: 90, windows: 1 }))).toBe(`100% ≈ ${usd(252.22)} a week at list prices, from 90 points over 1 window`); // one window, no extra wording
    const text = (minutes: number) => capText(cal({ per_pct: 1, points: 10, windows: 2 }, minutes));
    expect(text(1440)).toBe(`100% ≈ ${usd(100)} a day at list prices, from 10 points over 2 windows`);
    expect(text(43200)).toBe(`100% ≈ ${usd(100)} per 30 days at list prices, from 10 points over 2 windows`);
    expect(text(720)).toBe(`100% ≈ ${usd(100)} per 12 hours at list prices, from 10 points over 2 windows`);
    expect(text(90)).toBe(`100% ≈ ${usd(100)} a window at list prices, from 10 points over 2 windows`);
    expect(capText({ ...codex, calibration: null })).toBeNull();
  });
});
