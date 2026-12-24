/** The Refresh my leagues button: name, busy state, focus and announcements. */
import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, startTransition, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ action: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/app/actions/league-list", () => ({ refreshMyLeagueList: h.action }));

import { LeagueListRefresh, type LeagueListOutcome } from "@/components/league-list-refresh";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** Stands in for the page: router.refresh brings a new render later, in a transition. */
let arrive: (outcome: LeagueListOutcome) => void = () => {};
function Page() {
  const [outcome, setOutcome] = useState<LeagueListOutcome>("listed");
  h.refresh.mockImplementation(() => {
    const next = deferred<LeagueListOutcome>();
    arrive = next.resolve;
    startTransition(async () => {
      const value = await next.promise;
      startTransition(() => setOutcome(value));
    });
  });
  return <LeagueListRefresh outcome={outcome} />;
}

let container: FakeElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  h.action.mockReset().mockResolvedValue({ ok: true });
  h.refresh.mockReset();
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () => root.render(<Page />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  fakeDocument.activeElement = fakeDocument.body;
});

const button = () => container.querySelector("button")!;
const status = () => container.querySelector("[role=status]")!.textContent;
const press = () =>
  act(async () => {
    button().dispatchEvent(new FakeEvent("click", { button: 0 }));
  });

describe("Refresh my leagues", () => {
  it("is a named button, described by help text, silent until pressed", () => {
    expect(button().textContent).toBe("Refresh my leagues");
    expect(button().getAttribute("aria-label")).toBeNull();
    expect(button().getAttribute("aria-disabled")).toBe("false");
    expect(container.textContent).toContain("Sync all updates the standings.");
    expect(container.all().filter((el) => el.getAttribute("role") === "status")).toHaveLength(1);
    expect(status()).toBe("");
  });

  it("stays busy, focused and quiet about success until the new list arrives", async () => {
    button().focus();
    await press();
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect(fakeDocument.activeElement).toBe(button());
    expect(status()).toBe("Refreshing your league list.");

    await press();
    expect(h.action).toHaveBeenCalledTimes(1);

    await act(async () => arrive("listed"));
    expect(status()).toBe("Your league list is up to date.");
    expect(button().getAttribute("aria-disabled")).toBe("false");
    expect(fakeDocument.activeElement).toBe(button());
  });

  it.each([
    ["empty", "Sleeper shows no leagues for this season."],
    ["failed", "Sleeper did not answer. Your list was not refreshed."],
  ] as const)("keeps focus and says so when the new page is %s", async (outcome, message) => {
    button().focus();
    await press();
    await act(async () => arrive(outcome));
    expect(status()).toBe(message);
    expect(fakeDocument.activeElement).toBe(button());
    // There is no Sync all on the page then.
    expect(container.textContent).not.toContain("Sync all");
  });

  it("says why it failed and asks for no new page", async () => {
    h.action.mockResolvedValue({ ok: false, error: "Sleeper did not answer." });
    await press();
    expect(status()).toBe("Sleeper did not answer.");
    expect(h.refresh).not.toHaveBeenCalled();
    expect(button().getAttribute("aria-disabled")).toBe("false");
  });

  it("says so when the request never got through", async () => {
    h.action.mockRejectedValue(new Error("offline"));
    await press();
    expect(status()).toContain("did not go through");
  });
});
