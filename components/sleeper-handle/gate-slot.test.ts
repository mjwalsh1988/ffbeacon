import { describe, expect, it } from "vitest";
import { pickGateSlot } from "./gate-slot";
import { gateRenderPlan } from "./handle-gate";
import type {
  HandleGateState,
  SavedSleeperHandle,
} from "@/lib/sleeper-handle/types";

const handle: SavedSleeperHandle = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: "Beacon Mike",
  avatar: null,
  verifiedAt: null,
};

const slots = { guest: "sign-in", unsaved: "connect", saved: "change" };

describe("pickGateSlot", () => {
  it("gives a guest the sign-in piece", () => {
    expect(pickGateSlot({ kind: "guest" }, slots)).toBe("sign-in");
  });

  it("gives a signed-in reader with nothing saved the connect piece", () => {
    expect(pickGateSlot({ kind: "member-unsaved" }, slots)).toBe("connect");
  });

  it("gives a saved reader the change piece", () => {
    expect(pickGateSlot({ kind: "member-saved", handle }, slots)).toBe(
      "change",
    );
  });

  it("gives a reader on somebody else's handle the change piece too", () => {
    expect(
      pickGateSlot(
        {
          kind: "member-overridden",
          handle,
          viewer: {
            username: "rival",
            sleeperUserId: null,
            displayName: null,
            avatar: null,
            source: "url",
          },
        },
        slots,
      ),
    ).toBe("change");
  });

  it("lines up with the gate: the saved piece is the only one inside the card", () => {
    const states: HandleGateState[] = [
      { kind: "guest" },
      { kind: "member-unsaved" },
      { kind: "member-saved", handle },
    ];
    for (const state of states) {
      const inCard = gateRenderPlan(state).card;
      expect(pickGateSlot(state, slots) === "change").toBe(inCard);
    }
  });
});
