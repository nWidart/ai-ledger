import { readFileSync } from "node:fs";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

// Keep the app's font requests (including the delayed-font test) independent of Google Fonts.
const fonts = new Map();
const css = [400, 500, 600].map(weight => {
  const url = `https://fonts.gstatic.com/plex-${weight}.woff2`;
  const file = import.meta.resolve(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-${weight}-normal.woff2`);
  fonts.set(url, readFileSync(new URL(file)));
  return `@font-face {
    font-family: "IBM Plex Sans"; font-weight: ${weight}; font-display: swap;
    src: url("${url}") format("woff2");
  }`;
}).join("\n");

export async function routeFonts(context) {
  await context.route("https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:**", route =>
    route.fulfill({ contentType: "text/css", body: css }));
  await context.route("https://fonts.gstatic.com/plex-*.woff2", route =>
    route.fulfill({ contentType: "font/woff2", headers: { "Access-Control-Allow-Origin": "*" }, body: fonts.get(route.request().url()) }));
}

export const test = base.extend({
  page: async ({ page }, use) => {
    await routeFonts(page.context());
    await use(page);
  },
});

/** A generated web fixture's object, between `export default` and `satisfies`. */
export function fixture(name) {
  const file = new URL(`../../web/src/__fixtures__/${name}`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf8").replace(/^[\s\S]*?export default /, "").replace(/\s*satisfies \w+;\s*$/, ""));
}
