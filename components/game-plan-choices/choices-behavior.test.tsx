/** What the panel and the pass button say and where focus goes, driven in a small DOM. */

import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import "./_select-dom";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";

const save = vi.fn();
/** What the server sends back when the page is refreshed. */
let afterRefresh: () => void = () => {};
const refresh = vi.fn(() => afterRefresh());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/actions/game-plan-choices", () => ({ saveGamePlanChoice: save }));

const { applyChange, EMPTY_CHOICES } = await import("@/lib/league-blueprint/choices");
const { ChoicesPanel } = await import("./choices-panel");
const { ChoicesResult } = await import("./choices-result");
const { PassDeal } = await import("./pass-deal");

const options: ChoiceOptions = {
  isDynasty: true,
  players: [
    { id: "a", label: "Ann (WR)", rosterId: 1, teamName: "Mine" },
    { id: "b", label: "Bob (RB)", rosterId: 1, teamName: "Mine" },
  ],
  picks: [],
  teams: [{ rosterId: 2, label: "Two" }],
  positions: ["QB", "TE"],
};
const two = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a", "b"] };

let container: FakeElement;
let root: ReturnType<typeof createRoot>;
const render = (element: ReactElement) => act(async () => root.render(element));
const events: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  // The shared fake window has no events; the panel sends and hears two.
  events.length = 0;
  Object.assign(window, { dispatchEvent: (e: { type: string }) => events.push(e.type) });
  save.mockReset();
  refresh.mockClear();
  afterRefresh = () => {};
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  fakeDocument.activeElement = fakeDocument.body;
  vi.useRealTimers();
});

const button = (name: string) => {
  const found = container.querySelectorAll("button").find((b) => (b.getAttribute("aria-label") ?? b.textContent).startsWith(name));
  if (!found) throw new Error(`no button ${name}`);
  return found;
};
const press = (el: FakeElement, type = "click") =>
  act(async () => {
    el.focus();
    el.dispatchEvent(new FakeEvent(type, { button: 0 }));
    await vi.advanceTimersByTimeAsync(0);
  });
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(1300)));
const said = () => container.querySelectorAll('[role="status"]').at(-1)!.textContent;
const focused = () => fakeDocument.activeElement;

describe("the choices panel", () => {
  const show = (
    choices = two,
    over: { place?: "game-plan" | "trade-ideas"; outcome?: "applied" | "standard" | "unavailable" | "refused" | null } = {},
  ) =>
    render(
      <>
        <ChoicesPanel
          place={over.place ?? "game-plan"}
          headingLevel={2}
          sleeperLeagueId="123"
          rosterId={1}
          initial={{ choices, passes: 0 }}
          options={options}
          leftoverNames={{}}
          modelRead={null}
        />
        {over.outcome !== null && <ChoicesResult outcome={over.outcome ?? "applied"} />}
      </>,
    );
  /** The server applies each change to what it holds. */
  const serve = (stored = two) =>
    save.mockImplementation(async ({ change }) => {
      stored = applyChange(stored, change);
      return { ok: true, choices: stored, passes: 0 };
    });

  it("moves to the next remove button, then to the block's heading when the list is empty", async () => {
    serve();
    await show();
    await press(button("Remove Ann"));
    expect(focused()).toBe(button("Remove Bob"));
    expect(said()).toBe("Ann (WR) removed. Saved. Updating your plan.");
    await press(button("Remove Bob"));
    expect(focused().textContent).toBe("Your current choices");
  });

  it("goes back to what is stored when a save is refused, and says why", async () => {
    save.mockResolvedValue({ ok: false, error: "That was not saved. Try again." });
    await show();
    await press(button("Remove Ann"));
    expect(said()).toBe("That was not saved. Try again.");
    expect(button("Remove Ann")).toBeTruthy();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["applied", "Your plan is up to date."],
    ["standard", "Saved. This page is showing the standard plan, which leaves your choices out."],
    ["unavailable", "Saved, but your version could not be built just now. This is the standard plan. Reload in a minute."],
    ["refused", "Saved, but a new plan could not be built just now. Reload in a minute."],
    [null, "Saved, but a new plan could not be built just now. Reload in a minute."],
  ] as const)("says what the refreshed page did (%s)", async (outcome, text) => {
    serve();
    await show(two, { outcome });
    await press(button("Remove Ann"));
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(said()).toBe(text);
  });

  it("resets only after a second press, with a way out", async () => {
    serve();
    await show();
    await press(button("Reset everything"));
    expect(save).not.toHaveBeenCalled();
    expect(focused()).toBe(button("Yes, reset everything"));
    await press(button("Keep my choices"));
    expect(save).not.toHaveBeenCalled();
    expect(focused()).toBe(button("Reset everything"));
    await press(button("Reset everything"));
    await press(button("Yes, reset everything"));
    expect(save.mock.calls.map((c) => c[0].change)).toEqual([{ kind: "reset" }]);
    expect(focused().textContent).toBe("Your choices for this team");
    expect(said()).toBe("Everything is reset. Saved. Updating your plan.");
    expect(events).toEqual(["ffbeacon:passes-cleared"]);
    expect(container.textContent).not.toContain("Reset everything");
  });

  it("saves one name on Add and none while the list is arrowed", async () => {
    serve(EMPTY_CHOICES);
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    const list = container.querySelector("select")!;
    for (const value of ["a", "b"]) {
      await act(async () => {
        Object.assign(list, { value });
        list.dispatchEvent(new FakeEvent("change"));
      });
    }
    expect(save).not.toHaveBeenCalled();
    const add = button("Add to players I will not trade");
    await press(add);
    expect(save.mock.calls.map((c) => c[0].change)).toEqual([{ kind: "add", list: "never-trade-player", id: "b" }]);
    expect(focused()).toBe(add);
    // Each picker has a status of its own, so look for the panel's among them.
    const spoken = container.querySelectorAll('[role="status"]').map((el) => el.textContent);
    expect(spoken.filter((text) => text.includes("Bob"))).toEqual(["Bob (RB) added. Saved. Updating your plan."]);
  });

  it("lands on the note that replaces a list the member has just filled", async () => {
    const nearlyFull = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a", ...Array.from({ length: 23 }, (_, i) => `p${i}`)] };
    serve(nearlyFull);
    await show(nearlyFull);
    await press(button("Add or change choices"));
    const list = container.querySelector("select")!;
    await act(async () => {
      Object.assign(list, { value: "b" });
      list.dispatchEvent(new FakeEvent("change"));
    });
    await press(button("Add to players I will not trade"));
    expect(focused().textContent).toContain("holds 25, and it is full");
  });

  it("describes wanted positions as each page uses them", async () => {
    await show(EMPTY_CHOICES, { place: "trade-ideas" });
    await press(button("Add or change choices"));
    expect(container.textContent).toContain("Trade ideas start with these positions filled in.");
    expect(container.textContent).not.toContain("look here first");
  });
});

describe("the pass button", () => {
  const deal = (dealKey: string | null, isNew = true) => (
    <>
      <h3 id="shape" tabIndex={-1}>
        Pivot
      </h3>
      <PassDeal
        sleeperLeagueId="123"
        rosterId={1}
        dealKey={dealKey}
        isNew={isNew}
        headline={dealKey && `Deal ${dealKey}`}
        shape="pivot"
        teamName="Two"
        headingId="shape"
      />
    </>
  );
  const passAndGet = async (next: ReactElement) => {
    save.mockResolvedValue({ ok: true, choices: EMPTY_CHOICES, passes: 1 });
    afterRefresh = () => root.render(next);
    await render(deal("A"));
    await press(button("Not interested"));
  };

  it("offers the replacement, keeping focus on the button", async () => {
    await passAndGet(deal("B"));
    expect(save.mock.calls[0][0].change).toEqual({ kind: "pass", key: "A" });
    expect(said()).toBe("Passed. Here is another: Deal B");
    expect(focused()).toBe(button("Not interested"));
  });

  it("never offers a passed deal, or the standard plan's deal, as another", async () => {
    await passAndGet(deal("B", false));
    expect(said()).toBe("Passed. Another one could not be found just now. Reload the page in a minute.");
  });

  it("moves to the shape's heading when the button has gone", async () => {
    await passAndGet(deal(null));
    expect(said()).toBe("Passed. There is no other pivot to suggest right now.");
    expect(focused().id).toBe("shape");
  });

  it("says why when the pass is refused", async () => {
    save.mockResolvedValue({ ok: false, error: "That was not saved. Try again." });
    await render(deal("A"));
    await press(button("Not interested"));
    expect(said()).toBe("That was not saved. Try again.");
    expect(refresh).not.toHaveBeenCalled();
  });
});
