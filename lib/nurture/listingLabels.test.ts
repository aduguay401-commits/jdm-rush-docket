import { it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { paintLabel, transmissionLabel, trimLabel } from "./listingLabels";

it("normalizes full-width and half-width listing text", () => {
  expect(trimLabel("２．５ツアラーＶ　グランドパッケージ")).toBe(
    "2.5 Tourer V Grand Package",
  );
  expect(trimLabel("ｱﾊﾞﾝﾃG")).toBe("Avante G");
  expect(trimLabel("純正リアスポイラー")).toBeUndefined();
  expect(trimLabel("ASNET")).toBeUndefined();
  expect(paintLabel("パール")).toBe("Pearl");
  expect(paintLabel("全Ｐ")).toBe("repainted");
});
it("explains gear codes and does not infer an unknown transmission", () => {
  expect(transmissionLabel("MT5")).toBe("5-speed manual");
  expect(transmissionLabel("FA4")).toBe("4-speed automatic");
  expect(transmissionLabel("FAT")).toBe("Automatic");
  expect(transmissionLabel("AC")).toBeUndefined();
});
