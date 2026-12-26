import {
  fakeDocument,
  FakeEvent,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

/** A check that never reaches the server answers in place; the page stays. */

const actions = vi.hoisted(() => ({ requestUpgradeWhatIf: vi.fn() }));
vi.mock("@/app/leagues/[league_id]/positional-war/actions", () => actions);
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

const { UpgradeWhatIfPanel } = await import("./upgrade-panel");

// The fake DOM has no select options; react-dom walks them when it mounts one.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.children;
  },
});

describe("upgrade check with no connection", () => {
  it("says the check could not be run and reports the error", async () => {
    const failure = new TypeError("Failed to fetch");
    actions.requestUpgradeWhatIf.mockRejectedValue(failure);
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () =>
      root.render(
        <UpgradeWhatIfPanel
          sleeperLeagueId="123"
          viewerRosterId={1}
          searchedUsername={null}
          focusedRosterId={null}
          availability={{ ok: true }}
        />,
      ),
    );
    const check = container.querySelectorAll("button").find((b) => /^Check /.test(b.textContent));
    await act(async () => {
      check!.dispatchEvent(new FakeEvent("click", { button: 0 }));
      await new Promise((done) => setTimeout(done, 5));
    });

    expect(container.querySelector("[role=status]")?.textContent).toBe(
      "That check could not be run. Try again.",
    );
    expect(report).toHaveBeenCalledWith(failure);
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
    vi.unstubAllGlobals();
  });
});
