import { text } from "./room-test-dom";
import { mount, tick, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockDigits, useCountdown, type CountdownInput } from "./use-countdown";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

function Probe(props: CountdownInput) {
  return createElement("p", null, `[${useCountdown(props)}]`);
}

const at = (seconds: number) => new Date(Date.parse("2026-12-31T12:00:00Z") + seconds * 1000).toISOString();

describe("clockDigits", () => {
  it("rounds part seconds up and never goes below zero", () => {
    expect(clockDigits(41_200)).toBe("0:42");
    expect(clockDigits(300_000)).toBe("5:00");
    expect(clockDigits(-5)).toBe("0:00");
  });
});

describe("useCountdown", () => {
  it("counts down to zero and stops", async () => {
    await mount(createElement(Probe, { deadlineAt: at(3), pausedRemainingMs: null }));
    await tick(1000);
    expect(text()).toMatch(/\[(2000|19\d\d)\]/);
    await tick(5000);
    expect(text()).toContain("[0]");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("allows for the server clock", async () => {
    await mount(createElement(Probe, { deadlineAt: at(30), pausedRemainingMs: null, serverOffsetMs: 10_000 }));
    expect(text()).toMatch(/\[(20000|19\d\d\d)\]/);
  });

  it("holds the frozen time while paused and is null with no timer", async () => {
    await mount(createElement(Probe, { deadlineAt: null, pausedRemainingMs: 12_000 }));
    await tick(3000);
    expect(text()).toContain("[12000]");
    await unmount();
    await mount(createElement(Probe, { deadlineAt: null, pausedRemainingMs: null }));
    expect(text()).toContain("[null]");
  });
});
