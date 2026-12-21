import { describe, expect, it } from "vitest";
import { guestListNoticeCount } from "./guest-list-notice";
import { gateRenderPlan } from "@/components/sleeper-handle/handle-gate";

describe("guestListNoticeCount", () => {
  it("gives a guest with a league list the count", () => {
    expect(
      guestListNoticeCount({
        signedIn: false,
        lookupResolved: true,
        leagueCount: 7,
      }),
    ).toBe(7);
    expect(
      guestListNoticeCount({
        signedIn: false,
        lookupResolved: true,
        leagueCount: 1,
      }),
    ).toBe(1);
  });

  it("is null for a guest whose lookup found no leagues", () => {
    expect(
      guestListNoticeCount({
        signedIn: false,
        lookupResolved: true,
        leagueCount: 0,
      }),
    ).toBeNull();
  });

  it("is null for a guest with no lookup on screen", () => {
    expect(
      guestListNoticeCount({
        signedIn: false,
        lookupResolved: false,
        leagueCount: 0,
      }),
    ).toBeNull();
  });

  it("is never shown to a signed-in reader", () => {
    expect(
      guestListNoticeCount({
        signedIn: true,
        lookupResolved: true,
        leagueCount: 7,
      }),
    ).toBeNull();
  });

  it("leaves exactly one notice on the page for a guest in every case", () => {
    for (const leagueCount of [0, 1, 7]) {
      for (const lookupResolved of [false, true]) {
        const count = guestListNoticeCount({
          signedIn: false,
          lookupResolved,
          leagueCount,
        });
        const gateNotice = gateRenderPlan(
          { kind: "guest" },
          { hideNotice: count !== null },
        ).notice;
        const shown = (count !== null ? 1 : 0) + (gateNotice !== null ? 1 : 0);
        expect(shown).toBe(1);
      }
    }
  });
});
