import { describe, expect, it } from "vitest";
import { fullPictureCache } from "./game-plan-gate";

describe("fullPictureCache", () => {
  const start = new Date("2027-02-01T05:00:00Z");

  it("keeps a full picture for minutes and never stale, since the start can move earlier", () => {
    const header = "public, max-age=300, s-maxage=600";
    expect(fullPictureCache(new Date("2027-01-15T00:00:00Z"), start)).toBe(header);
    // Past the start and still free: the switch is off, and can be turned on.
    expect(fullPictureCache(new Date("2027-03-01T00:00:00Z"), start)).toBe(header);
  });

  it("keeps none past the start itself", () => {
    expect(fullPictureCache(new Date("2027-02-01T04:59:00Z"), start)).toBe("public, max-age=60, s-maxage=60");
  });
});
