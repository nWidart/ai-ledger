import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import models from "../../__fixtures__/models";
import { mockApi } from "../../components/sheets/testing";
import { renderPage } from "../../testing";
import { ModelsPage } from "./ModelsPage";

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
