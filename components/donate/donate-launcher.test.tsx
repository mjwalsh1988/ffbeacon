/** The donation form is fetched when the panel is opened, and the wait is said (audit 1039). */
import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  createPortal: (node: ReactNode) => node,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
const download = vi.hoisted(() => ({ failures: 0 }));
vi.mock("@/components/donate/donate-form", () => ({
  get DonateForm() {
    if (download.failures > 0) {
      download.failures -= 1;
      throw new Error("offline");
    }
    return function DonateForm() {
      return <p>The form</p>;
    };
  },
}));

const { DonateLauncher } = await import("./donate-launcher");

let root: ReturnType<typeof createRoot>;
let container: FakeElement;

afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

const click = async (el: FakeElement) => {
  await act(async () => void el.dispatchEvent(new FakeEvent("click", { button: 0 })));
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const mount = async () => {
    Object.assign(window, { requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, setTimeout, clearTimeout });
    container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    root = createRoot(container as unknown as Element);
    await act(async () => root.render(<DonateLauncher />));
};

describe("DonateLauncher", () => {
  it("opens the panel with its heading and then the form", async () => {
    await mount();
    expect(container.textContent).not.toContain("The form");

    await click(container.querySelector("button")!);
    expect(container.textContent).toContain("Donate to FF Beacon");
    expect(container.textContent).toContain("The form");
  });

  it("loads the form on Try again and keeps focus in the panel", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    download.failures = 1;
    await mount();
    await click(container.querySelector("button")!);
    expect(container.textContent).toContain("The donation form could not load.");

    const again = container.querySelectorAll("button").find((b) => b.textContent === "Try again")!;
    await click(again);
    expect(container.textContent).toContain("The form");
    expect(fakeDocument.activeElement).toBe(container.querySelector("h2"));
  });
});
