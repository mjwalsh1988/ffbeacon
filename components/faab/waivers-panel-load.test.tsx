import { fakeDocument, FakeElement, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A free agent load that throws: said once, retried by hand, never an empty list. */

const actions = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock("@/app/actions/waivers", () => ({
  loadWaiverFreeAgents: actions.load,
  priceWaiverBid: vi.fn(),
  findAlsoFreeLeagues: vi.fn(),
}));

import { WaiversPanel } from "./waivers-panel";

const FAILED = "We could not load the free agents. Try again.";

const loaded = {
  ok: true,
  players: [
    {
      slug: "a",
      player_id: "p1",
      name: "Some Runner",
      position: "RB",
      team: "NYJ",
      sleeper_id: "4046",
      overall_rank: 40,
      position_rank: 12,
      value: 2000,
    },
  ],
  rostered: 210,
  positions: ["RB"],
  valueBoard: null,
};

let container: FakeElement;
let root: Root;

const find = (match: (el: FakeElement) => boolean) => container.all().filter(match);
const retryButtons = () =>
  find((el) => el.nodeName === "BUTTON" && el.textContent === "Try again");
const alerts = () => find((el) => el.getAttribute("role") === "alert").map((el) => el.textContent);

async function click(button: FakeElement) {
  await act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });
}

beforeEach(async () => {
  actions.load.mockReset();
  actions.load.mockRejectedValueOnce(new Error("network"));
  container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  root = createRoot(container as unknown as Element);
  await act(async () =>
    root.render(
      createElement(WaiversPanel, {
        sleeperLeagueId: "123",
        formatSlug: "redraft-1qb-ppr",
        formatName: "Redraft 1QB PPR",
        sourceSlug: "ffbeacon",
        leagueModeNotice: "Notice",
      }),
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
});

describe("the free agent load when it throws", () => {
  it("says so once, with a Try again button and no empty list", () => {
    expect(alerts()).toEqual([FAILED]);
    expect(container.textContent.split(FAILED)).toHaveLength(2);
    expect(container.textContent).not.toContain("Checking who is available.");
    expect(container.textContent).not.toContain("free agents loaded");
    expect(container.textContent).not.toContain("0 free agents");
    const [button] = retryButtons();
    expect(button!.getAttribute("type")).toBe("button");
    expect(button!.getAttribute("class")).toContain("min-h-11");
  });

  it("keeps focus on the button while it retries, then moves to the free agent field", async () => {
    let finish: (value: unknown) => void = () => {};
    actions.load.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const [button] = retryButtons();
    button!.focus();
    await click(button!);

    expect(retryButtons()[0]).toBe(button);
    expect(button!.getAttribute("aria-disabled")).toBe("true");
    expect(fakeDocument.activeElement).toBe(button);
    expect(container.textContent).toContain("Checking who is available.");

    // A second press while it runs asks for nothing more.
    await click(button!);
    expect(actions.load).toHaveBeenCalledTimes(2);

    await act(async () => finish(loaded));
    expect(retryButtons()).toHaveLength(0);
    expect(alerts()).toEqual([]);
    expect(container.textContent).toContain("1 free agent loaded.");
    expect((fakeDocument.activeElement as FakeElement).getAttribute("role")).toBe("combobox");
  });

  it("says it again, still on the button, when the retry fails too", async () => {
    actions.load.mockRejectedValueOnce(new Error("network"));
    const [button] = retryButtons();
    button!.focus();
    await click(button!);

    expect(alerts()).toEqual([FAILED]);
    expect(fakeDocument.activeElement).toBe(button);
    expect(button!.getAttribute("aria-disabled")).toBe("false");
  });
});
