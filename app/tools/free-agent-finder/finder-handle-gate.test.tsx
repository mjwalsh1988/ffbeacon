/** Looking a username up on the Free Agent Finder opens a page and saves nothing. */
import { fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import {
  all,
  byRole,
  click,
  fire,
  mount,
  pageText,
  queryRole,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import type { HandleGateState } from "@/lib/sleeper-handle/types";
import { FinderHandleGate } from "./finder-handle-gate";

vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn() }));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});

const PATH = "/tools/free-agent-finder";
const SAVED = {
  kind: "member-saved",
  handle: { username: "me", sleeperUserId: "1", displayName: null, avatar: null, verifiedAt: null },
} satisfies HandleGateState;
const assign = vi.fn();
const gate = (state: HandleGateState) =>
  createElement(FinderHandleGate, {
    state,
    path: PATH,
    status: "idle",
    statusMessage: null,
    signInCard: "Sign in card",
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("FormData", class {});
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  Object.assign(fakeWindow, { location: { assign }, addEventListener() {}, removeEventListener() {} });
  assign.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FinderHandleGate", () => {
  it.each([["saved", SAVED], ["unsaved", { kind: "member-unsaved" }]] as [string, HandleGateState][])(
    "looks a username up without saving it (%s)",
    async (_name, state) => {
      await mount(gate(state));
      if (state.kind === "member-saved") await click(byRole("button", "Look up a username"));
      await type(all().find((el) => el.nodeName === "INPUT")!, "Rival");
      await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
      await tick();
      expect(assign).toHaveBeenCalledWith(`${PATH}?username=rival`);
      expect(saveSleeperHandle).not.toHaveBeenCalled();
    },
  );

  it("keeps the two things apart for a member with nothing saved", async () => {
    await mount(gate({ kind: "member-unsaved" }));
    expect(all().filter((el) => el.nodeName === "FORM")).toHaveLength(2);
    expect(pageText()).toContain("Look up a username");
    expect(queryRole("button", "Save as my Sleeper account")).not.toBeNull();
  });

  it("gives a guest the sign-in card and no form", async () => {
    await mount(gate({ kind: "guest" }));
    expect(pageText()).toContain("Sign in card");
    expect(all().some((el) => el.nodeName === "FORM")).toBe(false);
  });
});
