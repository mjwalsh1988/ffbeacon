import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const searchCustomersAction = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/admin/orders/actions", () => ({
  searchCustomersAction,
  createComplimentaryOrderAction: vi.fn(),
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
