import "@/app/tools/trade-calculator/characterization-dom";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runSignalCheck } from "@/app/tools/trade-calculator/actions";
import {
  accessibleName,
  active,
  allByRole,
  byRole,
  click,
  fire,
  liveTexts,
  mount,
  spoken,
  tick,
  type,
  unmount,
} from "@/app/tools/trade-calculator/characterization-harness";
import { describeOpenBuilder } from "@/app/tools/trade-calculator/open-builder-characterization";
import { OpenTradeBuilder } from "./open-trade-builder";

vi.mock("@/app/tools/trade-calculator/actions", () => ({ runSignalCheck: vi.fn() }));
vi.mock("@/lib/analytics", () => ({
  trackEvent: vi.fn(),
  currentSection: () => "trade-calculator",
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn() };
  return { useRouter: () => router };
});
vi.mock("@/components/commerce/offer-view", () => ({ OfferView: () => null }));

describeOpenBuilder("the shared builder, open mode", OpenTradeBuilder, {
  announcesDroppedPicks: true,
});

describe("the shared builder, open mode: focus and repeats", () => {
  const PICK = { kind: "pick", season: 2027, round: 1, pickPosition: null, label: "2027 1st" };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => ({ json: async () => ({ results: [PICK] }) }));
    await mount(
      createElement(OpenTradeBuilder, {
        formats: [{ slug: "dyn", display: "Dynasty", leagueType: "dynasty", allowsPicks: true }],
        minLength: 3,
        initialFormatSlug: "dyn",
      }),
    );
  });
  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function add(side: "A" | "B") {
    await type(byRole("combobox", `Add an asset to Side ${side}`), "2027");
    await tick(250);
    await fire(allByRole("option")[0]!, "mousedown");
    await tick();
  }
  const removers = () =>
    allByRole("button").filter((b) => accessibleName(b) === "Remove 2027 1st from Side A");

  it("says one dropped draft pick in the singular", async () => {
    await unmount();
    await mount(
      createElement(OpenTradeBuilder, {
        formats: [
          { slug: "dyn", display: "Dynasty", leagueType: "dynasty", allowsPicks: true },
          { slug: "red", display: "Redraft", leagueType: "redraft", allowsPicks: false },
        ],
        minLength: 3,
        initialFormatSlug: "dyn",
      }),
    );
    await add("A");
    await click(byRole("button", "League format: Dynasty. Change format."));
    await click(allByRole("radio")[1]!);
    expect(liveTexts()).toContain(
      "Format set to Redraft. Removed 1 draft pick not valid in a redraft format.",
    );
  });

  it("gives a repeated pick its own message", async () => {
    await add("A");
    expect(liveTexts()).toContain("2027 1st added to Side A.");
    await add("A");
    expect(liveTexts()).toContain("2027 1st added to Side A. Side A now has 2 of this pick.");
  });

  it("says No market value on an unpriced row after a check, never 0", async () => {
    await add("A");
    await add("B");
    const side = (id: "a" | "b", noValue: boolean) => ({
      side: id,
      teamLabel: null,
      assets: [
        { name: "2027 1st", detail: null, value: noValue ? 0 : 500, noValue, unpriced: false },
      ],
      total: noValue ? 0 : 500,
      adjustment: null,
      adjustmentPct: null,
    });
    const view = {
      featureLabel: "Signal Check",
      resultLabel: "Beacon Verdict",
      verdictLabel: "Even.",
      winnerSide: null,
      marginPct: 0,
      isNeutral: true,
      isBlowout: false,
      formatDisplay: "Dynasty",
      tradeShapeLabel: null,
      confidenceLabel: null,
      confidenceLevel: null,
      explanation: "Because.",
      sides: [side("a", true), side("b", false)],
      hasMissingValues: true,
      hasBlendedPicks: false,
      hasEstimatedPicks: false,
      partial: false,
      unpricedCount: 0,
      graded: true,
      showRawValues: true,
      adjustmentLabel: null,
    };
    vi.mocked(runSignalCheck).mockResolvedValueOnce({
      ok: true,
      view,
      shareId: null,
      shareUrl: null,
    } as never);
    await click(byRole("button", "Run Signal Check"));
    await tick();
    const row = (letter: "A" | "B") =>
      spoken(
        byRole("button", `Remove 2027 1st from Side ${letter}`).parentNode as unknown as ReturnType<typeof active>,
      );
    expect(row("A")).toContain("No market value");
    expect(row("A")).not.toContain("0Remove");
    expect(row("B")).toContain("500");
    expect(liveTexts()).not.toContain("not counted");
    expect(spoken(document.body as never)).toContain("Side A totalNo market value");
    expect(spoken(document.body as never)).toContain("Side B total500");
  });

  it("says a repeated removal again", async () => {
    await add("A");
    await add("A");
    await add("A");
    await click(removers()[0]!);
    const message = "2027 1st removed from Side A.";
    expect(liveTexts()).toContain(message);
    await click(removers()[0]!);
    expect(liveTexts()).not.toContain(message);
    await tick(100);
    expect(liveTexts()).toContain(message);
  });

  it("moves focus to the next row, the previous one, then the heading", async () => {
    await add("A");
    await add("A");
    await add("A");
    const [, second, third] = removers();
    await click(second!);
    expect(active()).toBe(third);
    await click(third!);
    expect(active()).toBe(removers()[0]);
    await click(removers()[0]!);
    expect(spoken(active())).toBe("Side A");
    expect(active().getAttribute("tabindex")).toBe("-1");
  });

  it("focuses the Side A heading after Clear all", async () => {
    await add("B");
    await click(byRole("button", "Clear all"));
    expect(spoken(active())).toBe("Side A");
  });

  it("returns focus to the run button when a check fails", async () => {
    await add("A");
    await add("B");
    let answer!: (value: unknown) => void;
    vi.mocked(runSignalCheck).mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)) as never,
    );
    const run = byRole("button", "Run Signal Check");
    await click(run);
    // A browser drops focus from a button that becomes disabled.
    run.blur();
    await act(async () => answer({ ok: false, error: "Nope." }));
    await tick();
    expect(active()).toBe(run);
  });

  it("keeps Create share link focusable and inert while busy", async () => {
    await add("A");
    await add("B");
    const side = (id: "a" | "b") => ({
      side: id,
      teamLabel: null,
      assets: [],
      total: 1,
      adjustment: null,
      adjustmentPct: null,
    });
    const view = {
      featureLabel: "Signal Check",
      resultLabel: "Beacon Verdict",
      verdictLabel: "Even.",
      winnerSide: null,
      marginPct: 0,
      isNeutral: true,
      isBlowout: false,
      formatDisplay: "Dynasty",
      tradeShapeLabel: null,
      confidenceLabel: null,
      confidenceLevel: null,
      explanation: "Because.",
      sides: [side("a"), side("b")],
      hasMissingValues: false,
      hasBlendedPicks: false,
      hasEstimatedPicks: false,
      partial: false,
      unpricedCount: 0,
      graded: true,
      showRawValues: true,
      adjustmentLabel: null,
    };
    const run = vi.mocked(runSignalCheck);
    run.mockReset();
    run.mockResolvedValueOnce({ ok: true, view, shareId: null, shareUrl: null } as never);
    await click(byRole("button", "Run Signal Check"));
    await tick();
    run.mockReturnValueOnce(new Promise(() => {}) as never);
    const share = () => byRole("button", "Create share link");
    await click(share());
    expect(share().disabled).toBe(false);
    expect(share().getAttribute("aria-disabled")).toBe("true");
    expect(active()).toBe(share());
    await click(share());
    expect(run).toHaveBeenCalledTimes(2);
  });
});
