import { expect, it, vi } from "vitest";
import { displayDestination } from "../importCalculator";
import { weeklyDestination } from "./weeklyInventory";
vi.mock("server-only", () => ({}));

it.each(["victoria-bc","duncan-bc","richmond-bc","kamloops-bc","kelowna-bc",
  "okanagan-bc","regina-sk","saskatoon-sk","winnipeg-mb","toronto-on","calgary-ab",
  "edmonton-ab","montreal-qc"])("keeps the same delivery zone for %s", slug => {
  expect(weeklyDestination(displayDestination(slug))).toBe(slug);
});
it("displays calculator keys and preserves what customers typed", () => {
  expect(displayDestination("winnipeg-mb")).toBe("Winnipeg, MB");
  expect(displayDestination("St-Pierre-Jolys")).toBe("St-Pierre-Jolys");
});
