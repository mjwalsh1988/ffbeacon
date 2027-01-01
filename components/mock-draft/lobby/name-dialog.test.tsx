import { button, labelFor, mount, settle, tags, text } from "../room/room-test-dom";
import { fakeDocument, FakeEvent } from "@/app/tools/trade-calculator/characterization-dom";
import { fire, type, unmount } from "@/app/tools/trade-calculator/characterization-harness";
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NameDialog } from "./name-dialog";

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
});

let reopen: (seat: number | null) => void = () => {};

describe("NameDialog", () => {
  it("draws nothing while closed", async () => {
    await mount(createElement(NameDialog, { seat: null, onClose: vi.fn(), onSubmit: vi.fn() }));
    expect(tags("form")).toHaveLength(0);
  });

  it("refuses an empty name and sends a trimmed one", async () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    await mount(createElement(NameDialog, { seat: 6, onClose, onSubmit }));
    await settle();
    const input = tags("input")[0]!;
    expect(labelFor(input)).toBe("Your name");
    expect(input.getAttribute("maxlength")).toBe("30");
    expect(button("Save and take team 6").getAttribute("type")).toBe("submit");
    await fire(tags("form")[0]!, "submit");
    expect(text()).toContain("Enter a name.");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(fakeDocument.activeElement).toBe(input);
    await type(input, "  Sam  ");
    await fire(tags("form")[0]!, "submit");
    expect(onSubmit).toHaveBeenCalledWith("Sam");
    await act(async () => {
      fakeDocument.dispatchEvent(new FakeEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("refuses a name of hidden characters", async () => {
    const onSubmit = vi.fn();
    await mount(createElement(NameDialog, { seat: 6, onClose: vi.fn(), onSubmit }));
    await settle();
    // Zero width space and the blank Braille pattern.
    await type(tags("input")[0]!, String.fromCharCode(0x200b, 0x2800));
    await fire(tags("form")[0]!, "submit");
    expect(text()).toContain("Enter a name.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("opens again without the old message", async () => {
    function Holder() {
      const [seat, setSeat] = useState<number | null>(6);
      reopen = setSeat;
      return createElement(NameDialog, { seat, onClose: vi.fn(), onSubmit: vi.fn() });
    }
    await mount(createElement(Holder));
    await settle();
    await fire(tags("form")[0]!, "submit");
    await act(async () => reopen(null));
    await act(async () => reopen(6));
    await settle();
    expect(tags("input")[0]!.hasAttribute("aria-invalid")).toBe(false);
  });

  it("shows the refusal and takes no press while saving", async () => {
    const onSubmit = vi.fn();
    await mount(
      createElement(NameDialog, {
        seat: 6,
        onClose: vi.fn(),
        onSubmit,
        busy: true,
        error: "That name cannot be used. Try another.",
      }),
    );
    await settle();
    expect(text()).toContain("That name cannot be used. Try another.");
    expect(button("Saving").getAttribute("aria-disabled")).toBe("true");
    await fire(tags("form")[0]!, "submit");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
