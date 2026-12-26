import "@/components/game-plan-choices/_select-dom";
import {
  fakeDocument,
  fakeWindow,
  FakeElement,
  FakeEvent,
  FakeInput,
} from "@/app/tools/trade-calculator/characterization-dom";
import { accessibleName, click, description, fire, mount, tick, type, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  status: vi.fn(),
  remove: vi.fn(),
  refund: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/app/admin/orders/actions", () => ({
  setFulfillmentStatusAction: h.status,
  deleteDeliverableAction: h.remove,
  recordRefundAction: h.refund,
  moveDeliverableAction: vi.fn(),
  publishDeliveryAction: vi.fn(),
  resendDeliveryEmailAction: vi.fn(),
  saveDeliverableSectionAction: vi.fn(),
  cancelOrderAction: vi.fn(),
  confirmManualPaymentAction: vi.fn(),
  markPaymentNotFoundAction: vi.fn(),
}));
vi.mock("./attachment-uploader", () => ({ AttachmentUploader: () => null }));

const { OrderWorkflowPanel } = await import("./order-workflow-panel");
const { DeliverableEditor } = await import("./deliverable-editor");
const { OrderPaymentPanel } = await import("./order-payment-panel");
const { saveDeliverableSectionAction } = await import("@/app/admin/orders/actions");

// The dialog asks the window for these, and finds its controls with a selector
// list, neither of which the shared DOM has.
Object.assign(fakeWindow, {
  requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
});
const simple = FakeElement.prototype.querySelectorAll;
FakeElement.prototype.querySelectorAll = function (this: FakeElement, selector: string) {
  if (!selector.includes(":not([disabled])")) return simple.call(this, selector);
  return this.all().filter((el) => ["BUTTON", "INPUT", "TEXTAREA"].includes(el.nodeName) && !el.disabled);
};

const everything = () => fakeDocument.body.all();
const dialog = () => everything().find((el) => el.getAttribute("role") === "dialog") ?? null;
const button = (name: string) => {
  const found = everything().find((el) => el.nodeName === "BUTTON" && accessibleName(el) === name);
  if (!found) throw new Error(`No button named ${name}`);
  return found;
};
const form = () => everything().find((el) => el.nodeName === "FORM")!;
const focused = () => fakeDocument.activeElement;
const settle = () => tick(250);

/** The shared click leaves a checkbox as it was, so it is flipped first. */
async function toggle(box: FakeElement) {
  Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box, !(box as FakeInput).checked);
  await fire(box, "click");
}

async function escape() {
  const { act } = await import("react");
  await act(async () => {
    fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
  });
  await settle();
}

const Heading = () => (
  <h1 id="order-heading" tabIndex={-1}>
    Order
  </h1>
);

beforeEach(() => {
  vi.useFakeTimers();
  // React builds one from a submitted form, which this DOM cannot supply.
  vi.stubGlobal("FormData", class {});
  h.status.mockReset().mockResolvedValue({ ok: true, message: "Status updated." });
  h.remove.mockReset().mockResolvedValue({ ok: true, message: "Removed Closing note." });
  h.refund.mockReset().mockResolvedValue({ ok: true, message: "Refund recorded." });
});

afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

describe("canceling the work", () => {
  const panel = (paid = true, listed = true) => (
    <>
      <Heading />
      <OrderWorkflowPanel orderId="o" status="queued" paid={paid} listed={listed} />
    </>
  );
  const choose = async (value: string) => {
    const select = everything().find((el) => el.nodeName === "SELECT")!;
    (select as unknown as { value: string }).value = value;
    await fire(select, "change");
  };
  const submit = async () => {
    button("Update status").focus();
    await fire(form(), "submit");
    await settle();
  };

  it("changes another status at once", async () => {
    await mount(panel());
    await submit();
    expect(dialog()).toBeNull();
    expect(h.status).toHaveBeenCalledWith("o", "in_progress", "", false);
  });

  it("asks first, with a name, a description and focus inside", async () => {
    await mount(panel());
    await choose("cancelled");
    await submit();
    expect(h.status).not.toHaveBeenCalled();
    expect(accessibleName(dialog()!)).toBe("Cancel the work on this order?");
    expect(description(dialog()!)).toContain("listed under Needs attention");
    expect(dialog()!.contains(focused())).toBe(true);
  });

  it.each([
    ["the keep button", () => click(button("Keep the work"))],
    ["Close", () => click(button("Close"))],
    ["Escape", escape],
  ])("does nothing on %s and returns focus", async (_name, leave) => {
    await mount(panel());
    await choose("cancelled");
    await submit();
    await leave();
    await settle();
    expect(dialog()).toBeNull();
    expect(h.status).not.toHaveBeenCalled();
    expect(focused()).toBe(button("Update status"));
  });

  it("calls once with the note and the email choice, and ends on the result", async () => {
    await mount(panel());
    await choose("cancelled");
    await type(everything().find((el) => el.nodeName === "TEXTAREA")!, "Sorry");
    await toggle(everything().find((el) => el.getAttribute("type") === "checkbox")!);
    await submit();
    await click(button("Cancel the work"));
    await settle();
    expect(h.status).toHaveBeenCalledTimes(1);
    expect(h.status).toHaveBeenCalledWith("o", "cancelled", "Sorry", true);
    expect(focused().textContent).toBe("Status updated.");
  });

  it.each([
    [true, false, "No refund is made. The order stays marked paid. You can put it back in the queue later."],
    [false, false, "No refund is made by this."],
  ])("words it for paid %s", async (paid, listed, words) => {
    await mount(panel(paid, listed));
    if (paid) await choose("cancelled");
    await submit();
    expect(description(dialog()!)).toBe(words);
  });
});

describe("removing a section", () => {
  const section = (id: string, title: string, status: string) => ({
    id,
    order_id: "o",
    kind: "section",
    title,
    status,
    body: "",
    sort_order: 10,
  });
  const editor = () => (
    <>
      <Heading />
      <DeliverableEditor
        orderId="o"
        deliverables={
          [section("a", "Direction", "draft"), section("b", "Closing note", "published")] as never
        }
        disputeOpen={false}
        delivered={false}
        everDelivered={false}
        paid
      />
    </>
  );
  const ask = async (title: string) => {
    button(`Remove ${title}`).focus();
    await click(button(`Remove ${title}`));
    await settle();
  };

  it("names the section, and the customer's page only when published", async () => {
    await mount(editor());
    await ask("Closing note");
    expect(accessibleName(dialog()!)).toContain("Closing note");
    expect(description(dialog()!)).toContain("It also leaves the customer's page.");
    await click(button("Keep it"));
    await settle();
    expect(h.remove).not.toHaveBeenCalled();
    expect(focused()).toBe(button("Remove Closing note"));
    await ask("Direction");
    expect(accessibleName(dialog()!)).toContain("Direction");
    expect(description(dialog()!)).not.toContain("customer's page");
  });

  it("puts focus on the result after a removal", async () => {
    await mount(editor());
    await ask("Closing note");
    await click(button("Remove section"));
    await settle();
    expect(h.remove).toHaveBeenCalledWith("b");
    expect(focused().textContent).toBe("Removed Closing note.");
  });

  it("puts focus on the alert after a failed one", async () => {
    h.remove.mockResolvedValue({ ok: false, error: "That item was not found." });
    await mount(editor());
    await ask("Closing note");
    await click(button("Remove section"));
    await settle();
    expect(focused().getAttribute("role")).toBe("alert");
    expect(focused().textContent).toBe("That item was not found.");
  });
});

describe("unsaved section text", () => {
  const editor = () => (
    <DeliverableEditor
      orderId="o"
      deliverables={
        [
          { id: "a", kind: "section", title: "Direction", body: "", status: "draft", sort_order: 10 },
          { id: "b", kind: "section", title: "Closing note", body: "", status: "draft", sort_order: 20 },
        ] as never
      }
      disputeOpen={false}
      delivered={false}
      everDelivered={false}
      paid
    />
  );
  const field = (id: string) => everything().find((el) => el.id === id);
  // The confirm dialog calls these without the window.
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", fakeWindow["requestAnimationFrame" as never]);
    vi.stubGlobal("cancelAnimationFrame", fakeWindow["cancelAnimationFrame" as never]);
  });
  const publish = () => button("Publish and mark delivered") as unknown as FakeInput;
  const start = async () => {
    await mount(editor());
    await click(button("Edit Direction"));
    await type(field("section-body-a")!, "Half a thought");
    await settle();
  };

  it("switches at once when nothing was typed", async () => {
    await mount(editor());
    await click(button("Edit Direction"));
    await click(button("Edit Closing note"));
    await settle();
    expect(dialog()).toBeNull();
    expect(field("section-body-b")).toBeTruthy();
    expect(publish().disabled).toBeFalsy();
  });

  it("blocks Publish with a reason while there are unsaved edits", async () => {
    await start();
    expect(publish().disabled).toBeTruthy();
    expect(field("publish-reason")!.textContent).toBe(
      "Save or cancel the section you are editing first.",
    );
    await click(button("Cancel"));
    await settle();
    expect(publish().disabled).toBeFalsy();
  });

  it.each(["Edit Closing note", "Add section"])("asks before %s drops the text", async (name) => {
    await start();
    await click(button(name));
    await settle();
    expect(accessibleName(dialog()!)).toBe("Discard unsaved changes?");
    expect(focused()).toBe(button("Keep editing"));
    expect(description(dialog()!)).toContain('"Direction" is not saved');
    await click(button("Keep editing"));
    await settle();
    expect(dialog()).toBeNull();
    expect((field("section-body-a") as unknown as { value: string }).value).toBe("Half a thought");
    await click(button(name));
    await settle();
    await click(button("Discard changes"));
    await settle();
    expect(field("section-body-a")).toBeUndefined();
    expect(publish().disabled).toBeFalsy();
  });
});

describe("saving a section", () => {
  const editor = (
    <DeliverableEditor
      orderId="o"
      deliverables={
        [
          { id: "a", kind: "section", title: "Direction", body: "", status: "draft", sort_order: 10 },
          { id: "b", kind: "section", title: "Closing note", body: "", status: "draft", sort_order: 20 },
        ] as never
      }
      disputeOpen={false}
      delivered={false}
      everDelivered={false}
      paid
    />
  );
  const field = (id: string) => everything().find((el) => el.id === id);
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", fakeWindow["requestAnimationFrame" as never]);
    vi.stubGlobal("cancelAnimationFrame", fakeWindow["cancelAnimationFrame" as never]);
  });

  it("locks the fields, and drops the question when the save answers", async () => {
    let answer!: (result: { ok: true; message: string }) => void;
    vi.mocked(saveDeliverableSectionAction).mockReturnValue(new Promise((done) => (answer = done)));
    await mount(editor);
    await click(button("Edit Direction"));
    await type(field("section-body-a")!, "Words");
    await fire(form(), "submit");
    expect(field("section-body-a")!.hasAttribute("readonly")).toBe(true);
    await click(button("Edit Closing note"));
    await settle();
    expect(dialog()).toBeTruthy();
    const { act } = await import("react");
    await act(async () => answer({ ok: true, message: "Saved." }));
    await settle();
    expect(dialog()).toBeNull();
    expect(field("section-body-b")).toBeTruthy();
    expect(fakeDocument.body.textContent).not.toContain("undefined");
  });
});

describe("the refund form", () => {
  function Refunds() {
    const [refunded, setRefunded] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setRefunded(500)}>
          Stripe reports a refund
        </button>
        <OrderPaymentPanel
          orderId="o"
          method="stripe"
          paymentStatus="paid"
          amountCents={4500}
          refundedCents={refunded}
          refundedAt={null}
          reportedAt={null}
          reference={null}
          nowEastern=""
          membership
          creditGiven={{ upgradeOrderNumber: null, creditCents: 100 } as never}
        />
      </>
    );
  }
  const amount = () => everything().find((el) => el.id === "refund-amount")! as unknown as { value: string };
  const tickBox = () =>
    everything().find((el) => el.getAttribute("type") === "checkbox" && el.hasAttribute("required"));

  it("sends the total it was drawn with", async () => {
    await mount(<Refunds />);
    await fire(form(), "submit");
    await settle();
    expect(h.refund).toHaveBeenCalledWith("o", 4500, "", true, false, 0);
  });

  it("clears the amount and the tick when the refunded total changes", async () => {
    await mount(<Refunds />);
    await toggle(tickBox()!);
    expect((tickBox() as FakeInput).checked).toBe(true);
    await click(button("Stripe reports a refund"));
    expect(amount().value).toBe("");
    await type(everything().find((el) => el.id === "refund-amount")!, "40.00");
    expect((tickBox() as FakeInput).checked).toBe(false);
  });
});
