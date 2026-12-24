/** Where focus goes after a membership action, and after a code is removed. */

import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const cancel = vi.fn();
vi.mock("@/app/actions/membership-manage", () => ({
  cancelMembershipRenewalAction: cancel,
  changeMembershipPlanAction: vi.fn(),
  keepMembershipPlanAction: vi.fn(),
}));
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
}));

const { MemberConfirmButton } = await import("./member-confirm-button");
const { MemberAnnouncer, useMemberAnnounce } = await import("./member-announcer");
const { CheckoutCodeField } = await import("./checkout-code-field");

let unmount: (() => Promise<void>) | null = null;
async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}
const fire = (el: FakeElement, type: string) =>
  act(async () => {
    el.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });

afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

function Act() {
  const announce = useMemberAnnounce();
  return (
    <button type="button" onClick={() => announce("Your renewal is off.")}>
      Go
    </button>
  );
}

describe("membership focus", () => {
  it("moves to the result, which is no live region", async () => {
    const container = await mount(
      <MemberAnnouncer>
        <Act />
      </MemberAnnouncer>,
    );
    await fire(container.querySelector("button")!, "click");
    expect(fakeDocument.activeElement.textContent).toBe("Your renewal is off.");
    expect(fakeDocument.activeElement.getAttribute("role")).toBeNull();
  });

  it.each([
    ["Cancel monthly only", "current"],
    ["Cancel both", "both"],
  ])("%s cancels that and reads the result once", async (label, scope) => {
    cancel.mockResolvedValue({ ok: true, changed: true, message: "Canceled." });
    const container = await mount(
      <MemberAnnouncer>
        <MemberConfirmButton
          control={{
            type: "confirm",
            plan: null,
            label: "Cancel monthly renewal",
            title: "Cancel monthly renewal?",
            text: "You have two renewals.",
            confirmLabel: "Cancel monthly only",
            bothLabel: "Cancel both",
            keepLabel: "Keep both",
          }}
        />
      </MemberAnnouncer>,
    );
    const button = (name: string) =>
      container.querySelectorAll("button").find((b) => b.textContent === name)!;
    await fire(button("Cancel monthly renewal"), "click");
    await fire(button(label), "click");
    expect(cancel).toHaveBeenLastCalledWith({ scope });
    expect(fakeDocument.activeElement.textContent).toBe("Canceled.");
  });

  it("goes to the code box when the code is removed", async () => {
    const onRemove = vi.fn();
    const container = await mount(
      <CheckoutCodeField
        applied="HALF"
        message="HALF applied"
        invalid={false}
        pending={false}
        onApply={() => {}}
        onRemove={onRemove}
      />,
    );
    const remove = container.querySelectorAll("button").find((b) => /remove/i.test(b.textContent))!;
    await fire(remove, "click");
    expect(onRemove).toHaveBeenCalled();
    expect(fakeDocument.activeElement.nodeName).toBe("INPUT");
  });
});
