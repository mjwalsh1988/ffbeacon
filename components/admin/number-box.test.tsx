/** Blank number boxes in admin forms: what is held, saved and said. */
import { fakeDocument, FakeEvent, type FakeElement } from "@/app/tools/trade-calculator/characterization-dom";
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const upsertValueBand = vi.fn();
const updateSignalWeight = vi.fn();
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/app/admin/beacon/actions", () => ({ upsertValueBand, updateSignalWeight }));

const { NumberField } = await import("./settings-form-kit");
const { ValueBandsEditor } = await import("./value-bands-editor");
const { SignalWeightsTable } = await import("./signal-weights-table");

type Box = FakeElement & { value: string };

// React sets a select choice through its options, which the fake DOM has none of.
Object.defineProperty(Object.getPrototypeOf(fakeDocument.createElement("select")), "options", {
  get: () => [],
});

async function mount(node: ReactNode) {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(node));
  const unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return { container, unmount };
}

// Past React's own setter on the element, or it sees no change.
const type = (box: Box, text: string) =>
  act(async () => {
    Reflect.set(Object.getPrototypeOf(box), "value", text, box);
    box.dispatchEvent(new FakeEvent("input"));
  });

const press = (button: FakeElement) =>
  act(async () => {
    button.dispatchEvent(new FakeEvent("click", { button: 0 }));
  });

describe("an emptied settings box", () => {
  it("hands the form the earlier figure at once, and shows it on leaving", async () => {
    let held = 150;
    function Form() {
      const [value, setValue] = useState(150);
      held = value;
      return <NumberField label="Refusals" value={value} onChange={setValue} />;
    }
    const { container, unmount } = await mount(<Form />);
    const box = container.querySelector("input") as Box;
    await act(async () => box.focus());
    await type(box, "1");
    expect(held).toBe(1);
    // Enter saves what the form holds here, with no blur.
    await type(box, "");
    expect(held).toBe(150);
    expect(box.value).toBe("");
    await act(async () => box.blur());
    expect(box.value).toBe("150");
    await unmount();
  });
});

describe("a box emptied after Enter", () => {
  it("goes back to the figure Enter saved", async () => {
    let held = 150;
    function Form() {
      const [value, setValue] = useState(150);
      held = value;
      return <NumberField label="Refusals" value={value} onChange={setValue} />;
    }
    const { container, unmount } = await mount(<Form />);
    const box = container.querySelector("input") as Box;
    await act(async () => box.focus());
    await type(box, "200");
    // React reads the selection on a key press, which the fake DOM has none of.
    Object.assign(window, { getSelection: () => ({}) });
    await act(async () => {
      box.dispatchEvent(new FakeEvent("keydown", { key: "Enter" }));
    });
    await type(box, "");
    expect(held).toBe(200);
    await unmount();
  });
});

describe("a blank value band", () => {
  it("names the box, marks it, focuses it again on a second press and sends nothing", async () => {
    const band = { id: "b", position: "QB", format_config_id: null, floor: 1, ceiling: 2 };
    const { container, unmount } = await mount(<ValueBandsEditor bands={[band]} formats={[]} />);
    const ceiling = container.querySelectorAll("input")[1] as Box;
    const save = container.querySelector("button")!;
    const message = () => container.querySelector("span")!;
    await type(ceiling, "");
    for (let i = 0; i < 2; i++) {
      await act(async () => save.focus());
      await press(save);
      expect(fakeDocument.activeElement).toBe(ceiling);
      expect(message().textContent).toBe("Enter a ceiling.");
      expect(ceiling.getAttribute("aria-invalid")).toBe("true");
      expect(ceiling.getAttribute("aria-describedby")).toBe(message().getAttribute("id"));
    }
    await type(ceiling, "5");
    expect(ceiling.getAttribute("aria-invalid")).toBeNull();
    expect(upsertValueBand).not.toHaveBeenCalled();
    await unmount();
  });
});

describe("a blank signal weight", () => {
  it("marks the box and sends nothing", async () => {
    const row = { id: "w", signal_type: "ai", source_slug: null, weight: 1, is_enabled: true };
    const { container, unmount } = await mount(<SignalWeightsTable weights={[row]} />);
    const weight = container.querySelector("input") as Box;
    await type(weight, "");
    await press(container.querySelector("button")!);
    expect(container.querySelector("span")!.textContent).toBe("Enter a weight.");
    expect(weight.getAttribute("aria-invalid")).toBe("true");
    expect(updateSignalWeight).not.toHaveBeenCalled();
    await unmount();
  });
});
