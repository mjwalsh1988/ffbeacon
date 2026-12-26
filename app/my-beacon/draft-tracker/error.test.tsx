import {
  fakeDocument,
  FakeEvent,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// The real Link wants browser globals to prefetch.
vi.mock("next/link", () => ({ default: () => null }));

const { default: DraftTrackerError } = await import("./error");

describe("draft tracker error page", () => {
  it("takes focus, says the draft was not deleted, and retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("reportError", vi.fn());
    const reset = vi.fn();
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () =>
      root.render(<DraftTrackerError error={new Error("x")} reset={reset} />),
    );

    const heading = container.querySelectorAll("h2")[0] as FakeElement;
    expect(fakeDocument.activeElement).toBe(heading);
    expect(heading.getAttribute("tabindex")).toBe("-1");
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.textContent).toContain("Your saved drafts and picks have not been deleted.");
    // The layout supplies main and the h1.
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(container.querySelectorAll("h1")).toHaveLength(0);

    const retry = container.querySelectorAll("button").find((b) => b.textContent === "Try again")!;
    await act(async () => {
      retry.dispatchEvent(new FakeEvent("click", { button: 0 }));
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
  });
});
