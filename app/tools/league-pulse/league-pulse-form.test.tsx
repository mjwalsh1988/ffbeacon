import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const assign = vi.fn();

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
  type TestNode,
} from "@/components/trade-ideas/league-builder-harness";
import { LeaguePulseForm } from "./league-pulse-form";

const HREF = "/tools/league-pulse?username=somereader&season=2026";

function form() {
  return renderInteractive(
    <LeaguePulseForm
      defaultUsername="somereader"
      defaultSeason="2026"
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
    vi.stubGlobal("window", {
      location: { assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("loads the results address as a full page, once, and stays focusable", async () => {
    const view = form();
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
  it("never saves the username it looks up", async () => {
    await submit(form());
    expect(saveSleeperHandle).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(HREF);
  });
});
