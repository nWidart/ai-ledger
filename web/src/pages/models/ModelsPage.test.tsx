import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import models from "../../__fixtures__/models";
import { mockApi } from "../../components/sheets/testing";
import { renderPage } from "../../testing";
import { Compare } from "./Compare";
import { render } from "@testing-library/react";
import { ModelsPage } from "./ModelsPage";

it("scales painted areas even for small groups", () => {
  const rows = [100, 8, 4].map(n => ({ ...models.rows[0]!, model: String(n), n, eligible: n }));
  const { container } = render(<Compare metric="scatter" rows={rows} pick={() => {}} />);
  const areas = Array.from(container.querySelectorAll<HTMLElement>(".model-dot i"), el => parseFloat(el.style.width) ** 2);
  expect(areas[1]! / areas[2]!).toBeCloseTo(2);
});

it("keeps unavailable models last when reversing the scatter table and limits evidence to the selected scope", async () => {
  const calls = mockApi({ "/api/models": q => q.has("model") ? { sessions: [], more: false } : models });
  history.replaceState(null, "", "/models?range=7&project=foo&source=claude");
  renderPage(<ModelsPage />);
  expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
  const table = within(await screen.findByRole("table", { name: "Model comparison" }));
  const names = () => table.getAllByRole("rowheader").map(h => h.textContent);
  expect(names()).toEqual(["m-tier", "m-a", "m-unknown"]);
  await userEvent.click(table.getByRole("button", { name: /Median cost/ }));
  expect(names()).toEqual(["m-a", "m-tier", "m-unknown"]);
  await userEvent.click(table.getByRole("button", { name: "m-a" }));
  await screen.findByText("No contributing sessions remain.");
  const url = calls.mock.calls.map(([path]) => new URL(path, location.origin)).find(u => u.searchParams.has("model"))!;
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ model: "m-a", metric: "scatter", range: "7", project: "foo", source: "claude" });
});
