import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { LOST_SAVE } from "@/lib/lost-connection";

vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/app/admin/beacon/actions", () => ({ updateBeaconSetting: vi.fn() }));

const { SettingField } = await import("./setting-field");

async function typeAndSave(valueType: "number" | "string", typed: string, action: () => Promise<never>) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  const setting = { key: "k", value: "1", value_type: valueType, category: "c", label: "L", description: null };
  await act(async () => root.render(<SettingField setting={setting} action={action} />));
  const field = container.querySelector("input")! as FakeElement & { value: string };
  await act(async () => {
    // Past React's own setter on the element, or it sees no change.
    Reflect.set(Object.getPrototypeOf(field), "value", typed, field);
    field.dispatchEvent(new FakeEvent("input"));
  });
  await act(async () => {
    container.querySelector("button")!.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
  const shown = { status: container.querySelector("span")!.textContent, value: field.value };
  await act(async () => root.unmount());
  fakeDocument.body.removeChild(container);
  return shown;
}

describe("SettingField", () => {
  it("keeps the typed text when a save gets no answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const action = vi.fn().mockRejectedValue(new Error("network"));
    const shown = await typeAndSave("string", "typed", action);
    expect(shown).toEqual({ status: `Failed: ${LOST_SAVE.error}`, value: "typed" });
  });

  it("does not send an empty number box", async () => {
    const action = vi.fn();
    expect((await typeAndSave("number", "", action)).status).toBe("Enter a number.");
    expect(action).not.toHaveBeenCalled();
  });
});
