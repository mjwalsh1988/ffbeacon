import { everything, mount, tags, text } from "./room-test-dom";
import { tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClockBand, SEE_RESULTS_LINK_ID, type ClockBandProps } from "./clock-band";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const props = (over: Partial<ClockBandProps> = {}): ClockBandProps => ({
  status: "live",
  pickNo: 18,
  teams: 12,
  totalPicks: 240,
  onClock: { teamName: "Team 7", memberName: "Jo", kind: "member", isMe: false, autopick: false },
  isOwner: false,
  mine: { picksUntil: 1 },
  pickTimerSeconds: 60,
  cpuAutopick: true,
  cpuPickSpeedSeconds: 3,
  pausedAutomatically: false,
  resultsHref: "/mock-draft/ABC/results",
  deadlineAt: "2026-12-31T12:00:42Z",
  pausedRemainingMs: null,
  ...over,
});

async function show(over: Partial<ClockBandProps> = {}) {
  await unmount();
  await mount(createElement(ClockBand, props(over)));
  return text();
}

/** Mounts once, so later props reach the same component. */
async function mountRerender(first: ClockBandProps) {
  let set: (next: ClockBandProps) => void = () => {};
  function Holder() {
    const [given, setGiven] = useState(first);
    set = setGiven;
    return createElement(ClockBand, given);
  }
  await mount(createElement(Holder));
  return {
    rerender: async (next: ClockBandProps) => {
      await act(async () => set(next));
    },
  };
}

describe("ClockBand", () => {
  it("is a named section with one timer and no live region of its own", async () => {
    const shown = await show();
    expect(tags("section")[0]!.getAttribute("aria-label")).toBe("On the clock");
    const timer = everything().find((el) => el.getAttribute("role") === "timer")!;
    expect(timer.textContent).toBe("Time left 0:42");
    expect(timer.getAttribute("aria-live")).toBeNull();
    expect(shown).toContain("Team 7 is on the clock");
    expect(shown).toContain("Round 2, pick 6. Pick 18 overall. You pick next.");
  });

  it("words the reader's wait", async () => {
    expect(await show({ mine: { picksUntil: 12 } })).toContain("You pick in 12 picks.");
    expect(await show({ mine: { picksUntil: null } })).toContain("You have no picks left.");
    expect(await show({ mine: null })).not.toContain("You pick");
  });

  it("covers the reader's turn, computer and empty teams", async () => {
    const me = { teamName: "Team 7", memberName: "Sam", kind: "member", isMe: true, autopick: false } as const;
    expect(await show({ onClock: me, pickNo: 19 })).toContain("You are on the clock");
    const computer = { teamName: "Team 3", memberName: null, kind: "computer", isMe: false, autopick: false } as const;
    const instant = await show({ onClock: computer, cpuPickSpeedSeconds: 0 });
    expect(instant).toContain("Computer");
    const named = await show({ onClock: { ...computer, cpuPlan: "rebuild" }, cpuPickSpeedSeconds: 0 });
    expect(named).toContain("Computer mode: Rebuilder");
    expect(instant).toContain("Picking");
    const empty = { teamName: "Team 4", memberName: null, kind: "empty", isMe: false, autopick: false } as const;
    expect(await show({ onClock: empty, isOwner: true, cpuAutopick: false })).toContain(
      "You pick for them. Pick 18 overall.",
    );
    expect(await show({ onClock: empty, cpuAutopick: false })).toContain("The room owner picks for them.");
    expect(await show({ onClock: empty, cpuAutopick: false, deadlineAt: null })).toContain("No time limit");
    const paused = { onClock: empty, status: "paused" } as const;
    expect(await show({ ...paused, isOwner: true })).toContain("You pick for Team 4 when it resumes.");
    expect(await show(paused)).toContain("The room owner picks for Team 4 when it resumes.");
  });

  it("words no timer, out of time, paused and finished", async () => {
    await show({ deadlineAt: null, pickTimerSeconds: null });
    expect(timer()).toBeUndefined();
    const out = await show({ deadlineAt: "2026-12-31T11:59:59Z", cpuAutopick: false });
    expect(out).toContain("Jo is out of time");
    expect(out).toContain("The draft waits for this pick.");
    expect(out).toContain("0:00");
    const paused = await show({ status: "paused", deadlineAt: null, pausedRemainingMs: 20_000 });
    expect(paused).toContain("Jo picks when it resumes.");
    expect(paused).toContain("0:20");
    expect(await show({ status: "paused", pausedAutomatically: true })).toContain("Paused because nobody was here.");
    const done = await show({ status: "complete", pickNo: null, onClock: null, deadlineAt: null });
    expect(done).toContain("All 240 picks are in.");
    expect(done).toContain("That is the draft");
    expect(tags("a")[0]!.textContent).toBe("See your grade");
    expect(tags("a")[0]!.getAttribute("id")).toBe(SEE_RESULTS_LINK_ID);
  });

  it("finishes with no React key warning", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const held = await mountRerender(props());
      await held.rerender(props({ status: "complete", pickNo: null, onClock: null, deadlineAt: null }));
      expect(text()).toContain("That is the draft");
      expect(logged.mock.calls.filter((call) => /key/i.test(String(call[0])))).toEqual([]);
    } finally {
      logged.mockRestore();
    }
  });

  const timer = () => everything().find((el) => el.getAttribute("role") === "timer");
  const bar = () => tags("div").find((el) => String(el.style.transform ?? "").startsWith("scaleX"))!;
  const fill = () => Number(String(bar().style.transform).slice(7, -1)) * 100;

  it("keeps out of time once the engine clears the deadline with Wait on", async () => {
    const waiting = { cpuAutopick: false, deadlineAt: null, pickTimerSeconds: 60 };
    const live = await show(waiting);
    expect(live).toContain("Jo is out of time");
    expect(timer()!.textContent).toBe("Time left 0:00");
    const paused = await show({ ...waiting, status: "paused" });
    expect(paused).toContain("Draft paused");
    expect(timer()!.textContent).toBe("Time left 0:00");
    expect(await show({ ...waiting, pickTimerSeconds: null })).not.toContain("out of time");
  });

  it("names the reader as you when their own time runs out", async () => {
    const me = { teamName: "Team 7", memberName: "Sam", kind: "member", isMe: true, autopick: false } as const;
    const shown = await show({ onClock: me, cpuAutopick: false, deadlineAt: null });
    expect(shown).toContain("You are out of time");
    expect(shown).toContain("The draft waits for your pick.");
    expect(shown).not.toContain("Sam");
  });

  it("measures a computer pick by the computer speed", async () => {
    const computer = { teamName: "Team 3", memberName: null, kind: "computer", isMe: false, autopick: false } as const;
    await show({ onClock: computer, deadlineAt: "2026-12-31T12:00:03Z" });
    expect(fill()).toBeGreaterThan(95);
    await show({ onClock: computer, deadlineAt: "2026-12-31T12:00:03Z", pickTimerSeconds: null });
    expect(fill()).toBeGreaterThan(95);
    const auto = { teamName: "Team 7", memberName: "Jo", kind: "member", isMe: false, autopick: true } as const;
    expect(await show({ onClock: auto, cpuPickSpeedSeconds: 0, deadlineAt: "2026-12-31T12:00:00Z" })).toContain("Picking");
  });

  it("never shows a computer pick as a zero clock", async () => {
    const computer = { teamName: "Team 3", memberName: null, kind: "computer", isMe: false, autopick: false } as const;
    const spent = await show({ onClock: computer, deadlineAt: "2026-12-31T11:59:59Z" });
    expect(timer()!.textContent).toBe("Picking");
    expect(spent).not.toContain("0:00");
    await show({ onClock: computer, deadlineAt: null });
    expect(timer()!.textContent).toBe("Picking");
    expect(await show({ onClock: computer, status: "paused", pausedRemainingMs: 0 })).not.toContain("0:00");
    await show({ onClock: computer, status: "paused", pausedRemainingMs: 2000 });
    expect(timer()!.textContent).toBe("Time left 0:02");
  });

  it("speaks to the reader as you in the paused line", async () => {
    const me = { teamName: "Team 7", memberName: "Sam", kind: "member", isMe: true, autopick: false } as const;
    const paused = { status: "paused", deadlineAt: null, pausedRemainingMs: 20_000 } as const;
    const shown = await show({ ...paused, onClock: me });
    expect(shown).toContain("You pick when it resumes.");
    expect(shown).not.toContain("Sam");
    expect(await show({ ...paused, onClock: { ...me, autopick: true } })).toContain(
      "Autopick picks for you when it resumes.",
    );
  });

  it("says it is waiting, not finished, when the pick is not known", async () => {
    const shown = await show({ pickNo: null, onClock: null, deadlineAt: null });
    expect(shown).toContain("Waiting for the next pick");
    expect(shown).not.toContain("finished");
    expect(shown).not.toContain("No timer");
  });

  it("turns flare in a person's last ten seconds, not for a computer or a short timer", async () => {
    const color = () => bar().getAttribute("class");
    await show({ deadlineAt: "2026-12-31T12:00:11Z" });
    expect(color()).toContain("bg-lamp");
    await show({ deadlineAt: "2026-12-31T12:00:09Z" });
    expect(color()).toContain("bg-flare-ink");
    expect(timer()!.getAttribute("class")).toContain("text-flare-ink");
    expect(timer()!.textContent).toBe("Time left 0:09");
    await show({ deadlineAt: "2026-12-31T12:00:09Z", pickTimerSeconds: 10 });
    expect(color()).toContain("bg-lamp");
  });

  it("gives the next picks a row of their own, a flare edge at the end, and a new bar for each pick", async () => {
    const all = (mark: string) => everything().filter((el) => (el.getAttribute("class") ?? "").includes(mark));
    const held = await mountRerender(props({ path: createElement("span", { id: "path" }) }));
    const path = everything().find((el) => el.getAttribute("id") === "path")!;
    expect((path.parentNode as typeof path).getAttribute("class")).toContain("col-span-2");
    const [bar] = all("origin-left");
    await held.rerender(props({ pickNo: 19 }));
    expect(all("origin-left")[0]).not.toBe(bar);
    const edge = () => everything().some((el) => el.getAttribute("data-clock-edge") !== null);
    expect(edge()).toBe(false);
    await held.rerender(props({ deadlineAt: "2026-12-31T12:00:08Z" }));
    expect(edge()).toBe(true);
  });

  it("is as tall for an instant computer as for the reader, so the page does not move as a turn starts", async () => {
    const held = () => ({
      bar: everything().some((el) => el.getAttribute("data-clock-bar") !== null),
      words: tags("p").flatMap((el) => (el.getAttribute("class") ?? "").match(/\S*min-h-\S+/g) ?? []),
    });
    await show({
      onClock: { teamName: "Team 3", memberName: null, kind: "computer", isMe: false, autopick: false },
      cpuPickSpeedSeconds: 0,
      deadlineAt: null,
    });
    const before = held();
    expect(before).toEqual({ bar: true, words: ["max-sm:min-h-[46px]", "min-h-12", "lg:min-h-6"] });
    await show({ onClock: { teamName: "Team 7", memberName: "Sam", kind: "member", isMe: true, autopick: false } });
    expect(held()).toEqual(before);
    // With no time to show for anyone there is nothing to keep room for.
    await show({ pickTimerSeconds: null, cpuPickSpeedSeconds: 0, deadlineAt: null });
    expect(held().bar).toBe(false);
  });

  it("keeps the pick squares on the third row, where the Drafted stamp is placed", async () => {
    await show({ path: "the path" });
    expect(tags("div").find((el) => el.textContent === "the path")!.getAttribute("class")).toContain("row-start-3");
  });

  it("flashes once for the reader's turn and holds what is hung on it", async () => {
    const flash = () => everything().some((el) => (el.getAttribute("class") ?? "").includes("ls-flash"));
    await show({ path: "the path", below: "the moment" });
    expect(text()).toContain("the path");
    expect(text()).toContain("the moment");
    expect(flash()).toBe(false);
    await show({ onClock: { teamName: "Team 7", memberName: "Sam", kind: "member", isMe: true, autopick: false } });
    expect(flash()).toBe(true);
  });

  it("ignores a time the status makes stale, and a bad date", async () => {
    await show({ status: "paused", pausedRemainingMs: 20_000 });
    await tick(3000);
    expect(timer()!.textContent).toBe("Time left 0:20");
    await show({ status: "paused" });
    expect(timer()).toBeUndefined();
    await show({ pausedRemainingMs: 20_000 });
    expect(timer()!.textContent).toBe("Time left 0:39");
    await show({ deadlineAt: "not a date", pickTimerSeconds: null });
    expect(text()).not.toContain("NaN");
  });

  it("handles paused with no timer, the server clock and an extended deadline", async () => {
    await show({ status: "paused", deadlineAt: null, pickTimerSeconds: null });
    expect(timer()).toBeUndefined();
    await show({ serverOffsetMs: 10_000 });
    expect(timer()!.textContent).toBe("Time left 0:32");
    await unmount();
    const { rerender } = await mountRerender(props({ deadlineAt: "2026-12-31T12:00:01Z" }));
    await tick(2000);
    expect(timer()!.textContent).toBe("Time left 0:00");
    await rerender(props({ deadlineAt: "2026-12-31T12:00:32Z" }));
    expect(timer()!.textContent).toBe("Time left 0:30");
    await tick(5000);
    expect(timer()!.textContent).toBe("Time left 0:25");
  });
});
