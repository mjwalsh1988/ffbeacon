import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  setMembershipRenewalAction: vi.fn(async () => ({ ok: true, message: "Done." })),
  changeMembershipPlanAction: vi.fn(async () => ({ ok: true, message: "Done." })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/admin/membership/actions", () => calls);
// The fake page has no modal dialogs.
Object.assign(FakeElement.prototype, { showModal: vi.fn(), close: vi.fn() });

const { MembershipRenewalPanel } = await import("./membership-renewal-panel");

const buttons = (off: boolean, stopping: boolean, season: string | null, live = true) =>
  [
    // The page's own buttons, without the closed dialog's.
    ...renderToStaticMarkup(
      <MembershipRenewalPanel
        userId="u1"
        seasonRenewal={season}
        renewal={live ? { off, stopping, declined: false, summary: "Monthly renewal.", smallerPlans: [] } : null}
      />,
    )
      .replace(/<dialog[\s\S]*<\/dialog>/, "")
      .matchAll(/<button[^>]*>([^<]*)<\/button>/g),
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

  /** Press the page's button, then the dialog's: how often the action had run after each. */
  async function press(renewal: { off: boolean; declined: boolean }, first: string, answer: string) {
    calls.setMembershipRenewalAction.mockClear();
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () =>
      root.render(
        <MembershipRenewalPanel
          userId="u1"
          seasonRenewal={null}
          renewal={{ ...renewal, stopping: false, summary: "Monthly renewal.", smallerPlans: [] }}
        />,
      ),
    );
    const counts: number[] = [];
    for (const label of [first, answer]) {
      const button = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
      if (!button) throw new Error(`no button ${label}`);
      await act(async () => {
        button.dispatchEvent(new FakeEvent("click", { button: 0 }));
        await new Promise((done) => setTimeout(done, 5));
      });
      counts.push(calls.setMembershipRenewalAction.mock.calls.length);
    }
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
    return counts;
  }

  it("asks before it starts charges again or ends a declined renewal", async () => {
    const off = { off: true, declined: false };
    expect(await press(off, "Turn renewal back on", "Turn it back on")).toEqual([0, 1]);
    expect(await press(off, "Turn renewal back on", "Leave it off")).toEqual([0, 0]);
    expect(await press({ off: false, declined: true }, "Turn renewal off", "End it now")).toEqual([0, 1]);
  });

  it("asks for nothing beside a renewal that is off and cannot be turned back on", () => {
    const html = (off: boolean) =>
      renderToStaticMarkup(
        <MembershipRenewalPanel
          userId="u1"
          seasonRenewal={null}
          renewal={{
            off,
            stopping: false,
            declined: false,
            locked: true,
            blocked: true,
            summary: "Monthly renewal.",
            smallerPlans: [],
          }}
        />,
      ).replace(/<dialog[\s\S]*<\/dialog>/, "");
    expect(html(true)).toContain("so this renewal cannot be turned back on.");
    for (const part of ["Each change here emails", "<textarea", "<input", "<button"]) {
      expect(html(true)).not.toContain(part);
    }
    expect(html(false)).toContain("can be turned off here but not turned on or changed.");
    expect(html(false)).toContain("Each change here emails");
    expect(html(false)).toContain("Turn renewal off");
  });

  it("warns that a declined renewal ends at once, grace days included", () => {
    const html = renderToStaticMarkup(
      <MembershipRenewalPanel
        userId="u1"
        seasonRenewal={null}
        renewal={{ off: false, stopping: false, declined: true, summary: "Monthly renewal.", smallerPlans: [] }}
      />,
    );
    expect(html).toContain("ends it at once, along with any grace days of access.");
  });
});
