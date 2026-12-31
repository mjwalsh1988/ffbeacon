/**
 * How the open trade builder behaves. The calling test file imports
 * ./characterization-dom first and declares the mocks listed on
 * describeOpenBuilder.
 */

import type { ComponentType } from "react";
import { act, createElement } from "react";
import { useRouter as mockedRouterHook } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenTradeBuilderProps } from "@/components/trade-builder/open-trade-builder";
import { trackEvent } from "@/lib/analytics";
import { PLAYER_SEARCH_FAILED } from "@/lib/player-search-messages";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import type { PublicOffer } from "@/lib/commerce/public-offer";
import { runSignalCheck } from "./actions";
import { fakeWindow } from "./characterization-dom";
import {
  accessibleName,
  active,
  allByRole,
  byId,
  byRole,
  click,
  description,
  fire,
  liveTexts,
  mount,
  pageText,
  queryRole,
  spoken,
  tick,
  type,
  unmount,
} from "./characterization-harness";

const DYNASTY = { slug: "dyn", display: "Dynasty 1QB PPR", leagueType: "dynasty", allowsPicks: true };
const REDRAFT = { slug: "red", display: "Redraft 1QB PPR", leagueType: "redraft", allowsPicks: false };

const PLAYERS = [
  { kind: "player", playerId: "p1", name: "Alpha One", position: "WR", team: "CIN", sleeperId: "1" },
  { kind: "player", playerId: "p2", name: "Bravo Two", position: "RB", team: null, sleeperId: null },
] as const;
const PICKS = [
  { kind: "pick", season: 2027, round: 1, pickPosition: null, label: "2027 1st" },
  { kind: "pick", season: 2027, round: 2, pickPosition: "early", label: "2027 early 2nd" },
] as const;

const view = (over: Partial<BuilderView> = {}): BuilderView => ({
  featureLabel: "Signal Check",
  resultLabel: "Beacon Verdict",
  verdictLabel: "Side A wins.",
  winnerSide: "a",
  marginPct: 12,
  isNeutral: false,
  isBlowout: false,
  formatDisplay: DYNASTY.display,
  tradeShapeLabel: null,
  confidenceLabel: null,
  confidenceLevel: null,
  explanation: "Because.",
  sides: (["a", "b"] as const).map((side) => ({
    side,
    teamLabel: null,
    assets: [
      {
        name: side === "a" ? "Alpha One" : "Bravo Two",
        detail: null,
        value: side === "a" ? 4321 : 1234,
        noValue: false,
        unpriced: false,
      },
    ],
    total: side === "a" ? 4400 : 1300,
    adjustment: null,
    adjustmentPct: null,
  })),
  hasMissingValues: false,
  hasBlendedPicks: false,
  hasEstimatedPicks: false,
  partial: false,
  unpricedCount: 0,
  graded: true,
  showRawValues: true,
  adjustmentLabel: null,
  ...over,
});

const ran = (over: Partial<BuilderView> = {}) => ({
  ok: true as const,
  view: view(over),
  shareId: null,
  shareUrl: null,
});
const saved = {
  ok: true as const,
  view: view(),
  shareId: "abc 1",
  shareUrl: "https://example.test/v/abc",
};

const OFFER = {
  products: [
    { family: "trade-review", name: "Trade Review", price_cents: 1250, turnaround_days: 2, tagline: "" },
  ],
  availability: { reason: null, methods: ["stripe"] },
  fullyBookedMessage: "",
} as unknown as PublicOffer;

const HINT_READY = "Ready to check. We weigh both sides with FF Beacon Values for your format.";
const HINT_FORMAT = "Set your league format with the Format button above to run the check.";
const HINT_ASSETS = "Add at least one asset to each side to run the check.";

/**
 * The caller provides, with vi.mock: "./actions" (runSignalCheck as vi.fn),
 * "@/lib/analytics" (trackEvent as vi.fn, currentSection returning
 * "trade-calculator"), "next/navigation" (useRouter returning one stable
 * { push: vi.fn() }, and unstable_rethrow) and "@/components/commerce/offer-view" (OfferView).
 */
export function describeOpenBuilder(
  label: string,
  Component: ComponentType<OpenTradeBuilderProps>,
) {
  const run = vi.mocked(runSignalCheck);
  const push = () => vi.mocked(mockedRouterHook().push);
  let results: readonly unknown[] = PLAYERS;
  const fetchMock = vi.fn(async (_url: string, _init?: unknown) => ({
    ok: true,
    status: 200,
    json: async () => ({ results }),
  }));

  const render = (props: Partial<OpenTradeBuilderProps> = {}) =>
    mount(
      createElement(Component, {
        formats: [DYNASTY, REDRAFT],
        minLength: 3,
        initialFormatSlug: "dyn",
        ...props,
      }),
    );

  const combo = (side: "A" | "B") => byRole("combobox", `Add an asset to Side ${side}`);
  const runButton = () => byRole("button", "Run Signal Check");
  const hint = () => description(runButton());
  const statusOf = (input: ReturnType<typeof combo>) =>
    byId(input.getAttribute("aria-describedby")!.split(" ")[1]!)!.textContent;
  const resultRegion = () => byRole("region", "Signal Check result");

  async function search(side: "A" | "B", q: string) {
    await type(combo(side), q);
    await tick(250);
  }
  async function add(side: "A" | "B", name: string, q = "abc") {
    await search(side, q);
    const option = allByRole("option").find((o) => spoken(o).startsWith(name))!;
    await fire(option, "mousedown");
    await tick();
  }
  async function addPick(side: "A" | "B", name = "2027 1st") {
    results = PICKS;
    await add(side, name, "2027");
    results = PLAYERS;
  }
  async function bothSides() {
    await add("A", "Alpha One");
    await add("B", "Bravo Two");
  }
  async function pickFormat(display: string) {
    const radio = allByRole("radio").find((r) => spoken(r.parentNode!).startsWith(display))!;
    await click(radio);
  }
  async function runCheck(response: unknown = ran()) {
    run.mockResolvedValueOnce(response as never);
    await click(runButton());
  }

  async function share() {
    run.mockResolvedValueOnce(saved as never);
    await click(byRole("button", "Create share link"));
  }

  describe(label, () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", fetchMock);
      fetchMock.mockClear();
      run.mockReset();
      vi.mocked(trackEvent).mockClear();
      push().mockClear();
      results = PLAYERS;
      fakeWindow.navigator.clipboard = { writeText: vi.fn(async () => {}) };
    });
    afterEach(async () => {
      await unmount();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    describe("first render", () => {
      it("names every control and shows the empty state", async () => {
        await render();
        const chip = byRole("button", `League format: ${DYNASTY.display}. Change format.`);
        expect(chip.getAttribute("aria-expanded")).toBe("false");
        expect(byId(chip.getAttribute("aria-controls")!)).not.toBeNull();
        expect(combo("A").getAttribute("placeholder")).toBe(
          "Search players, or a year like 2027 for picks",
        );
        expect(combo("B").getAttribute("aria-expanded")).toBe("false");
        expect(description(combo("A"))).toBe(
          "Type at least 3 characters. Players, plus draft picks in dynasty formats. | ",
        );
        expect(queryRole("button", "Clear all")).toBeNull();
        expect(queryRole("button", "Create share link")).toBeNull();
        expect(runButton().disabled).toBe(true);
        expect(hint()).toBe(HINT_ASSETS);
        expect(resultRegion().getAttribute("tabindex")).toBe("-1");
        expect(pageText()).toContain("Your verdict shows up here");
        expect(pageText()).toContain(
          "Pick your format, add players to both sides, then run the check to get the Beacon Verdict.",
        );
        expect(pageText().match(/Add players or draft picks to this side\./g)).toHaveLength(2);
        expect(pageText().match(/0 assets/g)).toHaveLength(2);
        expect(liveTexts()).toEqual([]);
      });

      it("opens the format list on its first radio when nothing is selected", async () => {
        await render({ initialFormatSlug: "" });
        const chip = byRole("button", "League format not set yet. Choose a format.");
        expect(chip.getAttribute("aria-expanded")).toBe("true");
        expect(byRole("radiogroup", "League format")).toBeTruthy();
        expect(active().getAttribute("value")).toBe("dyn");
        expect(allByRole("radio").map((r) => spoken(r.parentNode!))).toEqual([
          "Dynasty 1QB PPRDynasty, players and picks",
          "Redraft 1QB PPRRedraft, players only",
        ]);
        expect(pageText()).toContain("Pick your league format");
        expect(hint()).toBe(HINT_FORMAT);
        expect(pageText()).toContain("Add players to this side.");
      });

      it("explains a format carried from the header until the reader picks", async () => {
        const line = "We started you on the format you have selected in the site header.";
        await render({ initialFormatFromHeader: true });
        expect(pageText()).toContain(line);
        await click(byRole("button", `League format: ${DYNASTY.display}. Change format.`));
        await pickFormat(REDRAFT.display);
        expect(pageText()).not.toContain(line);
      });

      it("renders the toolbar slot before the format chip", async () => {
        await render({ toolbarLeading: createElement("button", { type: "button" }, "Slot") });
        const names = allByRole("button").map(accessibleName);
        expect(names.indexOf("Slot")).toBe(0);
        expect(names[1]).toMatch(/^League format/);
      });
    });

    describe("format", () => {
      it("opens, closes on Escape and returns focus to the chip", async () => {
        await render();
        const chip = byRole("button", `League format: ${DYNASTY.display}. Change format.`);
        await click(chip);
        expect(chip.getAttribute("aria-expanded")).toBe("true");
        expect(active().getAttribute("value")).toBe("dyn");
        await fire(active(), "keydown", { key: "Escape" });
        await tick();
        expect(chip.getAttribute("aria-expanded")).toBe("false");
        expect(active()).toBe(chip);
      });

      it("closes on a pick, announces it and returns focus", async () => {
        await render();
        await click(byRole("button", `League format: ${DYNASTY.display}. Change format.`));
        await pickFormat(REDRAFT.display);
        const chip = byRole("button", `League format: ${REDRAFT.display}. Change format.`);
        expect(chip.getAttribute("aria-expanded")).toBe("false");
        expect(active()).toBe(chip);
        expect(liveTexts()).toContain(`Format set to ${REDRAFT.display}.`);
      });

      it("drops draft picks on a move to a redraft format", async () => {
        await render();
        await add("A", "Alpha One");
        await addPick("A");
        await addPick("B");
        await click(byRole("button", `League format: ${DYNASTY.display}. Change format.`));
        await pickFormat(REDRAFT.display);
        expect(queryRole("button", "Remove 2027 1st from Side A")).toBeNull();
        expect(queryRole("button", "Remove 2027 1st from Side B")).toBeNull();
        expect(queryRole("button", "Remove Alpha One from Side A")).not.toBeNull();
        expect(liveTexts()).toContain(
          `Format set to ${REDRAFT.display}. Removed 2 draft picks not valid in a redraft format.`,
        );
      });
    });

    describe("search", () => {
      it("waits for the minimum length and the 250 ms debounce", async () => {
        await render();
        await search("A", "ab");
        expect(fetchMock).not.toHaveBeenCalled();
        expect(statusOf(combo("A"))).toBe("");
        await type(combo("A"), "  abc d ");
        expect(statusOf(combo("A"))).toBe("Searching");
        expect(pageText()).toContain("Searching...");
        await tick(248);
        expect(fetchMock).not.toHaveBeenCalled();
        await tick(2);
        expect(fetchMock.mock.calls).toEqual([
          [
            "/api/signal-check/search?q=abc+d&format=dyn",
            { headers: { "x-requested-with": "ff-beacon" } },
          ],
        ]);
        expect(statusOf(combo("A"))).toBe("2 results");
        expect(byRole("listbox", "Asset search results for Side A")).toBeTruthy();
        expect(combo("A").getAttribute("aria-expanded")).toBe("true");
        expect(allByRole("option").map(spoken)).toEqual(["Alpha OneWR, CIN", "Bravo TwoRB"]);
      });

      it("says one result, and no matches outside any listbox", async () => {
        await render();
        results = [PLAYERS[0]];
        await search("A", "abc");
        expect(statusOf(combo("A"))).toBe("1 result");
        results = [];
        await search("A", "zzz");
        expect(statusOf(combo("A"))).toBe("No matches for zzz");
        expect(pageText()).toContain('No matches for "zzz".');
        expect(queryRole("listbox")).toBeNull();
        expect(combo("A").getAttribute("aria-expanded")).toBe("false");
      });

      it.each([
        ["the connection drops", () => fetchMock.mockRejectedValueOnce(new Error("offline"))],
        [
          "the server fails",
          () =>
            fetchMock.mockResolvedValueOnce({
              ok: false,
              status: 500,
              json: async () => ({ results: [] }),
            }),
        ],
      ])("says the search did not answer when %s, never no matches", async (_name, fail) => {
        await render();
        fail();
        await search("A", "abc");
        expect(statusOf(combo("A"))).toBe(PLAYER_SEARCH_FAILED);
        // The status line and the visible panel say the same thing.
        expect(pageText().split(PLAYER_SEARCH_FAILED)).toHaveLength(3);
        expect(pageText()).not.toContain("No matches");
        // The next search that answers clears it.
        await search("A", "abcd");
        expect(statusOf(combo("A"))).toBe("2 results");
        expect(pageText()).not.toContain(PLAYER_SEARCH_FAILED);
      });

      it("hints at dynasty formats for a year typed in a redraft format", async () => {
        await render({ initialFormatSlug: "red" });
        await type(combo("A"), "2027");
        expect(spoken(byRole("note"))).toBe(
          "Draft picks are only available in dynasty formats. Choose a dynasty league format above to add picks to this trade.",
        );
      });

      it("works by keyboard and closes on Escape and on an outside press", async () => {
        await render();
        await search("A", "abc");
        const input = combo("A");
        expect(input.getAttribute("aria-activedescendant")).toBeNull();
        await fire(input, "keydown", { key: "ArrowDown" });
        const first = allByRole("option")[0]!;
        expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
        expect(first.getAttribute("aria-selected")).toBe("true");
        await fire(input, "keydown", { key: "Escape" });
        expect(queryRole("listbox")).toBeNull();
        await fire(input, "keydown", { key: "ArrowUp" });
        expect(input.getAttribute("aria-activedescendant")).toBe(allByRole("option")[1]!.id);
        await fire(byId("run-bar-hint")!, "mousedown");
        expect(queryRole("listbox")).toBeNull();
        // The outside press keeps the highlighted option, so Down stays on the last one.
        await fire(input, "keydown", { key: "ArrowDown" });
        await fire(input, "keydown", { key: "Enter" });
        await tick();
        expect(queryRole("button", "Remove Bravo Two from Side A")).not.toBeNull();
        expect((input as unknown as { value: string }).value).toBe("");
        expect(queryRole("listbox")).toBeNull();
      });
    });

    describe("assets", () => {
      it("adds, removes and clears with a message for each", async () => {
        await render();
        await add("A", "Alpha One");
        expect(liveTexts()).toContain("Alpha One added to Side A.");
        expect(pageText()).toContain("WR, CIN");
        expect(pageText()).toContain("1 asset");
        expect(byRole("button", "Clear all")).toBeTruthy();
        await click(byRole("button", "Remove Alpha One from Side A"));
        expect(liveTexts()).toContain("Alpha One removed from Side A.");
        expect(queryRole("button", "Clear all")).toBeNull();
        await bothSides();
        await click(byRole("button", "Clear all"));
        expect(liveTexts()).toContain("Trade cleared.");
        expect(pageText().match(/0 assets/g)).toHaveLength(2);
      });

      it("allows a player once in the whole trade", async () => {
        await render();
        await add("A", "Alpha One");
        await add("B", "Alpha One");
        expect(liveTexts()).toContain("Alpha One is already in this trade.");
        expect(queryRole("button", "Remove Alpha One from Side B")).toBeNull();
      });

      it("allows the same pick any number of times", async () => {
        await render();
        await addPick("A");
        await addPick("A");
        await addPick("B");
        const names = allByRole("button").map(accessibleName);
        expect(names.filter((n) => n === "Remove 2027 1st from Side A")).toHaveLength(2);
        expect(names.filter((n) => n === "Remove 2027 1st from Side B")).toHaveLength(1);
        expect(pageText()).toContain("Draft pick");
      });
    });

    describe("run", () => {
      it("is disabled until both sides hold something", async () => {
        await render();
        await add("A", "Alpha One");
        expect(runButton().disabled).toBe(true);
        expect(hint()).toBe(HINT_ASSETS);
        await add("B", "Bravo Two");
        expect(runButton().disabled).toBe(false);
        expect(hint()).toBe(HINT_READY);
        expect(pageText()).toContain("You're all set. Run the check.");
        expect(pageText()).toContain("Press Run Signal Check to see who wins, by how much, and why.");
      });

      it("passes the trade to the server, shows loading, then focuses the result", async () => {
        await render();
        await add("A", "Alpha One");
        await addPick("A");
        await addPick("B", "2027 early 2nd");
        let finish!: (value: unknown) => void;
        run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
        await click(runButton());
        expect(run.mock.calls).toStrictEqual([
          [
            {
              formatSlug: "dyn",
              sides: {
                a: [
                  { kind: "player", playerId: "p1" },
                  { kind: "pick", season: 2027, round: 1 },
                ],
                b: [{ kind: "pick", season: 2027, round: 2, pickPosition: "early" }],
              },
            },
            undefined,
          ],
        ]);
        const busy = byRole("button", "Checking...");
        expect(busy.disabled).toBe(false);
        expect(busy.getAttribute("aria-disabled")).toBe("true");
        await click(busy);
        expect(run).toHaveBeenCalledTimes(1);
        expect(liveTexts()).toContain("Checking the trade.");
        expect(pageText()).toContain("Weighing both sides with FF Beacon Values...");
        await act(async () => finish(ran()));
        await tick();
        expect(active()).toBe(resultRegion());
        expect(liveTexts()).toContain("Result ready. Side A wins. Value margin 12 percent.");
        expect(pageText()).toContain("Side A total4,400");
        expect(pageText()).toContain("4,321");
        expect(byRole("button", "Create share link").disabled).toBe(false);
      });

      it("words a neutral result as a spread", async () => {
        await render();
        await bothSides();
        await runCheck(ran({ isNeutral: true, winnerSide: null, verdictLabel: "Even.", marginPct: 2 }));
        expect(liveTexts()).toContain("Result ready. Even. Value spread 2 percent.");
      });

      it("gives the reason in place of a margin when there is no verdict", async () => {
        await render();
        await bothSides();
        await runCheck(ran({ graded: false, verdictLabel: "No verdict" }));
        expect(liveTexts()).toContain(
          "Result ready. No verdict. One side of this trade is only defensive players, and no value source prices defensive players, so there is nothing to compare.",
        );
      });

      it("shows a refusal as an alert with no result and no empty text", async () => {
        await render();
        await bothSides();
        await runCheck({ ok: false, error: "Slow down." });
        expect(spoken(byRole("alert"))).toBe("Slow down.");
        expect(spoken(resultRegion())).toBe("");
        expect(trackEvent).not.toHaveBeenCalled();
        // Adding does not clear the error; Clear all does.
        await add("A", "Bravo Two");
        await addPick("A");
        expect(queryRole("alert")).not.toBeNull();
        await click(byRole("button", "Clear all"));
        expect(queryRole("alert")).toBeNull();
      });

      it.each([
        ["adding", async () => addPick("A")],
        ["a refused duplicate", async () => add("B", "Alpha One")],
        ["removing", async () => click(byRole("button", "Remove Alpha One from Side A"))],
        ["clearing", async () => click(byRole("button", "Clear all"))],
        [
          "changing format",
          async () => {
            await click(byRole("button", `League format: ${DYNASTY.display}. Change format.`));
            await pickFormat(REDRAFT.display);
          },
        ],
      ])("clears the result and share link on %s", async (_name, change) => {
        await render();
        await bothSides();
        await runCheck();
        await share();
        expect(byId("sc-share-url")).not.toBeNull();
        await change();
        expect(byId("sc-share-url")).toBeNull();
        expect(pageText()).not.toContain("Side A wins.");
        expect(queryRole("button", "Create share link")).toBeNull();
      });

      it("counts a use on a first run only", async () => {
        await render();
        await bothSides();
        await runCheck();
        await share();
        expect(vi.mocked(trackEvent).mock.calls).toEqual([["tool_use", { tool: "signal_check" }]]);
      });
    });

    describe("share", () => {
      it("saves publicly, focuses and selects the link, and counts a copy", async () => {
        await render();
        await bothSides();
        await runCheck();
        await share();
        expect(run.mock.calls[1]).toEqual([run.mock.calls[0]![0], { save: true, makePublic: true }]);
        const input = byId("sc-share-url")!;
        expect(accessibleName(input)).toBe("Share this verdict");
        expect((input as unknown as { value: string }).value).toBe(saved.shareUrl);
        expect(input.hasAttribute("readonly")).toBe(true);
        expect(active()).toBe(input);
        expect((input as unknown as { selected: boolean }).selected).toBe(true);
        expect(pageText()).toContain(
          "Send this link to your league. Anyone who opens it sees the trade summary, with the team names or usernames on an imported trade.",
        );
        expect(queryRole("button", "Create share link")).toBeNull();
        await click(byRole("button", "Copy share link"));
        expect(
          (fakeWindow.navigator.clipboard as { writeText: unknown }).writeText,
        ).toHaveBeenCalledWith(saved.shareUrl);
        expect(vi.mocked(trackEvent).mock.calls[1]).toEqual([
          "share",
          { method: "copy_link", content_type: "trade-calculator" },
        ]);
        expect(liveTexts()).toContain("Link copied to clipboard.");
        await tick(2000);
        expect(liveTexts()).not.toContain("Link copied to clipboard.");
      });
    });

    it("stays quiet when the clipboard refuses", async () => {
      await render();
      await bothSides();
      await runCheck();
      await share();
      fakeWindow.navigator.clipboard = { writeText: vi.fn(async () => Promise.reject(new Error())) };
      await click(byRole("button", "Copy share link"));
      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(liveTexts()).not.toContain("Link copied to clipboard.");
    });

    describe("an answer for a trade that has moved on", () => {
      const DROPPED =
        "The trade changed, so that check was stopped. Run it again when you are ready.";
      const pending = () => {
        let finish!: (value: unknown) => void;
        run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
        return async (value: unknown) => {
          await act(async () => finish(value));
          await tick();
        };
      };
      const removeAlpha = () => click(byRole("button", "Remove Alpha One from Side A"));

      it.each([
        ["a verdict", ran()],
        ["a refusal", { ok: false, error: "Slow down." }],
      ])("drops %s, says so, and frees the run button at once", async (_name, answer) => {
        await render();
        await bothSides();
        await addPick("A");
        const answerWith = pending();
        await click(runButton());
        await removeAlpha();
        expect(liveTexts()).toContain(DROPPED);
        expect(runButton().disabled).toBe(false);
        await answerWith(answer);
        expect(pageText()).not.toContain("Side A wins.");
        expect(queryRole("alert")).toBeNull();
        expect(queryRole("button", "Create share link")).toBeNull();
        // The next check starts clean and is the one shown.
        await runCheck(ran({ verdictLabel: "Side B wins." }));
        await tick();
        expect(pageText()).toContain("Side B wins.");
        expect(liveTexts()).not.toContain(DROPPED);
      });

      it("shows the newer check when the older one answers last", async () => {
        await render();
        await bothSides();
        await addPick("A");
        const older = pending();
        await click(runButton());
        await removeAlpha();
        await runCheck(ran({ verdictLabel: "Side B wins." }));
        await older(ran());
        expect(pageText()).toContain("Side B wins.");
        expect(pageText()).not.toContain("Side A wins.");
      });

      it("never shows a share link for the trade before the change", async () => {
        await render();
        await bothSides();
        await runCheck();
        const answerWith = pending();
        await click(byRole("button", "Create share link"));
        await removeAlpha();
        await answerWith(saved);
        expect(byId("sc-share-url")).toBeNull();
        expect(pageText()).not.toContain("Side A wins.");
      });

      it("never opens the checkout for the trade before the change", async () => {
        await render({ reviewOffer: OFFER, signedIn: true });
        await bothSides();
        await runCheck();
        const answerWith = pending();
        await click(byRole("button", "Have us review this trade, $12.50"));
        await removeAlpha();
        await answerWith(saved);
        expect(push()).not.toHaveBeenCalled();
        // A later order saves the trade as it is now, not the row saved before.
        await add("A", "Alpha One");
        await runCheck();
        run.mockResolvedValueOnce({ ...saved, shareId: "new" } as never);
        await click(byRole("button", "Have us review this trade, $12.50"));
        expect(push().mock.calls).toEqual([["/tools/trade-calculator/review?trade=new"]]);
      });
    });

    describe("a request that never comes back", () => {
      const LOST = "We could not reach the server. Check your connection and try again.";
      const offline = () => run.mockRejectedValueOnce(new Error("offline"));
      beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
      });
      afterEach(() => {
        vi.mocked(console.error).mockRestore();
      });

      it("keeps the trade when a check is lost, and the next one works", async () => {
        await render();
        await bothSides();
        offline();
        await click(runButton());
        expect(spoken(byRole("alert"))).toBe(LOST);
        expect(queryRole("button", "Remove Alpha One from Side A")).not.toBeNull();
        expect(queryRole("button", "Remove Bravo Two from Side B")).not.toBeNull();
        await runCheck();
        expect(queryRole("alert")).toBeNull();
        expect(pageText()).toContain("Side A wins.");
      });

      it("keeps the verdict when a share link or an order is lost", async () => {
        await render({ reviewOffer: OFFER, signedIn: true });
        await bothSides();
        await runCheck();
        for (const name of ["Create share link", "Have us review this trade, $12.50"]) {
          offline();
          await click(byRole("button", name));
          expect(spoken(byRole("alert"))).toBe(LOST);
          expect(pageText()).toContain("Side A wins.");
        }
        expect(push()).not.toHaveBeenCalled();
      });
    });

    it("says so when a share link could not be made", async () => {
      await render();
      await bothSides();
      await runCheck();
      run.mockResolvedValueOnce(ran() as never);
      await click(byRole("button", "Create share link"));
      expect(spoken(byRole("alert"))).toBe(
        "We could not create a share link right now. Try again.",
      );
      expect(pageText()).toContain("Side A wins.");
      await share();
      expect(byId("sc-share-url")).not.toBeNull();
      expect(queryRole("alert")).toBeNull();
    });

    it("has no share button when share links are switched off", async () => {
      await render({ shareLinksEnabled: false });
      await bothSides();
      await runCheck();
      expect(pageText()).toContain("Side A wins.");
      expect(queryRole("button", "Create share link")).toBeNull();
    });

    describe("Trade Review offer", () => {
      const order = () => byRole("button", "Have us review this trade, $12.50");

      it("appears only above a result", async () => {
        await render({ reviewOffer: OFFER });
        await bothSides();
        expect(pageText()).not.toContain("Want a person to read this trade?");
        await runCheck();
        expect(order()).toBeTruthy();
        const text = spoken(resultRegion());
        expect(text.indexOf("Want a person")).toBeLessThan(text.indexOf("Side A wins."));
      });

      it.each([
        [false, true],
        [true, false],
      ])("signed in %s saves with makePublic %s, then orders", async (signedIn, makePublic) => {
        await render({ reviewOffer: OFFER, signedIn });
        await bothSides();
        await runCheck();
        // A guest is told before the press that the order makes a public link.
        expect(pageText().includes("Ordering creates a public link to this trade")).toBe(makePublic);
        run.mockResolvedValueOnce(saved as never);
        await click(order());
        expect(run.mock.calls[1]![1]).toEqual({ save: true, makePublic });
        expect(push().mock.calls).toEqual([["/tools/trade-calculator/review?trade=abc%201"]]);
        expect(byId("sc-share-url") !== null).toBe(!signedIn);
        await click(order());
        expect(run).toHaveBeenCalledTimes(2);
        expect(push()).toHaveBeenCalledTimes(2);
      });

      it("opens no checkout when the reader has left the page", async () => {
        await render({ reviewOffer: OFFER });
        await bothSides();
        await runCheck();
        let finish!: (value: unknown) => void;
        run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
        await click(order());
        await unmount();
        await act(async () => finish(saved));
        await tick();
        expect(push()).not.toHaveBeenCalled();
      });

      it.each([
        ["/pricing", {}, 0],
        ["/pricing", { target: "_blank" }, 1],
        ["#main", {}, 1],
      ])("after a click on a link to %s %j, pushes %i time(s)", async (href, extra, pushes) => {
        await render({ reviewOffer: OFFER });
        await bothSides();
        await runCheck();
        let finish!: (value: unknown) => void;
        run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
        await click(order());
        const link = document.createElement("a");
        link.setAttribute("href", href);
        for (const [name, value] of Object.entries(extra)) link.setAttribute(name, String(value));
        document.body.appendChild(link);
        await click(link as never);
        document.body.removeChild(link);
        await act(async () => finish(saved));
        await tick();
        expect(push()).toHaveBeenCalledTimes(pushes);
      });

      it.each([
        [{ ok: false, error: "Nope." }, "Nope."],
        [ran(), "We could not save this trade for review right now."],
      ])("shows why a save for review failed", async (response, message) => {
        await render({ reviewOffer: OFFER });
        await bothSides();
        await runCheck();
        run.mockResolvedValueOnce(response as never);
        await click(order());
        expect(spoken(byRole("alert"))).toBe(message);
        expect(push()).not.toHaveBeenCalled();
        expect(pageText()).toContain("Side A wins.");
      });
    });
  });
}
