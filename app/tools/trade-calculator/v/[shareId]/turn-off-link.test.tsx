/** Turning a shared link off asks first, then says what happened and moves focus there. */

import { active, byRole, click, mount, pageText, queryRole, unmount } from "../../characterization-harness";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnOffLink } from "./turn-off-link";

const h = vi.hoisted(() => ({ turnOff: vi.fn() }));
vi.mock("../../share-link-actions", () => ({ turnOffShareLink: h.turnOff }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/components/confirm-dialog", () => ({
  ConfirmDialog: ({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) => (
    <div role="dialog">
      <button type="button" onClick={onConfirm}>
        Turn off link
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  ),
}));

const open = () => click(byRole("button", "Turn off this link"));
const confirm = () => click(byRole("button", "Turn off link"));

describe("TurnOffLink", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    h.turnOff.mockReset();
    await mount(<TurnOffLink shareId="share-1" />);
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
  });

  it("asks first and does nothing on cancel", async () => {
    await open();
    await click(byRole("button", "Cancel"));
    expect(queryRole("dialog")).toBeNull();
    expect(h.turnOff).not.toHaveBeenCalled();
  });

  it("says the link is off and moves focus to that sentence", async () => {
    h.turnOff.mockResolvedValue({ ok: true });
    await open();
    await confirm();
    expect(h.turnOff).toHaveBeenCalledWith("share-1");
    expect(pageText()).toBe("This link is turned off. Anyone who opens it now gets a page not found.");
    expect(active().textContent).toBe(pageText());
  });

  it("announces a refusal and keeps the button", async () => {
    h.turnOff.mockResolvedValue({ ok: false, error: "Refused." });
    await open();
    await confirm();
    expect(byRole("alert").textContent).toBe("Refused.");
    expect(queryRole("button", "Turn off this link")).not.toBeNull();
  });

  it("does not claim either way when no answer comes back", async () => {
    h.turnOff.mockRejectedValue(new Error("offline"));
    await open();
    await confirm();
    expect(byRole("alert").textContent).toContain("We could not confirm that this link was turned off.");
  });
});
