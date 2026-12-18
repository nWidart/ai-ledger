import { expect, test } from "./fixture.mjs";

test.use({ launchOptions: { executablePath: process.env.CHROMIUM, args: ["--blink-settings=defaultFontSize=32"] },
  viewport: { width: 1280, height: 900 } });
test("Models switches to the page chooser and fits at 32px", async ({ page }) => {
  await page.goto("/models?range=30");
  await expect(page.getByRole("table", { name: "Model comparison" })).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("font-size", "32px");
  await expect(page.locator(".appnav-chooser")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
