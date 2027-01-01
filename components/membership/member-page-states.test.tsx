/** The membership page's card button and welcome states, as first drawn. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MemberState } from "./member-state";
import { MemberStatusPanel } from "./member-status-panel";
import { MemberWelcome } from "./member-welcome";

vi.mock("@/app/actions/membership-manage", () => ({
  updateMembershipCardAction: vi.fn(),
  resumeMembershipRenewalAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const state = (over: Partial<MemberState> = {}): MemberState => ({
  kind: "active-renews",
  hasAccess: true,
  tag: null,
  sentence: "You have Beacon Plus.",
  facts: null,
  alert: null,
  detail: null,
  resume: null,
  ...over,
});

const panel = (over: Partial<MemberState>, hasCardRenewal: boolean, suspended = false) =>
  renderToStaticMarkup(
    <MemberStatusPanel
      state={state(over)}
      waitingOrder={null}
      monthlyPrice={null}
      paywallDate={null}
      canSell={false}
      suspended={suspended}
      canCancel={hasCardRenewal}
      hasCardRenewal={hasCardRenewal}
      activationHours={24}
    />,
  );

const buttons = (html: string) => html.match(/Update your payment method<\/button>/g)?.length ?? 0;

describe("the card button", () => {
  it("sits in the declined card alert, once", () => {
    const html = panel({ kind: "payment-failed", alert: "We could not charge your payment method." }, true);
    expect(buttons(html)).toBe(1);
    expect(html).toMatch(/role="alert".*Update your payment method<\/button>/);
    expect(html).not.toContain("contact us");
    // Outside the alert, so the button's own changes are not read as one.
    expect(html).toMatch(/We could not charge your payment method\.<\/p><div/);
  });

  it("is there for any card renewal, and not without one", () => {
    expect(buttons(panel({}, true))).toBe(1);
    expect(buttons(panel({}, false))).toBe(0);
  });

  it("is not there for a suspended account, which can only cancel", () => {
    const html = panel({}, true, true);
    expect(buttons(html)).toBe(0);
    expect(html).toContain("You can still cancel your renewal.");
    expect(html).not.toContain("update your payment method");
    const declined = panel({ kind: "payment-failed", alert: "We could not charge your payment method." }, true, true);
    expect(buttons(declined)).toBe(0);
    expect(declined).toContain("We could not charge your payment method.");
    expect(panel({}, false, true)).not.toContain("You can still cancel");
  });
});

it("says when a reported PayPal payment's access starts, not that it starts at once", () => {
  const waiting = (laterStart: string | null) =>
    renderToStaticMarkup(
      <MemberStatusPanel
        state={state({ kind: "manual-waiting" })}
        waitingOrder={{ id: "o", number: "FFB-1", reportedAt: "2026-12-24T17:00:00Z", laterStart }}
        monthlyPrice={null}
        paywallDate={null}
        canSell={false}
        suspended={false}
        canCancel={false}
        hasCardRenewal={false}
        activationHours={24}
      />,
    );
  const later = "This access starts Feb 1, 2027, or when we confirm your payment if that is later.";
  expect(waiting(later)).toContain(later);
  expect(waiting(later)).not.toContain("Your access starts then");
  expect(waiting(null)).toContain("Your access starts then and we will email you.");
});

it("sells ranking boards in mock drafts only when the page says they are sold", () => {
  const offer = (mockBoards?: { from: string | null }) =>
    renderToStaticMarkup(
      <MemberStatusPanel
        state={state({ kind: "never", hasAccess: false })}
        waitingOrder={null}
        monthlyPrice="$7.77"
        paywallDate={null}
        canSell
        suspended={false}
        canCancel={false}
        hasCardRenewal={false}
        activationHours={24}
        mockBoards={mockBoards}
      />,
    );
  expect(offer()).not.toMatch(/mock draft/i);
  expect(offer({ from: null })).toContain("a month. With Beacon Plus you can also use your own rankings");
  expect(offer({ from: "February 1, 2027" })).toContain("From February 1, 2027, using your own rankings");
});

describe("the welcome", () => {
  it("names the review and links to League Pulse once confirmed", () => {
    const html = renderToStaticMarkup(
      <MemberWelcome confirmed started sentence="You have Beacon Plus. It renews." review="Basic" />,
    );
    expect(html).toContain(">You have Beacon Plus</h2>");
    expect(html).toContain("Your Basic Review code is on its way by email.");
    expect(html).toContain("Open League Pulse");
  });

  it("does not say the buyer has access that has not begun", () => {
    const html = renderToStaticMarkup(
      <MemberWelcome
        confirmed
        started={false}
        sentence="Your membership starts February 1, 2027."
        review={null}
      />,
    );
    expect(html).toContain(">Your payment went through</h2>");
    expect(html).not.toContain("You have Beacon Plus");
  });

  it("says the payment is going through before it is confirmed", () => {
    const html = renderToStaticMarkup(
      <MemberWelcome confirmed={false} started={false} sentence="" review={null} />,
    );
    expect(html).toContain("Your payment is going through");
    expect(html).toContain("A bank payment can take a few business days, and we email you when it clears.");
    expect(html).toContain('href="/my-beacon/membership?welcome=1"');
    expect(html).not.toContain("Open League Pulse");
  });
});
