import { describe, expect, it } from "vitest";
import { importGateState } from "./import-gate-state";
import type { SavedSleeperHandle } from "@/lib/sleeper-handle/types";

const handle: SavedSleeperHandle = {
  username: "beacon",
  sleeperUserId: null,
  displayName: null,
  avatar: null,
  verifiedAt: null,
};

describe("importGateState", () => {
  it("is a guest when signed out with no handle", () => {
    expect(importGateState(false, null)).toEqual({ kind: "guest" });
  });

  it("is a guest when signed out, whatever handle the panel still holds", () => {
    expect(importGateState(false, handle)).toEqual({ kind: "guest" });
  });

  it("is member-unsaved when signed in with no handle", () => {
    expect(importGateState(true, null)).toEqual({ kind: "member-unsaved" });
  });

  it("is member-saved when signed in with a handle, and carries that handle", () => {
    expect(importGateState(true, handle)).toEqual({
      kind: "member-saved",
      handle,
    });
  });
});
