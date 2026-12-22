import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const assign = vi.fn();
const storage = new Map<string, string>();

vi.mock("react", async (importOriginal) =>
  (await import("@/components/trade-ideas/league-builder-harness")).reactMock(
    await importOriginal(),
  ),
);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/app/actions/sleeper-handle", () => ({ saveSleeperHandle: vi.fn() }));

import { saveSleeperHandle } from "@/app/actions/sleeper-handle";
import {
  nameOf,
  renderInteractive,
  textOf,
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { LeaguePulseForm, SAVE_ERROR_STORAGE_KEY } from "./league-pulse-form";

const HREF = "/tools/league-pulse?username=somereader&season=2026";

function form(save: boolean) {
  return renderInteractive(
    <LeaguePulseForm
      defaultUsername="somereader"
      defaultSeason="2026"
      showSaveOption={save}
      saveByDefault={save}
    />,
  );
}

type View = ReturnType<typeof form>;

const isButton = (n: TestNode) => n.tag === "button";

async function submit(view: View) {
  const node = view.one((n) => n.tag === "form", "form");
  await (node.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault() {} });
  // The harness redraws on an event, so type the same season to redraw.
  view.change(view.one((n) => n.props.id === "season", "season field"), "2026");
}

describe("the League Pulse lookup form", () => {
  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("window", {
      location: { assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("loads the results address as a full page, once, and stays focusable", async () => {
    const view = form(false);
    await submit(view);
    expect(assign).toHaveBeenCalledWith(HREF);
    expect(push).not.toHaveBeenCalled();

    const button = view.one(isButton, "button");
    expect(nameOf(button)).toBe("Searching...");
    expect(button.props["aria-disabled"]).toBe(true);
    expect(button.props.disabled).toBe(false);
    await submit(view);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("saves the handle before it loads the page", async () => {
    vi.mocked(saveSleeperHandle).mockImplementation(async () => {
      expect(assign).not.toHaveBeenCalled();
      return { ok: true } as Awaited<ReturnType<typeof saveSleeperHandle>>;
    });
    await submit(form(true));
    expect(saveSleeperHandle).toHaveBeenCalledWith({ username: "somereader" });
    expect(assign).toHaveBeenCalledWith(HREF);
  });

  it("still searches after a failed save, and the next page says so once", async () => {
    vi.mocked(saveSleeperHandle).mockResolvedValue({
      ok: false,
      error: "Too many tries.",
    } as Awaited<ReturnType<typeof saveSleeperHandle>>);
    await submit(form(true));
    expect(assign).toHaveBeenCalledWith(HREF);

    const loaded = form(true);
    const alert = loaded.one((n) => n.props.role === "alert", "alert");
    expect(textOf(alert)).toContain("Too many tries.");
    expect(textOf(alert)).toContain("the handle was not saved");
    expect(storage.has(SAVE_ERROR_STORAGE_KEY)).toBe(false);
  });
});
