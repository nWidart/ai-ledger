import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import snapshot from "../__fixtures__/briefing";
import usage from "../__fixtures__/usage";
import type { BriefingPayload, LimitsAlert, Status } from "../api";
import { renderRouter } from "../testing";
import { compareVisit } from "./briefing";
import { mockApi } from "./sheets/testing";

const key = "ai-ledger-return-briefing";
const status: Status = { ingesting: false, last_ingest: snapshot.at, last_change: null, last_stats: null, error: null,
  counts: {}, interval: 60, project_order: ["private-project"], live_waiting: 0 };
const alert: LimitsAlert = { provider: "codex", provider_label: "Codex", label: "weekly", kind: "runs_out", current: 82,
  measured: false, count: 1, at: "2026-11-05T07:00:00.000Z", resets_at: "2026-11-07T07:00:00.000Z" };
const later: BriefingPayload = { at: "2026-11-04T17:00:00.000Z", cost_24h: 25,
  repeated: [{ id: "tests", label: "Tests / build / lint failed", second_last: "2026-11-04T14:00:00.000Z" }] };
const enabled = (visit?: unknown) => localStorage.setItem(key, JSON.stringify({ on: true, visit }));
const region = () => screen.queryByRole("region", { name: "Since your last visit" });
const toggle = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Ingest status/ }));
  return screen.findByRole("checkbox", { name: "Since your last visit" });
};
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("opts in silently, compares on return across projects, and never replays on Refresh or page switches", async () => {
  let now: BriefingPayload = snapshot, st = status;
  const requests = mockApi({ "/api/status": () => st, "/api/refresh": () => st, "/api/briefing": () => now, "/api/usage": () => usage });
  history.replaceState(null, "", "/cost?project=private-project&source=codex");
  renderRouter();
  const checkbox = await toggle();
  expect(requests.mock.calls.some(([url]) => url.includes("briefing"))).toBe(false);
  await userEvent.click(checkbox);
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(localStorage.getItem(key)).toContain(snapshot.at));
  expect(region()).toBeNull();
  const visibility = (hidden: boolean) => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(hidden ? "hidden" : "visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); });
  };
  visibility(true);
  now = later;
  st = { ...status, live_waiting: 2, limits_alert: alert };
  visibility(false);
  const summary = await screen.findByRole("region", { name: "Since your last visit" });
  const links = within(summary).getAllByRole("link");
  expect(links.map(a => a.getAttribute("href"))).toEqual(["/live", "/errors?range=0&cat=tests", "/limits", "/cost?range=7"]);
  expect(links.map(a => a.textContent)).toEqual(["Live 2 sessions waiting for you", "Errors Tests / build / lint failed repeated",
    expect.stringContaining("Codex weekly is forecast to run out"), "Cost 24h usage estimate up from $15.80 to $25.00"]);
  expect(localStorage.getItem(key)).not.toMatch(/private-project|tests|failed/);
  await userEvent.click(within(summary).getByRole("button", { name: "Dismiss" }));
  expect(document.activeElement).toBe(document.getElementById("lede"));
  await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await userEvent.click(screen.getByRole("link", { name: "Activity" }));
  await waitFor(() => expect(location.pathname).toBe("/usage"));
  expect(requests.mock.calls.map(([url]) => url).filter(url => url.includes("briefing"))).toEqual(["/api/briefing", "/api/briefing"]);
  expect(region()).toBeNull();
  await userEvent.click(await toggle());
  expect(localStorage.getItem(key)).toBeNull();
});

it("keeps the previous visit on failure, retries on Refresh and honors another tab's opt-out", async () => {
  enabled();
  compareVisit(snapshot, status);
  let available = false;
  const requests = mockApi({ "/api/status": () => status, "/api/refresh": () => status,
    "/api/briefing": () => available ? later : undefined, "/api/usage": () => usage });
  history.replaceState(null, "", "/cost");
  const { client } = renderRouter();
  await waitFor(() => expect(client.getQueryState(["briefing"])?.status).toBe("error"));
  expect(localStorage.getItem(key)).toContain(snapshot.at);
  available = true;
  await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect(region()).not.toBeNull());
  expect(requests.mock.calls.filter(([url]) => url.includes("briefing"))).toHaveLength(2);
  localStorage.removeItem(key);
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key })); });
  expect(region()).toBeNull();
});

it.each(["read", "write"])("keeps the dashboard available when browser storage blocks a %s", async failure => {
  const requests = mockApi({ "/api/status": () => status, "/api/usage": () => usage });
  history.replaceState(null, "", "/cost");
  if (failure === "read") vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  renderRouter();
  const checkbox = await toggle();
  if (failure === "write") {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    await userEvent.click(checkbox);
  }
  expect((checkbox as HTMLInputElement).disabled).toBe(failure === "read");
  expect(screen.getByText(/Browser storage unavailable/)).toBeTruthy();
  expect((checkbox as HTMLInputElement).checked).toBe(false);
  expect(requests.mock.calls.some(([url]) => url.includes("briefing"))).toBe(false);
});

it("resets corrupt and future records and ignores an unchanged wait, a drifting forecast and just one new failure", () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(later.at));
  const st = { ...status, live_waiting: 1, limits_alert: alert };
  for (const at of ["bad", "2099-01-01T00:00:00.000Z"]) {
    enabled({ at, waiting: 0, alert: "", cost: 0 });
    expect(compareVisit(snapshot, st)).toBeNull();
  }
  const repeated = [{ ...later.repeated[0]!, second_last: snapshot.at }];
  expect(compareVisit({ ...later, cost_24h: snapshot.cost_24h, repeated }, { ...st, limits_alert: { ...alert, at: later.at } })).toBeNull();
  compareVisit(snapshot, status); // an older response in a second tab
  expect(localStorage.getItem(key)).toContain(later.at);
});

it.each([
  [20, 15, true], [0, 5, true], [5, 0, true], [40, 45, false], [0, 4.99, false], [null, 50, false], [50, null, false],
] as const)("checks both cost thresholds and coverage from %s to %s", (before, after, shown) => {
  enabled();
  compareVisit({ ...snapshot, cost_24h: before }, status);
  const result = compareVisit({ ...later, repeated: [], cost_24h: after }, status);
  expect(!!result).toBe(shown);
});
