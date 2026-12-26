import { fakeWindow } from "@/app/tools/trade-calculator/characterization-dom";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  active,
  byRole,
  click,
  liveTexts,
  mount,
  pageText,
  queryRole,
  tick,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { useStepScroll } from "@/lib/use-step-scroll";
import { OpenTradeWorkspace } from "./open-trade-workspace";

const seen = vi.hoisted(() => ({
  builder: [] as Record<string, unknown>[],
  panel: [] as Record<string, unknown>[],
  builderMounts: 0,
}));

vi.mock("@/lib/use-step-scroll", () => ({ useStepScroll: vi.fn() }));
vi.mock("./open-trade-builder", async () => {
  const { createElement, useEffect } = await import("react");
  return {
    OpenTradeBuilder: (props: { toolbarLeading?: ReactNode } & Record<string, unknown>) => {
      seen.builder.push(props);
      useEffect(() => {
        seen.builderMounts += 1;
      }, []);
      return createElement("div", null, "BUILDER", props.toolbarLeading);
    },
  };
});
vi.mock("@/app/tools/trade-calculator/sleeper-import-panel", async () => {
  const { createElement } = await import("react");
  return {
    SleeperImportPanel: (props: { onBack: () => void } & Record<string, unknown>) => {
      seen.panel.push(props);
      return createElement("button", { type: "button", onClick: props.onBack }, "Back");
    },
  };
});

const PROPS = {
  formats: [],
  minLength: 3,
  initialFormatSlug: "dyn",
  initialFormatFromHeader: true,
  showImport: true,
  signedIn: true,
  initialUsername: "someone",
  reviewOffer: null,
};

const OPEN = "Sleeper import open. The trade builder is hidden until you go back.";
const BACK = "Back to the trade builder. Your trade is as you left it.";
const IMPORT = "Import a trade from Sleeper";

const render = (over: Partial<typeof PROPS> & { shareLinksEnabled?: boolean } = {}) =>
  mount(createElement(OpenTradeWorkspace, { ...PROPS, ...over }));

/** The wrapper the workspace puts around the builder or the panel. */
const holder = (child: ReturnType<typeof byRole>) => child.parentNode as typeof child;
const builderHolder = () => holder(holder(byRole("button", IMPORT)));
const panelHolder = () => holder(byRole("button", "Back"));

beforeEach(() => {
  vi.useFakeTimers();
  seen.builder = [];
  seen.panel = [];
  seen.builderMounts = 0;
  vi.mocked(useStepScroll).mockClear();
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  fakeWindow.location.hash = "";
});

describe("OpenTradeWorkspace", () => {
  it("starts in build mode with no panel and passes the builder its props", async () => {
    await render();
    expect(queryRole("button", "Back")).toBeNull();
    expect(builderHolder().hasAttribute("hidden")).toBe(false);
    expect(liveTexts()).toEqual([]);
    const { toolbarLeading, ...props } = seen.builder.at(-1)!;
    expect(toolbarLeading).toBeTruthy();
    expect(props).toEqual({
      formats: [],
      minLength: 3,
      initialFormatSlug: "dyn",
      initialFormatFromHeader: true,
      signedIn: true,
      reviewOffer: null,
      shareLinksEnabled: true,
      away: false,
    });
    expect(vi.mocked(useStepScroll).mock.calls.at(-1)).toEqual(["build", "top"]);
  });

  it("tells both the builder and the import when share links are off", async () => {
    await render({ shareLinksEnabled: false });
    await click(byRole("button", IMPORT));
    expect(seen.builder.at(-1)).toMatchObject({ shareLinksEnabled: false });
    expect(seen.panel.at(-1)).toMatchObject({ shareLinksEnabled: false });
  });

  it("has no import button when imports are off, even with the fragment", async () => {
    fakeWindow.location.hash = "#sleeper-import";
    await render({ showImport: false });
    expect(queryRole("button", IMPORT)).toBeNull();
    expect(queryRole("button", "Back")).toBeNull();
    expect(pageText()).toContain("BUILDER");
  });

  it("swaps to the import and back, keeping both mounted and moving focus", async () => {
    await render();
    await click(byRole("button", IMPORT));
    expect(liveTexts()).toEqual([OPEN]);
    expect(seen.builder.at(-1)).toMatchObject({ away: true });
    expect(builderHolder().hasAttribute("hidden")).toBe(true);
    expect(panelHolder().hasAttribute("hidden")).toBe(false);
    expect(panelHolder().getAttribute("tabindex")).toBe("-1");
    expect(active()).toBe(panelHolder());
    expect(seen.panel.at(-1)).toMatchObject({
      signedIn: true,
      initialUsername: "someone",
      reviewOffer: null,
    });
    expect(vi.mocked(useStepScroll).mock.calls.at(-1)).toEqual(["import", "top"]);

    await click(byRole("button", "Back"));
    expect(liveTexts()).toEqual([BACK]);
    expect(seen.builder.at(-1)).toMatchObject({ away: false });
    expect(builderHolder().hasAttribute("hidden")).toBe(false);
    expect(panelHolder().hasAttribute("hidden")).toBe(true);
    expect(active()).toBe(byRole("button", IMPORT));
    expect(seen.builderMounts).toBe(1);
  });

  it("opens the import from #sleeper-import, with focus and no live message", async () => {
    fakeWindow.location.hash = "#sleeper-import";
    await render();
    await tick();
    expect(panelHolder().hasAttribute("hidden")).toBe(false);
    expect(builderHolder().hasAttribute("hidden")).toBe(true);
    expect(active()).toBe(panelHolder());
    expect(liveTexts()).toEqual([]);
  });
});
