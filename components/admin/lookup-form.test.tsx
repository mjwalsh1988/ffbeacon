import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
// React reads the form when a submit starts a transition; the fake DOM has no real one.
vi.stubGlobal("FormData", class {});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/app/admin/orders/actions", () => ({}));

const { LookupForm } = await import("./lookup-form");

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

const form = (answer: { href: string } | { error: string }) => (
  <LookupForm name="Find" label="Email" button="Open" action={async () => answer} />
);

describe("LookupForm", () => {
  it("never puts the text in an address", async () => {
    const container = await mount(form({ error: "x" }));
    expect(container.querySelector("form")?.getAttribute("method")).toBe("post");
    expect(container.querySelector("input")?.getAttribute("name")).toBeNull();
  });

  it("opens the page the action names", async () => {
    const container = await mount(form({ href: "/admin/membership/u1" }));
    await fire(container.querySelector("form")!, "submit");
    expect(push).toHaveBeenCalledWith("/admin/membership/u1");
  });

  it("moves to the message when nothing is found", async () => {
    const container = await mount(form({ error: "No member found." }));
    await fire(container.querySelector("form")!, "submit");
    expect(fakeDocument.activeElement.textContent).toBe("No member found.");
  });
});
