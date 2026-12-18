import { expect, test } from "./fixture.mjs";

test("Compare rescales around a hidden outlier and restores groups without changing evidence", async ({ page }) => {
  const rows = [["alpha", .2, 45], ["beta", .5, 25], ["grok", 2.75, 984]].map(([model, value, y]) =>
    ({ model, value, y, day: null, workload: null, effort: "", eligible: 10, n: 10 }));
  await page.route("**/api/models?**", route => route.fulfill({ json: { rows, projects: [], coverage: {}, workloads: [] } }));
  await page.goto("/models?range=30");
  const legend = page.locator(".model-order");
  const grok = legend.getByRole("button", { name: /^grok/i });
  const dots = page.locator(".model-dot");
  const x = page.locator(".model-tick").last(), y = page.locator(".model-grid").last();
  await expect(dots).toHaveCount(3);
  const xBefore = await x.innerText(), yBefore = await y.innerText();
  await grok.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Hide model" }).click();
  await expect(dots).toHaveCount(2);
  await expect(x).not.toHaveText(xBefore);
  await expect(y).not.toHaveText(yBefore);
  await expect(page.getByRole("table").getByRole("rowheader")).toHaveCount(3);
  await grok.click();
  await expect(x).toHaveText(xBefore);
  await grok.click({ modifiers: ["Shift"] });
  await expect(dots).toHaveCount(1);
  await expect(dots).toHaveAccessibleName(/grok/i);
  await grok.press("Shift+F10");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(grok).toBeFocused();
  await page.getByRole("button", { name: "Show all", exact: true }).click();
  await dots.last().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Show only this model" }).click();
  await expect(dots).toHaveCount(1);
});

test("Models shows distribution tails, empty days and the selected model across filters", async ({ page }) => {
  const groups = ["alpha", "beta"].map((model, i) => ({
    model, effort: "", day: null, workload: null, n: 8, eligible: 8, value: 1, p90: 3 + i,
  }));
  await page.route("**/api/models?**", route => {
    const range = new URL(route.request().url()).searchParams.get("range");
    const rows = (range === "7" ? groups.slice(1) : groups).flatMap(p => [
      p, { ...p, workload: "review", p90: p.p90 + 2 },
      ...["2026-01-05", "2026-01-07"].map(day => ({ ...p, day })),
    ]);
    return route.fulfill({ json: { rows, projects: [], coverage: {}, workloads: ["review"] } });
  });
  await page.goto("/models?range=30&tab=pair&metric=cost");
  await expect(page.locator(".model-duel button")).toHaveText([/p90 \$3.00/, /p90 \$4.00/]);
  await expect(page.getByRole("row", { name: /review/ })).toContainText("p90 $5.00");
  await page.getByRole("button", { name: "Trends" }).click();
  await expect(page.getByRole("row", { name: /Jan 6, 2026.*alpha/ })).toContainText("0 / 0");
  const plot = page.getByRole("combobox", { name: "Plot" });
  await plot.selectOption({ label: "alpha" });
  for (const [range, label] of [["14d", "alpha"], ["7d", "alpha · no data"], ["30d", "alpha"]]) {
    await page.getByRole("button", { name: range, exact: true }).click();
    await expect(plot.locator("option:checked")).toHaveText(label);
  }
});

test("Models keeps its scope from the chart through a session and the daily breakdown", async ({ page }) => {
  await page.goto("/models?range=30");
  const table = page.getByRole("table", { name: "Model comparison" });
  await expect(table).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1100, 1025, 1000, 955, 905, 820, 780, 640, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { message: String(width) }).toBe(0);
    await expect.poll(() => page.locator(".model-grid span").evaluateAll(labels => labels.length > 1 && labels.every(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length === 1 && el.getBoundingClientRect().left >= 0;
    }))).toBe(true);
    const nav = await page.locator(".appnav-in").evaluate(el => el.scrollWidth - el.clientWidth);
    expect.soft(nav, "Navigation at " + width).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1180, height: 900 });
  await expect.poll(() => page.locator(".model-tag").count()).toBeGreaterThan(3);
  const tags = await page.locator(".model-tag").evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  expect(tags.some((a,i) => tags.slice(i+1).some(b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top))).toBe(false);
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(page.locator(".appnav-chooser")).toBeVisible();
  expect(await page.locator(".pg-models").evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await expect(page.locator(".scopebar-toggle")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.getByRole("group", { name: "Median cost versus observed time" }).getByRole("button").first().press("Enter");
  await page.locator(".model-evidence .linkish").first().click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(table).toBeVisible();
  await page.getByRole("combobox", { name: "Measure", exact: true }).selectOption("cost");
  await expect(table.getByText("p90")).toBeVisible();
  await page.getByRole("button", { name: "Head to head" }).click();
  await expect(page.getByRole("table", { name: "Head to head" })).toBeVisible();
  await page.getByRole("button", { name: "Trends" }).click();
  await page.reload();
  await expect(page.getByRole("table", { name: "Daily measurements" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Measure", exact: true })).toHaveValue("cost");
  await expect(page).toHaveURL(/range=30/);
  const chart = page.getByRole("group", { name: /Model trends and daily share/ });
  await expect(chart.locator("svg")).toBeVisible();
  const panel = page.getByRole("complementary", { name: "Daily values" });
  const result = await page.request.get("/api/models?metric=cost&range=30");
  const { rows } = await result.json();
  const latest = rows.filter(p => p.day).map(p => p.day).sort().at(-1);
  const day = rows.filter(p => p.day === latest);
  const total = day.reduce((n, p) => n + p.eligible, 0);
  const point = day.find(p => p.value >= .01 && p.value % .01);
  const name = await page.getByRole("combobox", { name: "Plot" }).locator("option").evaluateAll((opts, model) =>
    opts.find(o => o.value && JSON.parse(o.value)[0] === model).textContent, point.model);
  const row = panel.getByRole("button").filter({ hasText: name });
  await expect(row.locator("b")).toHaveText("$" + point.value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
  const share = (100 * point.eligible / total).toFixed(2) + "%";
  await expect(row).toContainText(share);
  await page.getByRole("combobox", { name: "Plot" }).selectOption({ label: name });
  await expect(row).toContainText(share);
  const slider = page.getByRole("slider", { name: "Read day" });
  const last = await slider.getAttribute("aria-valuetext");
  await slider.press("ArrowLeft");
  await expect(slider).not.toHaveAttribute("aria-valuetext", last);
  await chart.press("End");
  await expect(panel.locator("strong")).toHaveText(last);
  await chart.press("Enter");
  await expect(slider).toHaveAttribute("aria-valuetext", last);
  await chart.press("Equal");
  await page.getByRole("button", { name: "Show all days" }).click();
});

test.describe("Models on touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("opens evidence from a ranked dot plot in dark and forced colors", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/models?range=30&metric=tokens");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.locator(".model-ranking .model-more").first().tap();
    await page.getByRole("menuitem", { name: "Show only this model" }).tap();
    await expect(page.locator(".model-ranking .model-range")).toHaveCount(1);
    await page.locator(".model-ranking button").first().tap();
    await expect(page.locator(".model-evidence .linkish").first()).toBeVisible();
    await page.emulateMedia({ forcedColors: "active" });
    await page.getByRole("button", { name: "Close list" }).tap();
    await page.getByRole("button", { name: "Trends" }).tap();
    await expect(page.getByRole("table", { name: "Daily measurements" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
});
