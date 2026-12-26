import {
  fakeDocument,
  FakeEvent,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act, Component, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DRAFT_VALUE_SETTINGS } from "@/lib/draft-value/default-settings";
import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";

/** An admin save that cannot reach the server says so, and lets a redirect through. */

const actions = vi.hoisted(() => ({
  saveDraftValueSettingsAction: vi.fn(),
  saveOnTheClockSettings: vi.fn(),
  resetOnTheClockSettings: vi.fn(),
  rethrow: vi.fn(),
}));

vi.mock("@/app/admin/draft-value/actions", () => actions);
vi.mock("@/app/admin/on-the-clock/actions", () => actions);
vi.mock("next/navigation", () => ({ unstable_rethrow: actions.rethrow }));
const navigation = await vi.importActual<typeof import("next/navigation")>("next/navigation");

const { DraftValueSettingsManager } = await import("./draft-value/draft-value-settings-manager");
const { OnTheClockSettingsManager } = await import(
  "./on-the-clock/on-the-clock-settings-manager"
);

// The fake DOM has no select options; react-dom walks them when it mounts one.
Object.defineProperty(FakeElement.prototype, "options", {
  configurable: true,
  get(this: FakeElement) {
    return this.children;
  },
});

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

let unmount: (() => Promise<void>) | null = null;
async function mount(element: ReactElement): Promise<FakeElement> {
  const container = fakeDocument.createElement("div");
  fakeDocument.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => root.render(element));
  unmount = async () => {
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  };
  return container;
}
const click = (el: FakeElement) =>
  act(async () => {
    el.dispatchEvent(new FakeEvent("click", { button: 0 }));
    await new Promise((done) => setTimeout(done, 5));
  });
const button = (root: FakeElement, text: RegExp) => {
  const found = root.querySelectorAll("button").find((b) => text.test(b.textContent));
  if (!found) throw new Error(`no button ${text}`);
  return found;
};

/** Where a rethrown redirect ends up; Next's own boundary does the same job. */
class Catch extends Component<{ onError: (e: unknown) => void; children: ReactNode }> {
  state = { caught: false };
  static getDerivedStateFromError() {
    return { caught: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.caught ? null : this.props.children;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.rethrow.mockImplementation(navigation.unstable_rethrow);
  (window as unknown as { confirm: () => boolean }).confirm = () => true;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  fakeDocument.activeElement = fakeDocument.body;
});

describe("admin settings with no connection", () => {
  it("Beacon Steals raises an alert", async () => {
    actions.saveDraftValueSettingsAction.mockImplementation(offline);
    const root = await mount(
      <DraftValueSettingsManager initialSettings={DEFAULT_DRAFT_VALUE_SETTINGS} />,
    );
    await click(button(root, /^Save model$/));

    expect(root.querySelector("[role=alert]")?.textContent).toBe(
      "Error: could not save. Check your connection and try again. If it keeps happening, reload the page.",
    );
    expect(actions.rethrow).toHaveBeenCalled();
  });

  it("lets a sign-in redirect through", async () => {
    actions.saveDraftValueSettingsAction.mockImplementation(async () =>
      navigation.redirect("/login"),
    );
    const onError = vi.fn();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const root = await mount(
      <Catch onError={onError}>
        <DraftValueSettingsManager initialSettings={DEFAULT_DRAFT_VALUE_SETTINGS} />
      </Catch>,
    );
    await click(button(root, /^Save model$/));
    quiet.mockRestore();

    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ digest: expect.stringContaining("NEXT_REDIRECT") }),
    );
    expect(root.querySelector("[role=alert]")).toBeNull();
  });

  it.each([
    ["save", /^Save settings$/],
    ["reset", /^Reset to defaults and save$/],
  ])("On The Clock %s says the server did not answer", async (_name, label) => {
    actions.saveOnTheClockSettings.mockImplementation(offline);
    actions.resetOnTheClockSettings.mockImplementation(offline);
    const root = await mount(
      <OnTheClockSettingsManager
        initialSettings={DEFAULT_ON_THE_CLOCK_SETTINGS}
        lastUpdated={null}
      />,
    );
    await click(button(root, label));

    expect(root.querySelector("[aria-live=polite]")?.textContent).toBe(
      "Failed: No answer from the server. Check your connection and try again. If it keeps happening, reload the page.",
    );
    expect(actions.rethrow).toHaveBeenCalled();
  });
});
