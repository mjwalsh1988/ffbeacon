/** Focus across a pressed Retry: the button stays while the answer is out. */
import "@/app/tools/trade-calculator/characterization-dom";
import {
  active,
  byRole,
  click,
  mount,
  queryRole,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SleeperIdentityCard, type IdentityCardStatus } from "./identity-card";

let settle: (status: IdentityCardStatus) => void;
let presses = 0;

function Host() {
  const [status, setStatus] = useState<IdentityCardStatus>("throttled");
  settle = setStatus;
  return createElement(SleeperIdentityCard, {
    toolName: "a tool",
    handle: { username: "beacon" } as never,
    manageHref: null,
    status,
    onRetry: () => {
      presses += 1;
      setStatus("loading");
    },
  });
}

describe("identity card Retry", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    presses = 0;
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("keeps focus while pending, then moves it to the heading", async () => {
    await mount(createElement(Host));
    const button = byRole("button", "Retry");
    await click(button);
    expect(byRole("button", "Retry")).toBe(button);
    expect(active()).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await click(button);
    expect(presses).toBe(1);

    // The fake DOM keeps focus on a removed node; a browser gives it to body.
    button.blur();
    settle("idle");
    await tick();
    expect(queryRole("button", "Retry")).toBeNull();
    expect(active()!.nodeName).toBe("H2");
  });
});
