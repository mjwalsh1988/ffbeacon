/** What the panel and the pass button say and where focus goes, driven in a small DOM. */

import { fakeDocument, FakeEvent, FakeInput, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import "./_select-dom";
import { act, type ComponentProps, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";

const save = vi.fn();
/** What the server sends back when the page is refreshed. */
let afterRefresh: () => void = () => {};
const refresh = vi.fn(() => afterRefresh());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/actions/game-plan-choices", () => ({ saveGamePlanChoice: save }));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

const { applyChange, EMPTY_CHOICES } = await import("@/lib/league-blueprint/choices");
const { ChoicesNotice } = await import("./choices-notice");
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
  teams: [
    { rosterId: 2, label: "Two" },
    { rosterId: 3, label: "Three" },
  ],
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
  window.location.hash = "";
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
    over: {
      place?: "game-plan" | "trade-ideas";
      outcome?: "applied" | "standard" | "unavailable" | "refused" | null;
      passes?: number;
      unread?: boolean;
    } = {},
  ) =>
    render(
      <>
        <ChoicesPanel
          place={over.place ?? "game-plan"}
          headingLevel={2}
          sleeperLeagueId="123"
          rosterId={1}
          initial={over.unread ? null : { choices, passes: over.passes ?? 0 }}
          options={over.unread ? null : options}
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
    expect(panelSaid()).toBe("Ann (WR): That was not saved. Try again.");
    const status = button("Remove Ann").getAttribute("aria-describedby")!;
    expect(fakeDocument.getElementById(status)!.textContent).toContain("That was not saved.");
    await settle();
    expect(refresh).not.toHaveBeenCalled();
  });

  /** The panel's own line. Each picker has a status of its own above or below it. */
  const panelSaid = () =>
    container.querySelectorAll('[role="status"]').find((el) => el.id.endsWith("-status"))!.textContent;
  const check = (label: string) => {
    const box = container.querySelectorAll("label").find((l) => l.textContent === label)!.querySelector("input") as FakeInput;
    // As a browser does, before the click is heard. React watches the node's own setter.
    const on = box.type === "radio" || !box.checked;
    Object.getOwnPropertyDescriptor(FakeInput.prototype, "checked")!.set!.call(box, on);
    return press(box);
  };
  const boxOf = (label: string) =>
    container.querySelectorAll("label").find((l) => l.textContent === label)!.querySelector("input") as unknown as { checked: boolean };
  const refuse = { ok: false, error: "That was not saved. Try again." };
  /** Saves that answer when told to. */
  const hold = () => {
    const answers: ((result: object) => void)[] = [];
    save.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    return (at: number, result: object) =>
      act(async () => {
        answers[at](result);
        await vi.advanceTimersByTimeAsync(0);
      });
  };
  const ok = (choices: object) => ({ ok: true, choices: { ...EMPTY_CHOICES, ...choices }, passes: 0 });

  it("says the same refusal again the second time it happens", async () => {
    const answer = hold();
    await show();
    await press(button("Remove Ann"));
    await answer(0, refuse);
    const first = container.querySelectorAll("span").find((s) => s.textContent === panelSaid());
    await press(button("Remove Ann"));
    expect(panelSaid()).toBe("");
    await answer(1, refuse);
    expect(panelSaid()).toBe("Ann (WR): That was not saved. Try again.");
    expect(container.querySelectorAll("span").find((s) => s.textContent === panelSaid())).not.toBe(first);
  });

  it("keeps naming a refused change after a later one is saved and the page is refreshed", async () => {
    const answer = hold();
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    await check("Two");
    await check("Three");
    await answer(0, refuse);
    expect(panelSaid()).toBe("Two: That was not saved. Try again.");
    await answer(1, ok({ neverTradeWithRosterIds: [3] }));
    expect(panelSaid()).toBe("Three left out. Saved. Updating your plan. Not saved: Two.");
    await settle();
    expect(panelSaid()).toBe("Your plan is up to date. Not saved: Two.");
    expect([boxOf("Two").checked, boxOf("Three").checked]).toEqual([false, true]);
  });

  it("shows a refusal beside the control it was made with, and drops it on the next change", async () => {
    save.mockResolvedValue(refuse);
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    await check("Tight ends");
    const fields = container.querySelectorAll("fieldset").find((f) => f.textContent.startsWith("Positions I want"))!;
    const ids = fields.getAttribute("aria-describedby")!.split(" ");
    expect(ids.map((id) => fakeDocument.getElementById(id)!.textContent)).toContain(
      "Tight ends: That was not saved. Try again.",
    );
    expect(boxOf("Tight ends").checked).toBe(false);
    serve(EMPTY_CHOICES);
    await check("Two");
    expect(fields.getAttribute("aria-describedby")!.split(" ")).toHaveLength(1);
  });

  it("does not call the plan up to date while another change is waiting", async () => {
    serve();
    await show();
    await press(button("Remove Ann"));
    // The next change is made while the refresh runs, and has no answer yet.
    let answer: (result: object) => void = () => {};
    afterRefresh = () => {
      save.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      button("Remove Bob").dispatchEvent(new FakeEvent("click", { button: 0 }));
    };
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(panelSaid()).not.toContain("up to date");
    afterRefresh = () => {};
    await act(async () => {
      answer(ok({}));
      await vi.advanceTimersByTimeAsync(0);
    });
    await settle();
    expect(panelSaid()).toBe("Your plan is up to date.");
  });

  it("shows what is stored when a reset only got half way", async () => {
    save.mockResolvedValue({
      ok: false,
      error: "Your choices were cleared, but the trade ideas you passed on were not. Try again.",
      stored: { choices: EMPTY_CHOICES, passes: 2 },
    });
    await show(two, { passes: 2 });
    await press(button("Reset everything"));
    await press(button("Yes, reset everything"));
    expect(container.textContent).not.toContain("Ann (WR)");
    expect(button("Remove all 2 passes")).toBeTruthy();
    expect(events).toEqual([]);
    expect(button("Reset everything").getAttribute("aria-describedby")).toBeTruthy();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(panelSaid()).toBe(
      "Your plan is up to date. Your choices were cleared, but the trade ideas you passed on were not. Try again.",
    );
  });

  it("does not ask about a reset again once the choices went another way", async () => {
    serve({ ...EMPTY_CHOICES, neverTradePlayerIds: ["a"] });
    await show({ ...EMPTY_CHOICES, neverTradePlayerIds: ["a"] });
    await press(button("Reset everything"));
    await press(button("Remove Ann"));
    await press(button("Add or change choices"));
    await check("Two");
    expect(container.textContent).not.toContain("Yes, reset everything");
    expect(button("Reset everything")).toBeTruthy();
  });

  it("saves a direction on its button only, however many are arrowed past", async () => {
    serve(EMPTY_CHOICES);
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    await check("I am competing");
    await check("I am rebuilding");
    expect(save).not.toHaveBeenCalled();
    expect(container.textContent).toContain("This pick is not saved yet.");
    const saveButton = button("Save direction");
    await press(saveButton);
    expect(save.mock.calls.map((c) => c[0].change)).toEqual([{ kind: "direction", direction: "rebuild" }]);
    expect(focused()).toBe(saveButton);
    expect(panelSaid()).toBe("Direction set: rebuilding. Saved. Updating your plan.");
    expect(container.textContent).not.toContain("This pick is not saved yet.");
    await press(saveButton);
    expect(save).toHaveBeenCalledTimes(1);
    expect(panelSaid()).toBe("That direction is already saved.");
  });

  it("goes back to the saved direction when a new one is refused", async () => {
    save.mockResolvedValue(refuse);
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    await check("I am competing");
    await press(button("Save direction"));
    expect(boxOf("Use FF Beacon's read").checked).toBe(true);
    expect(panelSaid()).toBe("My direction: That was not saved. Try again.");
  });

  it("keeps the panel, the controls and focus when a refresh cannot read them", async () => {
    serve();
    await show();
    await press(button("Add or change choices"));
    await press(button("Remove Ann"));
    const on = focused();
    afterRefresh = () => void show(two, { unread: true, outcome: "unavailable" });
    await settle();
    expect(focused()).toBe(on);
    expect(container.contains(on)).toBe(true);
    expect(panelSaid()).toContain("Saved, but your version could not be built just now.");
    expect(container.textContent).toContain("Teams I will not trade with");
  });

  it("moves to the heading when a refused addition takes away the button in use", async () => {
    const answer = hold();
    await show(EMPTY_CHOICES);
    await press(button("Add or change choices"));
    await check("Two");
    await act(async () => button("Remove Two").focus());
    await answer(0, refuse);
    expect(focused().textContent).toBe("Your current choices");
  });

  it("takes focus when a link to it opened the page, and never otherwise", async () => {
    await show();
    expect(focused()).toBe(fakeDocument.body);
    await act(async () => root.render(null));
    window.location.hash = "#my-choices";
    await show();
    expect(focused().id).toBe("my-choices");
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

  it("goes back to the filter box when the addition that filled a list is refused", async () => {
    const nearlyFull = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a", ...Array.from({ length: 23 }, (_, i) => `p${i}`)] };
    const answer = hold();
    await show(nearlyFull);
    await press(button("Add or change choices"));
    const list = container.querySelector("select")!;
    await act(async () => {
      Object.assign(list, { value: "b" });
      list.dispatchEvent(new FakeEvent("change"));
    });
    await press(button("Add to players I will not trade"));
    expect(focused().textContent).toContain("holds 25, and it is full");
    await answer(0, refuse);
    expect(focused().tagName).toBe("INPUT");
    expect(container.contains(focused())).toBe(true);
  });

  it("describes wanted positions as each page uses them", async () => {
    await show(EMPTY_CHOICES, { place: "trade-ideas" });
    await press(button("Add or change choices"));
    expect(container.textContent).toContain("Trade ideas start with these positions filled in.");
    expect(container.textContent).not.toContain("look here first");
  });
});

describe("switching between your version and the standard one", () => {
  const notice = (state: ComponentProps<typeof ChoicesNotice>["state"]) =>
    render(
      <>
        <h2 id="my-choices" tabIndex={-1}>
          Choices
        </h2>
        <ChoicesNotice state={state} noun="plan" standardHref="/std" customHref="/mine" />
      </>,
    );
  const link = () => container.querySelectorAll("a")[1];

  it("keeps focus on the one link both ways and says which view this is", async () => {
    await notice({ kind: "applied", summary: "x" });
    const el = link();
    await press(el);
    expect(said()).toBe("Loading the standard plan.");
    await notice({ kind: "standard" });
    expect(link()).toBe(el);
    expect(focused()).toBe(el);
    expect(el.textContent).toBe("Go back to your plan");
    expect(said()).toBe("This is the standard plan. Your choices are still saved.");
    await press(el);
    await notice({ kind: "applied", summary: "x" });
    expect(focused()).toBe(el);
    expect(said()).toBe("This is your plan, with your choices used.");
  });

  it("moves to the notice, or to the panel, when the link does not come back", async () => {
    await notice({ kind: "standard" });
    await press(link());
    await notice({ kind: "unavailable", reason: "failed" });
    expect(focused().textContent).toContain("your version could not be built just now");
    expect(said()).toContain("could not be used");
    await notice({ kind: "standard" });
    await press(link());
    await render(
      <h2 id="my-choices" tabIndex={-1}>
        Choices
      </h2>,
    );
    expect(focused().id).toBe("my-choices");
  });

  it("says nothing when the view changes without the link", async () => {
    await notice({ kind: "applied", summary: "x" });
    await notice({ kind: "standard" });
    expect(said()).toBe("");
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

  it("stops naming a replacement that has itself been replaced", async () => {
    await passAndGet(deal("B"));
    await render(deal("C"));
    expect(said()).toBe("");
  });

  it("moves to the shape's heading when a change elsewhere takes the button away", async () => {
    await render(deal("A"));
    await act(async () => button("Not interested").focus());
    await render(deal(null));
    expect(focused().id).toBe("shape");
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
    const why = button("Not interested").getAttribute("aria-describedby")!;
    expect(fakeDocument.getElementById(why)!.textContent).toBe("That was not saved. Try again.");
  });
});
