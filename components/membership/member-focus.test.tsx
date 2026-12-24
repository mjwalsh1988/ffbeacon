/** Where focus goes after a membership action, and after a code is removed. */

import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const cancel = vi.fn();
const resume = vi.fn();
vi.mock("@/app/actions/membership-manage", () => ({
  cancelMembershipRenewalAction: cancel,
  changeMembershipPlanAction: vi.fn(),
  keepMembershipPlanAction: vi.fn(),
  resumeMembershipRenewalAction: resume,
}));
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: (p: { open: boolean; onClose: () => void; children: React.ReactNode }) =>
    p.open ? (
      <div>
        <button type="button" onClick={p.onClose}>
          Close
        </button>
        {p.children}
      </div>
    ) : null,
}));

const { MemberConfirmButton } = await import("./member-confirm-button");
const { MemberResumeButton } = await import("./member-resume-button");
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
  refresh.mockReset();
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

const cancelControl = {
  type: "confirm" as const,
  plan: null,
  label: "Cancel renewal",
  title: "Cancel renewal?",
  text: "You will not be charged.",
  confirmLabel: "Yes, cancel",
  keepLabel: "Keep my plan",
};
const named = (container: FakeElement, name: string) =>
  container.querySelectorAll("button").find((b) => b.textContent === name);

/** Drops its control on a refresh, as the page does when the state has changed. */
function Vanishing({ children }: { children: React.ReactNode }) {
  const [gone, setGone] = useState(false);
  refresh.mockImplementation(() => setGone(true));
  return gone ? null : children;
}

describe("membership focus", () => {
  it("keeps the reason for a refused cancel, with focus on it, when the control goes", async () => {
    cancel.mockResolvedValue({ ok: false, code: "refused", message: "It does not renew." });
    const container = await mount(
      <MemberAnnouncer>
        <Vanishing>
          <MemberConfirmButton control={cancelControl} />
        </Vanishing>
      </MemberAnnouncer>,
    );
    await fire(named(container, "Cancel renewal")!, "click");
    await fire(named(container, "Yes, cancel")!, "click");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(named(container, "Cancel renewal")).toBeUndefined();
    expect(fakeDocument.activeElement.textContent).toBe("It does not renew.");
    expect(container.textContent.split("It does not renew.")).toHaveLength(2);
  });

  it("does the same when renewal cannot be turned back on", async () => {
    resume.mockResolvedValue({ ok: false, code: "refused", message: "Your membership ended." });
    const container = await mount(
      <MemberAnnouncer>
        <Vanishing>
          <MemberResumeButton />
        </Vanishing>
      </MemberAnnouncer>,
    );
    await fire(named(container, "Turn renewal back on")!, "click");
    expect(fakeDocument.activeElement.textContent).toBe("Your membership ended.");
    expect(container.textContent.split("Your membership ended.")).toHaveLength(2);
  });

  it("stays open until the answer arrives, so a failure is heard", async () => {
    let fail: (reason: Error) => void = () => {};
    cancel.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const container = await mount(
      <MemberAnnouncer>
        <MemberConfirmButton control={cancelControl} />
      </MemberAnnouncer>,
    );
    await fire(named(container, "Cancel renewal")!, "click");
    await fire(named(container, "Yes, cancel")!, "click");
    await fire(named(container, "Close")!, "click");
    await fire(named(container, "Keep my plan")!, "click");
    expect(named(container, "Keep my plan")).toBeDefined();
    await act(async () => {
      fail(new Error("offline"));
      await new Promise((done) => setTimeout(done, 5));
    });
    expect(container.textContent).toContain("That did not go through.");
    await fire(named(container, "Keep my plan")!, "click");
    expect(named(container, "Keep my plan")).toBeUndefined();
  });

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
