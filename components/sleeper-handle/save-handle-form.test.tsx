/** The save form and the account manager, driven: what is said, asked and sent. */
import { fakeDocument, FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import {
  active,
  all,
  byRole,
  click,
  description,
  fire,
  mount,
  pageText,
  queryRole,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSleeperHandle, saveSleeperHandle } from "@/app/actions/sleeper-handle";
import { SleeperAccountManager } from "./account-manager";
import { SaveHandleForm } from "./save-handle-form";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), refresh };
  return { useRouter: () => router };
});
vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});
vi.mock("@/app/actions/sleeper-handle", () => ({
  saveSleeperHandle: vi.fn(),
  clearSleeperHandle: vi.fn(),
}));
// The dialogs' focus handling is theirs. Here they are only what they ask.
vi.mock("@/components/slide-up-dialog", () => ({
  SlideUpDialog: ({ label, children }: { label: string; children: ReactNode }) =>
    createElement("div", { role: "dialog", "aria-label": label }, children),
}));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: (props: Record<string, never>) =>
    createElement(
      "div",
      { role: "dialog", "aria-label": props.title },
      props.description,
      createElement("button", { onClick: props.onConfirm }, props.confirmLabel),
      createElement("button", { onClick: props.onCancel }, props.cancelLabel),
    ),
}));

const save = vi.mocked(saveSleeperHandle);
const OPENS = "2027-01-22T15:00:00.000Z";
const handle = { username: "newname", sleeperUserId: "2", displayName: null, avatar: null, verifiedAt: null };
const CONFIRM = {
  ok: false as const,
  reason: "confirm" as const,
  error: "Confirm",
  username: "newname",
  sleeperUserId: "2",
  nextChangeAt: OPENS,
};
const input = () => all().find((el) => el.nodeName === "INPUT")!;
const submit = async () => {
  await fire(all().find((el) => el.nodeName === "FORM")!, "submit");
  await tick();
};
const status = () =>
  all()
    .filter((el) => el.getAttribute("role") === "status")
    .map((el) => el.textContent)
    .join("");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("FormData", class {});
  vi.stubGlobal("self", globalThis);
  save.mockReset();
  vi.mocked(clearSleeperHandle).mockReset();
  refresh.mockReset();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SaveHandleForm", () => {
  it("gives the rules before the button, tied to the field", async () => {
    await mount(createElement(SaveHandleForm, { limit: { firstSave: true, nextChangeAt: null } }));
    const said = description(input());
    expect(said).toContain("must be your own Sleeper username");
    expect(said).toContain("Beacon Plus benefits you buy are locked to it");
    expect(said).toContain("This first save does not count as a change");
    const text = pageText();
    expect(text.indexOf("once every 30 days")).toBeLessThan(text.indexOf("Save as my Sleeper account"));
    expect(text).toContain("A lookup never changes your saved account");
  });

  it("never offers a free first save to somebody who has an account saved", async () => {
    await mount(
      createElement(SaveHandleForm, { currentUsername: "old", limit: { firstSave: true, nextChangeAt: null } }),
    );
    expect(description(input())).toContain("You have one change available now");
    expect(pageText()).not.toContain("first save");
  });

  it("saves a first account without asking, and says so once", async () => {
    save.mockResolvedValue({ ok: true, handle, changed: false, nextChangeAt: null });
    await mount(createElement(SaveHandleForm, { limit: { firstSave: true, nextChangeAt: null } }));
    await type(input(), "NewName");
    await submit();
    expect(save.mock.calls).toEqual([[{ username: "newname" }]]);
    expect(queryRole("dialog")).toBeNull();
    expect(status()).toBe("Saved. Your Sleeper account is @newname. You have one change available.");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("asks before a change, sends nothing on cancel, and confirms that exact account", async () => {
    save.mockResolvedValueOnce(CONFIRM);
    await mount(
      createElement(SaveHandleForm, {
        defaultUsername: "old",
        currentUsername: "old",
        limit: { firstSave: false, nextChangeAt: null },
      }),
    );
    await type(input(), "newname");
    await submit();
    const dialog = byRole("dialog");
    expect(dialog.getAttribute("aria-label")).toBe("Change your Sleeper account to @newname?");
    expect(dialog.textContent).toContain("This uses your one change. The next change opens 30 days after you agree, on about Jan 22, 2027, 10:00 AM EST.");
    await click(byRole("button", "Keep @old"));
    expect(queryRole("dialog")).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();

    save.mockResolvedValueOnce(CONFIRM);
    await submit();
    save.mockResolvedValueOnce({ ok: true, handle, changed: true, nextChangeAt: OPENS });
    await click(byRole("button", "Change to @newname"));
    expect(save).toHaveBeenLastCalledWith({ username: "newname", confirmSleeperUserId: "2" });
    expect(status()).toContain("The next change opens on Jan 22, 2027, 10:00 AM EST.");
    // The rules above the field already show the used change.
    expect(description(input())).toContain("You have used your one change");
  });

  it("gives the date and the contact page while no change is allowed", async () => {
    save.mockResolvedValue({ ok: false, reason: "locked", error: "Not yet.", nextChangeAt: OPENS });
    await mount(
      createElement(SaveHandleForm, { currentUsername: "old", limit: { firstSave: false, nextChangeAt: OPENS } }),
    );
    expect(pageText()).toContain("The next change opens on Jan 22, 2027, 10:00 AM EST.");
    expect(all().some((el) => el.getAttribute("href") === "/contact")).toBe(true);
    await type(input(), "newname");
    await submit();
    expect(byRole("alert").textContent).toBe("Not yet. Contact us");
    expect(input().getAttribute("aria-invalid")).toBe("true");
  });
});

describe("SleeperAccountManager", () => {
  it("says a disconnect resets nothing, then clears and moves focus to the empty field", async () => {
    vi.mocked(clearSleeperHandle).mockResolvedValue({ ok: true });
    await mount(
      createElement(SleeperAccountManager, { username: "old", limit: { firstSave: false, nextChangeAt: null } }),
    );
    await click(byRole("button", "Disconnect @old"));
    expect(byRole("dialog").textContent).toContain("disconnecting does not give you another one");
    expect(clearSleeperHandle).not.toHaveBeenCalled();
    await click(byRole("button", "Disconnect"));
    expect(clearSleeperHandle).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Disconnected. No Sleeper account is saved now.");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect((active() as FakeElement).nodeName).toBe("INPUT");
    expect(fakeDocument.activeElement).toBe(input());
  });

  it("offers no disconnect with nothing saved", async () => {
    await mount(createElement(SleeperAccountManager, { username: null, limit: null }));
    expect(all().filter((el) => el.nodeName === "BUTTON")).toHaveLength(1);
  });
});
