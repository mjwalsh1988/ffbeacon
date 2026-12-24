import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/game-plan-choices", () => ({ saveGamePlanChoice: vi.fn() }));

import { EMPTY_CHOICES, type GamePlanChoices } from "@/lib/league-blueprint/choices";
import type { ChoiceOptions } from "@/lib/league-blueprint/choices-store";
import { ChoiceControls } from "./choice-controls";
import { ChoicesNotice } from "./choices-notice";
import { ChoicesPanel } from "./choices-panel";
import { PassDeal } from "./pass-deal";

const options: ChoiceOptions = {
  isDynasty: true,
  players: [
    { id: "a", label: "Justin Jefferson (WR, MIN)", rosterId: 1, teamName: "Mine" },
    { id: "b", label: "Bo Nix (QB, DEN)", rosterId: 2, teamName: "Two" },
  ],
  picks: [{ key: "pick:2027:1:1", label: "2027 R1 (own pick)" }],
  teams: [{ rosterId: 2, label: "Two" }],
  positions: ["QB", "TE"],
};
const panel = (choices: GamePlanChoices, passes = 0, headingLevel: 2 | 3 = 2) =>
  renderToStaticMarkup(
    <ChoicesPanel
      place="game-plan"
      headingLevel={headingLevel}
      sleeperLeagueId="123"
      rosterId={1}
      initial={{ choices, passes }}
      options={options}
      leftoverNames={{}}
      modelRead="Contender"
    />,
  );
const controls = (choices: GamePlanChoices, over: Partial<ChoiceOptions> = {}) =>
  renderToStaticMarkup(
    <ChoiceControls place="game-plan" choices={choices} options={{ ...options, ...over }} rosterId={1} modelRead="Contender" errors={{}} onChange={() => {}} onSay={() => {}} />,
  );

describe("ChoicesPanel", () => {
  it("says the choices are saved once for both places, and shows none set", () => {
    const html = panel(EMPTY_CHOICES);
    expect(html).toContain('id="my-choices"');
    expect(html).toContain("your Game Plan and Trade Ideas. A change here changes both.");
    expect(html).toContain("Nothing is set");
    expect(html).not.toContain("Reset everything");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/role="status"/);
  });

  it("lists every choice with a remove button named for it", () => {
    const html = panel({ ...EMPTY_CHOICES, neverTradePlayerIds: ["a"], neverTradeWithRosterIds: [2], direction: "rebuild", wantPositions: ["TE"] }, 2);
    expect(html).toContain('aria-label="Remove Justin Jefferson (WR, MIN) from players I will not trade"');
    expect(html).toContain('aria-label="Remove Two from teams I will not trade with"');
    expect(html).toContain("I am rebuilding");
    expect(html).toContain("Remove all 2 passes and show those trade ideas again");
    expect(html).toContain("Reset everything");
  });

  it("keeps the heading order of the page it is on", () => {
    const kept = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a"] };
    expect(panel(kept).match(/<h\d/g)).toEqual(["<h2", "<h3", "<h4"]);
    expect(panel(kept, 0, 3).match(/<h\d/g)).toEqual(["<h3", "<h4", "<h5"]);
  });
});

describe("ChoiceControls", () => {
  it("offers a direction in dynasty only, beside FF Beacon's own read", () => {
    expect(controls(EMPTY_CHOICES)).toContain("Use FF Beacon&#x27;s read, which is Contender");
    expect(controls(EMPTY_CHOICES, { isDynasty: false })).not.toContain("My direction");
  });

  it("offers own players for one list and everybody else's for the other", () => {
    const [keep, avoid] = controls(EMPTY_CHOICES).split("Players I do not want");
    expect(keep).toContain("Justin Jefferson");
    expect(keep).not.toContain("Bo Nix");
    expect(avoid).not.toContain(">Justin Jefferson");
  });

  it("checks the boxes that are saved", () => {
    expect(controls({ ...EMPTY_CHOICES, neverTradeWithRosterIds: [2], wantPositions: ["TE"], direction: "compete" }).match(/checked=""/g)).toHaveLength(3);
  });

  it("counts draft picks as picks", () => {
    expect(controls(EMPTY_CHOICES)).toContain("2 players and picks in the list.");
    expect(controls(EMPTY_CHOICES, { isDynasty: false, picks: [] })).toContain("1 player in the list.");
  });

  it("replaces a full list's picker with a sentence", () => {
    const html = controls({ ...EMPTY_CHOICES, neverTradePlayerIds: Array.from({ length: 25 }, (_, i) => `p${i}`) });
    expect(html).toContain("holds 25, and it is full");
    expect(html).not.toContain("Find a player or pick you will not trade");
  });
});

describe("a panel with something it could not read", () => {
  const partial = (initial: null | { choices: GamePlanChoices; passes: number }) =>
    renderToStaticMarkup(
      <ChoicesPanel place="game-plan" headingLevel={2} sleeperLeagueId="123" rosterId={1} initial={initial} options={null} leftoverNames={{}} modelRead={null} />,
    );
  it("says which, under the heading both pages link to", () => {
    expect(partial(null)).toContain("could not be read just now. Nothing was changed.");
    expect(partial({ choices: EMPTY_CHOICES, passes: 0 })).toContain("Your choices are saved, but the lists to change them could not be loaded.");
    expect(partial(null)).toContain('id="my-choices"');
    expect(partial(null)).not.toContain("<button");
  });
});

describe("ChoicesNotice", () => {
  const notice = (state: Parameters<typeof ChoicesNotice>[0]["state"], standardHref: string | null = "/std") =>
    renderToStaticMarkup(<ChoicesNotice state={state} noun="plan" standardHref={standardHref} customHref="/mine" />);

  it("names what is in effect, with the panel and the standard plan one link away", () => {
    const html = notice({ kind: "applied", summary: "In effect: 1 team left out." });
    expect(html).toContain("Customized by you.");
    expect(html).toContain("1 team left out");
    expect(html).toContain('href="#my-choices"');
    expect(html).toContain('href="/std"');
    expect(notice({ kind: "applied", summary: "x" }, null)).not.toContain("See the standard");
  });

  it("says when choices are not in what is shown", () => {
    expect(notice({ kind: "standard" })).toContain('href="/mine"');
    const unused = notice({ kind: "unused", note: "Your saved direction is not used here." });
    expect(unused).toContain("Your saved direction is not used here.");
    expect(unused).not.toContain("Customized by you");
    expect(notice({ kind: "applied", summary: "In effect: 1 team left out.", note: "Not this one." })).toContain(
      "In effect: 1 team left out. Not this one.",
    );
    for (const reason of ["rate-limited", "failed", "unreadable"] as const) {
      const html = notice({ kind: "unavailable", reason });
      expect(html).toContain("standard plan");
      expect(html).not.toContain("Customized by you");
      expect(html).toMatch(/<a href="\/mine"[^>]*>Try again/);
    }
  });
});

describe("PassDeal", () => {
  const pass = (dealKey: string | null) =>
    renderToStaticMarkup(
      <PassDeal sleeperLeagueId="123" rosterId={1} dealKey={dealKey} headline="Deal" shape="pivot" teamName="Two" headingId="h" />,
    );
  it("has a button only when there is a deal, and always somewhere to answer", () => {
    expect(pass("k")).toContain("Not interested, show me another");
    expect(pass(null)).not.toContain("<button");
    expect(pass(null)).toContain('role="status"');
  });
});
