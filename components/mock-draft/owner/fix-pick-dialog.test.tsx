import { button, buttonNames, heard, labelFor, mount, settle, tags, text } from "../room/room-test-dom";
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { click, description, fire, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomPick } from "@/lib/mock-draft/types";
import { FixPickDialog, shortPickNumber, type FixPickDialogProps } from "./fix-pick-dialog";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

const pick = (pickNo: number, name: string): RoomPick => ({
  kind: "player",
  entryId: `p:${pickNo}`,
  playerId: String(pickNo),
  name,
  position: "RB",
  nflTeam: null,
  overallRank: pickNo,
  value: null,
  pickNo,
  round: Math.ceil(pickNo / 12),
  seat: ((pickNo - 1) % 12) + 1,
  seq: pickNo,
  pickedAt: "2026-12-31T12:00:00Z",
  madeBy: "member",
  changed: false,
});

const props = (over: Partial<FixPickDialogProps> = {}): FixPickDialogProps => ({
  open: true,
  onClose: vi.fn(),
  picks: [pick(17, "Malik Nabers"), pick(18, "Ashton Jeanty")],
  teams: 12,
  teamNames: new Map([[5, "Jo"], [6, "Team 6"]]),
  onChangePlayer: vi.fn(),
  onRemove: vi.fn(),
  onRewind: vi.fn(),
  ...over,
});

describe("FixPickDialog", () => {
  it("lists made picks newest first under a labelled select", async () => {
    expect(shortPickNumber(18, 12)).toBe("2.06");
    await mount(createElement(FixPickDialog, props()));
    await settle();
    const select = tags("select")[0]!;
    expect(labelFor(select)).toBe("Pick");
    expect(tags("option").map((o) => o.textContent)).toEqual([
      "2.06 (18) Team 6: Ashton Jeanty",
      "2.05 (17) Jo: Malik Nabers",
    ]);
    expect(description(button("Change the player"))).toBe("Ashton Jeanty goes back to the list.");
    expect(description(button("Rewind to here"))).toBe("Removes this pick.");
  });

  it("acts on the chosen pick, with a confirm before removing", async () => {
    const given = props();
    await mount(createElement(FixPickDialog, given));
    await settle();
    const select = tags("select")[0]!;
    (select as unknown as { value: string }).value = "17";
    await fire(select, "change");
    expect(description(button("Rewind to here"))).toBe("Removes this pick and the one after it.");
    await click(button("Change the player"));
    expect(given.onChangePlayer).toHaveBeenCalledWith(17);

    await click(button("Rewind to here"));
    await settle();
    expect(text()).toContain("Rewind to pick 17?");
    expect(text()).toContain("This removes 2 picks. The players go back to the list.");
    expect(given.onRewind).not.toHaveBeenCalled();
    await click(button("Rewind"));
    await settle();
    expect(given.onRewind).toHaveBeenCalledWith(17);
  });

  it("opens on the pick an Edit button named, and Cancel removes nothing", async () => {
    const given = props({ initialPickNo: 17 });
    await mount(createElement(FixPickDialog, given));
    await settle();
    await click(button("Remove this pick"));
    await settle();
    expect(text()).toContain("Remove pick 17?");
    await click(button("Cancel"));
    await settle();
    expect(given.onRemove).not.toHaveBeenCalled();
  });

  async function showLive(over: Partial<FixPickDialogProps> = {}) {
    const given = props(over);
    let set: (next: Partial<FixPickDialogProps>) => void = () => {};
    function Holder() {
      const [held, setHeld] = useState(given);
      set = (next) => setHeld((last) => ({ ...last, ...next }));
      return createElement(FixPickDialog, held);
    }
    await mount(createElement(Holder));
    await settle();
    return {
      given,
      set: async (next: Partial<FixPickDialogProps>) => {
        await act(async () => set(next));
      },
    };
  }

  it("stays on the pick it opened on when a newer one arrives", async () => {
    const live = await showLive();
    await live.set({ picks: [...live.given.picks, pick(19, "Bijan Robinson")] });
    expect(description(button("Change the player"))).toBe("Ashton Jeanty goes back to the list.");
    await click(button("Change the player"));
    expect(live.given.onChangePlayer).toHaveBeenCalledWith(18);
  });

  it("draws no actions once the chosen pick is gone, until another is chosen", async () => {
    const live = await showLive();
    button("Change the player").focus();
    fakeDocument.activeElement = fakeDocument.body;
    await live.set({ picks: [pick(17, "Malik Nabers")] });
    await settle();
    expect(text()).toContain("That pick was removed. Choose another.");
    expect(heard()).toBe("That pick was removed. Choose another.");
    expect(buttonNames()).not.toContain("Change the player");
    const select = tags("select")[0]!;
    expect(fakeDocument.activeElement).toBe(select);
    await live.set({ picks: [pick(17, "Malik Nabers"), pick(18, "Bijan Robinson")] });
    expect(buttonNames()).not.toContain("Change the player");
    (select as unknown as { value: string }).value = "17";
    await fire(select, "change");
    expect(description(button("Change the player"))).toBe("Malik Nabers goes back to the list.");
  });

  it("says who picks again, and removes once on a double press", async () => {
    const given = props();
    await mount(createElement(FixPickDialog, given));
    await settle();
    await click(button("Remove this pick"));
    await settle();
    expect(text()).toContain("Ashton Jeanty goes back to the list. Team 6 picks again.");
    const confirm = button("Remove pick");
    await click(confirm);
    await click(confirm);
    await settle();
    expect(given.onRemove).toHaveBeenCalledOnce();
  });

  it("starts a confirm on Cancel, closes it alone on Escape and gives focus back", async () => {
    const given = props();
    await mount(createElement(FixPickDialog, given));
    await settle();
    const opener = button("Rewind to here");
    await click(opener);
    await settle();
    expect(fakeDocument.activeElement).toBe(button("Cancel"));
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    await settle();
    expect(text()).not.toContain("Rewind to pick");
    expect(given.onClose).not.toHaveBeenCalled();
    expect(fakeDocument.activeElement).toBe(opener);
  });

  it("says when there is nothing to fix", async () => {
    await mount(createElement(FixPickDialog, props({ picks: [] })));
    expect(text()).toContain("No picks have been made yet.");
    expect(tags("select")).toHaveLength(0);
  });
});
