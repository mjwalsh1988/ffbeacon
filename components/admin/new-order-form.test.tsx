import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const searchCustomersAction = vi.fn();
const createComplimentaryOrderAction = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  unstable_rethrow: () => {},
}));
vi.mock("@/app/admin/orders/actions", () => ({
  searchCustomersAction,
  createComplimentaryOrderAction,
  loadLeagueTeamsAction: vi.fn(),
}));

const { NewOrderForm } = await import("./new-order-form");

const FAILED = "The search could not be completed. Try again.";
const NONE = "No account has an email containing that.";

// React sets a select's choice through its options, which the fake DOM has none of.
Object.defineProperty(Object.getPrototypeOf(fakeDocument.createElement("select")), "options", {
  get: () => [],
});

let container: FakeElement;
let unmount: () => Promise<void>;
beforeEach(async () => {
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(<NewOrderForm products={[]} />));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
});
afterEach(() => unmount());

async function search(): Promise<string> {
  const field = container.querySelector("input")! as FakeElement & { value: string };
  await act(async () => {
    // Past React's own setter on the element, or it sees no change.
    Reflect.set(Object.getPrototypeOf(field), "value", `${field.value}buyer`, field);
    field.dispatchEvent(new FakeEvent("input"));
  });
  await act(async () => {
    container.querySelector("button")!.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
  return container.querySelector("[role=status]")!.textContent;
}

describe("finding a customer", () => {
  it("announces a failed search as a failure, never as no account", async () => {
    searchCustomersAction.mockResolvedValue({ ok: false, error: FAILED });
    expect(await search()).toBe(FAILED);
    // The request itself failing must not reach the error page either.
    searchCustomersAction.mockRejectedValue(new Error("network"));
    expect(await search()).toBe(FAILED);
  });

  it("says when no account matches, and drops an earlier failure", async () => {
    searchCustomersAction.mockResolvedValue({ ok: false, error: FAILED });
    await search();
    searchCustomersAction.mockResolvedValue({ ok: true, matches: [] });
    expect(await search()).toBe(NONE);
  });
});

describe("creating an order", () => {
  it("says to check the order list when no answer comes, and keeps the form", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    createComplimentaryOrderAction.mockRejectedValue(new Error("network"));
    // React reads the form during a transition, and the fake DOM has no real one.
    vi.stubGlobal("FormData", class {});
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new FakeEvent("submit"));
      await new Promise((done) => setTimeout(done, 5));
    });
    expect(container.querySelector("[role=alert]")!.textContent).toContain(
      "Check the order list in a new tab before you try again.",
    );
    expect(createComplimentaryOrderAction).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe("a free order made a moment ago", () => {
  it("is refused with a button that asks for the second one", async () => {
    createComplimentaryOrderAction.mockReset();
    createComplimentaryOrderAction.mockResolvedValue({ ok: false, duplicate: true, error: "Made already." });
    vi.stubGlobal("FormData", class {});
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new FakeEvent("submit"));
      await new Promise((done) => setTimeout(done, 5));
    });
    const anyway = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Create a second order anyway",
    )!;
    await act(async () => {
      anyway.dispatchEvent(new FakeEvent("click", { button: 0 }));
      await new Promise((done) => setTimeout(done, 5));
    });
    expect(createComplimentaryOrderAction.mock.calls[1][0]).toMatchObject({ confirmDuplicate: true });
    vi.unstubAllGlobals();
  });

  it("moves focus to the error when the second order fails", async () => {
    createComplimentaryOrderAction.mockReset();
    createComplimentaryOrderAction
      .mockResolvedValueOnce({ ok: false, duplicate: true, error: "Made already." })
      .mockResolvedValueOnce({ ok: false, error: "Not made." });
    vi.stubGlobal("FormData", class {});
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new FakeEvent("submit"));
      await new Promise((done) => setTimeout(done, 5));
    });
    const anyway = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Create a second order anyway",
    )!;
    await act(async () => {
      anyway.dispatchEvent(new FakeEvent("click", { button: 0 }));
      await new Promise((done) => setTimeout(done, 5));
    });
    const alert = container.querySelector("[role=alert]")!;
    expect(alert.textContent).toBe("Not made.");
    expect(fakeDocument.activeElement).toBe(alert);
    vi.unstubAllGlobals();
  });
});
