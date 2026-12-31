import { describe, expect, it } from "vitest";
import { shareDescription, shareImageAlt } from "./share-metadata";
import type { PublicSharePayload } from "./types";

describe("shareDescription", () => {
  it("leaves a short explanation alone", () => {
    expect(shareDescription("Side A wins.")).toBe("Side A wins.");
  });

  it("cuts after a whole word, inside the limit", () => {
    expect(shareDescription("alpha bravo charlie delta", 15)).toBe("alpha bravo...");
    expect(shareDescription("alpha bravo, charlie", 16)).toBe("alpha bravo...");
  });
});

describe("shareImageAlt", () => {
  const side = (key: "a" | "b", names: string[], teamLabel: string | null = null) => ({
    side: key,
    teamLabel,
    assets: names.map((name) => ({ name })),
  });

  it("names the verdict and both sides", () => {
    const payload = {
      verdictLabel: "Side A wins",
      sides: [side("a", ["Josh Allen"]), side("b", ["B", "C", "D", "E", "F"], "Night Owls")],
    } as unknown as PublicSharePayload;
    expect(shareImageAlt(payload)).toBe(
      "FF Beacon trade grade: Side A wins. Side A: Josh Allen. Night Owls: B, C, D, E, plus 1 more.",
    );
  });
});
