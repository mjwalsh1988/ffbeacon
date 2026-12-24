import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn() }));

import { gateRenderPlan, SleeperHandleGate } from "./handle-gate";
import {
  ACCOUNT_UNREAD_MESSAGE,
  withReadFailed,
  type HandleGateState,
  type SavedSleeperHandle,
} from "@/lib/sleeper-handle/types";

const handle: SavedSleeperHandle = {
  username: "beacon",
  sleeperUserId: "111",
  displayName: "Beacon Mike",
  avatar: "abc",
  verifiedAt: "2026-09-05T00:00:00.000Z",
};

describe("gateRenderPlan", () => {
  it("gives a guest the form and the sign-in notice", () => {
    expect(gateRenderPlan({ kind: "guest" })).toEqual({
      card: false,
      form: true,
      notice: "guest",
      save: false,
    });
  });

  it("gives a signed-in reader with nothing saved the lookup form and a separate save form", () => {
    expect(gateRenderPlan({ kind: "member-unsaved" })).toEqual({
      card: false,
      form: true,
      notice: null,
      save: true,
    });
  });

  it("gives a saved reader the card and no form on screen", () => {
    expect(gateRenderPlan({ kind: "member-saved", handle })).toEqual({
      card: true,
      form: false,
      notice: null,
      save: false,
    });
  });

  it("gives an overridden reader the card too", () => {
    const plan = gateRenderPlan({
      kind: "member-overridden",
      handle,
      viewer: {
        username: "rival",
        sleeperUserId: null,
        displayName: null,
        avatar: null,
        source: "url",
      },
    });
    expect(plan.card).toBe(true);
    expect(plan.form).toBe(false);
  });

  it("never shows the card and the notice at once", () => {
    const states = [
      { kind: "guest" } as const,
      { kind: "member-unsaved" } as const,
      { kind: "member-saved", handle } as const,
    ];
    for (const state of states) {
      const plan = gateRenderPlan(state);
      expect(plan.card && plan.notice !== null).toBe(false);
    }
  });

  it("leaves the notice out when the page shows it elsewhere, and changes nothing else", () => {
    expect(gateRenderPlan({ kind: "guest" }, { hideNotice: true })).toEqual({
      card: false,
      form: true,
      notice: null,
      save: false,
    });
    expect(
      gateRenderPlan({ kind: "member-unsaved" }, { hideNotice: true }),
    ).toEqual({
      card: false,
      form: true,
      notice: null,
      save: true,
    });
    expect(
      gateRenderPlan({ kind: "member-saved", handle }, { hideNotice: true }),
    ).toEqual(gateRenderPlan({ kind: "member-saved", handle }));
  });

  it("keeps the notice when hideNotice is false or absent", () => {
    expect(gateRenderPlan({ kind: "guest" }, { hideNotice: false }).notice).toBe(
      "guest",
    );
    expect(gateRenderPlan({ kind: "guest" }, {}).notice).toBe("guest");
  });

  it("only ever shows the save form to a signed-in reader who has saved nothing", () => {
    expect(gateRenderPlan({ kind: "member-unsaved" }).save).toBe(true);
    expect(gateRenderPlan({ kind: "guest" }).save).toBe(false);
    expect(gateRenderPlan({ kind: "member-saved", handle }).save).toBe(
      false,
    );
  });
});

describe("a saved account that could not be read", () => {
  const show = (state: HandleGateState) =>
    renderToStaticMarkup(
      <SleeperHandleGate state={state} toolName="This tool" nextPath="/t" renderForm={() => <p>LOOKUP</p>} />,
    );

  it.each([{ kind: "guest" }, { kind: "member-unsaved" }] as const)("offers the lookup form alone for $kind", (state) => {
    const failed = withReadFailed(state, true);
    expect(gateRenderPlan(failed)).toEqual({ card: false, form: true, notice: null, save: false });
    const html = show(failed);
    expect(html).toContain(`role="alert"`);
    expect(html.split(ACCOUNT_UNREAD_MESSAGE)).toHaveLength(2);
    expect(html.indexOf(ACCOUNT_UNREAD_MESSAGE)).toBeLessThan(html.indexOf("LOOKUP"));
    expect(html).not.toContain("Sign in");
    expect(html).not.toMatch(/<form|<button/);
  });

  it("says nothing of it when the read worked, or an account was read", () => {
    expect(withReadFailed({ kind: "guest" }, false)).toEqual({ kind: "guest" });
    expect(withReadFailed({ kind: "member-saved", handle }, true)).toEqual({ kind: "member-saved", handle });
    for (const state of [{ kind: "guest" }, { kind: "member-unsaved" }] as const) {
      expect(show(state)).not.toContain(ACCOUNT_UNREAD_MESSAGE);
    }
  });
});
