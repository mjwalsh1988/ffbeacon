import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/membership/actions", () => ({
  setMembershipRenewalAction: vi.fn(),
  changeMembershipPlanAction: vi.fn(),
}));

const { MembershipRenewalPanel } = await import("./membership-renewal-panel");

const buttons = (off: boolean, stopping: boolean, season: string | null, live = true) =>
  [
    ...renderToStaticMarkup(
      <MembershipRenewalPanel
        userId="u1"
        seasonRenewal={season}
        renewal={live ? { off, stopping, summary: "Monthly renewal.", smallerPlans: [] } : null}
      />,
    ).matchAll(/<button[^>]*>([^<]*)<\/button>/g),
  ].map((m) => m[1]);

describe("MembershipRenewalPanel", () => {
  it("turns one renewal off or back on", () => {
    expect(buttons(false, false, null)).toEqual(["Turn renewal off"]);
    expect(buttons(true, false, null)).toEqual(["Turn renewal back on"]);
  });

  it("gives monthly, both or the season pass while two renewals are on", () => {
    // Set to stop is not off: its last part month is still charged.
    expect(buttons(true, true, "Season pass renewal.")).toEqual([
      "Turn monthly renewal off",
      "Turn both renewals off",
      "Turn season pass renewal off",
    ]);
  });

  it("still turns the season pass renewal off once monthly is gone", () => {
    expect(buttons(false, false, "Season pass renewal.", false)).toEqual([
      "Turn season pass renewal off",
    ]);
  });
});
