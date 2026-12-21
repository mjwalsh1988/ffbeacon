import { describe, expect, it } from "vitest";
import { noticeNextPath } from "./notice-next-path";
import { safeRedirectPath } from "@/lib/safe-redirect";

describe("noticeNextPath", () => {
  it("is the bare path with no query", () => {
    expect(noticeNextPath("/tools/faab")).toBe("/tools/faab");
    expect(noticeNextPath("/tools/faab", {})).toBe("/tools/faab");
  });

  it("leaves out missing, empty and blank values", () => {
    expect(
      noticeNextPath("/tools/league-pulse", {
        username: undefined,
        season: null,
        other: "",
        blank: "   ",
      }),
    ).toBe("/tools/league-pulse");
  });

  it("carries the username and the season the page was opened with", () => {
    expect(
      noticeNextPath("/tools/league-pulse", {
        username: "beacon",
        season: "2026",
      }),
    ).toBe("/tools/league-pulse?username=beacon&season=2026");
  });

  it("carries the username alone when no season was in the URL", () => {
    expect(
      noticeNextPath("/tools/faab/guillotine", { username: "beacon" }),
    ).toBe("/tools/faab/guillotine?username=beacon");
  });

  it("encodes a value, so it cannot add a parameter or leave the site", () => {
    const next = noticeNextPath("/tools/league-pulse", {
      username: "a b&next=//evil.example#x",
    });
    expect(next).toBe(
      "/tools/league-pulse?username=a+b%26next%3D%2F%2Fevil.example%23x",
    );
    // And the notice's own check passes it through unchanged.
    expect(safeRedirectPath(next, "/")).toBe(next);
  });
});
