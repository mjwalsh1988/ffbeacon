import {
  fakeDocument,
  FakeEvent,
  FakeInput,
  type FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("../../delete-actions", () => ({ deleteAccountAction: h.action }));

const { DeleteAccountForm } = await import("./delete-account-form");

const USER = "33333333-3333-4333-8333-333333333333";
const EMAIL = "sam@example.com";

let container: FakeElement;
let root: Root;

const find = (name: string) => container.all().find((el) => el.nodeName === name)!;
const box = () => container.all().find((el) => el.getAttribute("type") === "checkbox")!;
const field = () => container.all().find((el) => el.getAttribute("type") === "text")!;
const alerts = () => container.all().filter((el) => el.getAttribute("role") === "alert");
const alert = () => alerts()[0]!;

async function type(text: string) {
  const input = field();
  Object.getOwnPropertyDescriptor(FakeInput.prototype, "value")!.set!.call(input, text);
  await act(async () => {
    input.dispatchEvent(new FakeEvent("input"));
  });
}

async function submit() {
  find("BUTTON").focus();
  await act(async () => {
    find("FORM").dispatchEvent(new FakeEvent("submit"));
  });
}

beforeEach(async () => {
  // React reads the submitted form into one, which the fake DOM cannot give it.
  vi.stubGlobal("FormData", class {});
  h.action.mockReset().mockResolvedValue({ ok: true, failedStep: null });
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(<DeleteAccountForm userId={USER} confirmation={EMAIL} confirmWith="email address" />),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  vi.unstubAllGlobals();
});

describe("DeleteAccountForm", () => {
  it("moves focus to the result, which replaces the form", async () => {
    await type(EMAIL);
    await submit();
    expect(h.action).toHaveBeenCalledWith({ userId: USER, confirmation: EMAIL, checkedDonations: [] });
    expect(box()).toBeUndefined();
    expect(find("FORM")).toBeUndefined();
    expect(fakeDocument.activeElement.nodeName).toBe("P");
    expect(fakeDocument.activeElement.textContent).toBe(`The account ${EMAIL} is deleted.`);
  });

  it("names the step and the account id when the last check did not finish", async () => {
    h.action.mockResolvedValue({ ok: true, failedStep: "order files" });
    await type(EMAIL);
    await submit();
    expect(fakeDocument.activeElement.textContent).toContain("The step that failed: order files.");
    expect(fakeDocument.activeElement.textContent).toContain(USER);
  });

  it("puts focus back in the field on a refusal, with the reason beside it", async () => {
    h.action.mockResolvedValue({ ok: false, error: "No." });
    await type(EMAIL);
    await submit();
    expect(alert().textContent).toBe("No.");
    expect(fakeDocument.activeElement).toBe(find("INPUT"));
    expect(find("INPUT").getAttribute("aria-describedby")).toContain(alert().id);
  });

  it("does not ask the server when the text does not match", async () => {
    await type("someone@example.com");
    await submit();
    expect(h.action).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(find("INPUT"));
  });

  it("warns of a dispute nobody can be matched to, and waits for the box", async () => {
    const text = "A donation of $25.00 made on December 3, 2026.";
    await act(async () =>
      root.render(
        <DeleteAccountForm
          userId={USER}
          confirmation={EMAIL}
          confirmWith="email address"
          disputes={[{ id: "d1", text }]}
        />,
      ),
    );
    expect(alert().textContent).toContain(text);
    expect(box().getAttribute("aria-describedby")).toBe(alert().id);
    const label = container.all().find((el) => el.getAttribute("for") === box().id)!;
    expect(label.textContent).toBe("I have checked this dispute, and it does not belong to this member");
    expect(label.getAttribute("class")).toContain("min-h-11");

    await type(EMAIL);
    await submit();
    expect(h.action).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(box());
    expect(alerts()[1]!.textContent).toBe("Check this box first. Nothing was deleted.");
    expect(box().getAttribute("aria-describedby")).toContain(alerts()[1]!.id);

    Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box(), true);
    await act(async () => {
      box().dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    await submit();
    expect(h.action).toHaveBeenCalledWith({ userId: USER, confirmation: EMAIL, checkedDonations: ["d1"] });
  });

  it("sends one request however often it is submitted while one is running", async () => {
    let finish = (_: unknown) => {};
    h.action.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await type(EMAIL);
    await submit();
    expect(find("BUTTON").getAttribute("aria-disabled")).toBe("true");
    await submit();
    expect(h.action).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true, failedStep: null }));
    expect(find("FORM")).toBeUndefined();
  });
});
