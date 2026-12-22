/**
 * How the league trade builder behaves, written down so a replacement can be
 * held to it. Call describeLeagueBuilder from a test file that declares the
 * three mocks listed in ./league-builder-harness.
 */

import type { ComponentProps, ComponentType } from "react";
import { describe, expect, it } from "vitest";
import { decodeProposal, proposalHref } from "@/lib/trade-impact/proposal-url";
import type { BuildAsset, TradeProposal } from "@/lib/trade-impact/types";
import { nameOf, renderInteractive, textOf, type TestNode } from "./league-builder-harness";
import type { BuilderPick, BuilderPlayer, BuilderTeam, TradeBuilder } from "./trade-builder";

export type LeagueBuilderProps = ComponentProps<typeof TradeBuilder>;

const LEAGUE = "987654321";
const STALE = "No longer held by that team, so it is not counted in the total.";
const EMPTY_MESSAGE = "Add at least one player or pick to either side first.";
const CAP_REASON = "6 assets is the most one side can hold. Remove one to add another.";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function player(
  n: number,
  name: string,
  value: number,
  extra: Partial<BuilderPlayer> = {},
): BuilderPlayer {
  return {
    playerId: uuid(n),
    name,
    position: "WR",
    team: "BUF",
    value,
    projPoints: null,
    ...extra,
  };
}

function pick(
  season: number,
  round: number,
  originalRosterId: number,
  value: number,
  extra: Partial<BuilderPick> = {},
): BuilderPick {
  return {
    season,
    round,
    pickPosition: "early",
    originalRosterId,
    isOwnPick: false,
    originalOwnerHandle: `owner${originalRosterId}`,
    originalTeamName: `Team ${originalRosterId}`,
    positionEstimated: false,
    label: `${season} R${round} from ${originalRosterId}`,
    value,
    ...extra,
  };
}

const MINE: BuilderTeam = {
  rosterId: 1,
  teamName: "My Squad",
  ownerHandle: "me",
  players: [
    player(1, "Alpha One", 3000, { position: "QB", team: "KC", projPoints: 18.25 }),
    player(2, "Bravo Two", 1000),
    player(3, "Unpriced Defender", 0, { position: "LB", team: null, noValue: true }),
  ],
  picks: [pick(2028, 2, 1, 400), pick(2029, 5, 1, 0, { noValue: true })],
};

const THEIRS: BuilderTeam = {
  rosterId: 2,
  teamName: "Their Squad (@them)",
  ownerHandle: "them",
  players: [player(11, "Charlie Three", 4500), player(12, "Delta Four", 500)],
  picks: [pick(2027, 1, 3, 2000), pick(2027, 1, 4, 1500, { pickPosition: "late" })],
};

const DEEP: BuilderTeam = {
  rosterId: 3,
  teamName: "Deep Bench",
  ownerHandle: null,
  players: Array.from({ length: 9 }, (_, i) =>
    player(21 + i, `Depth ${i + 1}`, 900 - i * 100, i === 8 ? { position: "TE", team: "DAL" } : {}),
  ),
  picks: [],
};

const DYNASTY = [MINE, THEIRS, DEEP];
const REDRAFT = DYNASTY.map((team) => ({ ...team, picks: [] }));

/** Approved differences from TradeBuilder. Off means TradeBuilder's behavior. */
export type LeagueBuilderDifferences = {
  /** A full side's Add button stays focusable, with aria-disabled. */
  fullSideAddStaysFocusable?: boolean;
  /** The builder's live region is blank while the drawer is open. */
  onlyDrawerAnnouncesWhileOpen?: boolean;
  /** A side with nothing priced says so in its footer, not a total of 0. */
  namesUnpricedInTotals?: boolean;
};

export function describeLeagueBuilder(
  label: string,
  Component: ComponentType<LeagueBuilderProps>,
  {
    fullSideAddStaysFocusable = false,
    onlyDrawerAnnouncesWhileOpen = false,
    namesUnpricedInTotals = false,
  }: LeagueBuilderDifferences = {},
): void {
  function setup(overrides: Partial<LeagueBuilderProps> = {}) {
    const props: LeagueBuilderProps = {
      sleeperLeagueId: LEAGUE,
      linkUsername: "reader",
      linkSource: "ktc",
      myRosterId: 1,
      teams: DYNASTY,
      isDynasty: true,
      allowPicks: true,
      initialProposal: null,
      ...overrides,
    };
    const view = renderInteractive(<Component {...props} />);

    const buttons = (within?: TestNode) => view.all((n) => n.tag === "button", within);
    const button = (name: string, within?: TestNode) =>
      view.one((n) => n.tag === "button" && nameOf(n) === name, `button "${name}"`, within);
    const names = (within?: TestNode) => buttons(within).map(nameOf);
    const side = (heading: "You send" | "You receive") =>
      view.one(
        (n) =>
          n.tag === "section" &&
          // Named by its own heading, which skips any section wrapped around both.
          view.all(
            (h) =>
              h.tag === "h3" && h.props.id === n.props["aria-labelledby"] && textOf(h) === heading,
            n,
          ).length === 1,
        `section "${heading}"`,
      );
    const drawer = () => view.one((n) => n.props.role === "dialog", "drawer");
    const drawers = () => view.all((n) => n.props.role === "dialog");
    const statuses = (within?: TestNode) => view.all((n) => n.props.role === "status", within);
    /** The builder's own live region, which is outside the drawer. */
    const announcement = () => textOf(statuses()[0]);
    const select = () => view.one((n) => n.tag === "select", "select");
    const links = () => view.all((n) => n.tag === "a");
    const totals = () => view.all((n) => n.tag === "dt" || n.tag === "dd").map(textOf);
    const open = (heading: "You send" | "You receive", what: "Add player" | "Add draft pick") =>
      view.click(button(what, side(heading)));
    const press = (name: string) => view.click(button(name));
    const rows = () => view.all((n) => n.tag === "li", drawer()).map(textOf);

    return {
      view,
      button,
      names,
      side,
      drawer,
      drawers,
      statuses,
      announcement,
      select,
      links,
      totals,
      open,
      press,
      rows,
      text: () => textOf(view.root),
    };
  }

  const hrefFor = (proposal: TradeProposal) =>
    `${proposalHref(LEAGUE, proposal, { searchedUsername: "reader", source: "ktc" })}#trade-evaluation`;

  const asPlayer = (n: number): BuildAsset => ({ kind: "player", playerId: uuid(n) });

  describe(`${label}: league builder characterization`, () => {
    describe("empty builder", () => {
      it("shows the two sides, level totals and a silent status region", () => {
        const t = setup();
        expect(t.text()).toContain("Build a trade");
        expect(t.text()).toContain("Put anything on either side. Graded the same as a suggestion.");
        expect(textOf(t.side("You send"))).toContain("My Squad");
        expect(textOf(t.side("You send"))).toContain("Nothing here yet.");
        expect(textOf(t.side("You receive"))).toContain("Total value 0");
        expect(t.totals()).toEqual(["You receive", "0", "You send", "0", "Value gap, level", "0"]);
        expect(t.statuses()).toHaveLength(1);
        expect(t.statuses()[0].props["aria-live"]).toBe("polite");
        expect(t.announcement()).toBe("");
        expect(t.drawers()).toHaveLength(0);
      });

      it("disables Evaluate trade and says why", () => {
        const t = setup();
        const evaluate = t.button("Evaluate trade");
        expect(evaluate.props.disabled).toBe(true);
        const note = t.view.one((n) => n.tag === "p" && textOf(n) === EMPTY_MESSAGE, "note");
        expect(evaluate.props["aria-describedby"]).toBe(note.props.id);
        expect(t.links()).toHaveLength(0);
      });

      it.each([
        ["the reader's team is missing", { myRosterId: 99 }],
        ["there is no other team", { teams: [MINE] }],
      ])("says there is nothing to build with when %s", (_, overrides) => {
        const t = setup(overrides);
        expect(t.text()).toContain("Nothing to build with");
        expect(t.text()).toContain(
          "We could not read the rosters in this league, so there is nothing to put on either side of a deal. See the Overview tab.",
        );
        expect(t.names()).toEqual([]);
      });
    });

    describe("Trading with", () => {
      it("is a labeled select of the other teams, the first chosen", () => {
        const t = setup();
        const field = t.select();
        const fieldLabel = t.view.one((n) => n.tag === "label", "label");
        expect(textOf(fieldLabel)).toBe("Trading with");
        expect(fieldLabel.props.htmlFor).toBe(field.props.id);
        expect(field.props.value).toBe(2);
        expect(t.view.all((n) => n.tag === "option").map(textOf)).toEqual([
          "Their Squad (@them)",
          "Deep Bench",
        ]);
      });

      it("clears what you receive, keeps what you send, and announces it", () => {
        const t = setup({
          initialProposal: {
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [asPlayer(11)],
            outgoing: [asPlayer(2)],
          },
        });
        t.view.change(t.select(), "3");
        expect(t.select().props.value).toBe(3);
        expect(textOf(t.side("You receive"))).toContain("Nothing here yet.");
        expect(textOf(t.side("You send"))).toContain("Bravo Two");
        expect(t.announcement()).toBe(
          "Trading with Deep Bench. What you receive has been cleared. You receive 0 in value and send 1,000. You are down 1,000.",
        );
        expect(t.links()[0].props.href).toBe(
          hrefFor({ myRosterId: 1, theirRosterId: 3, incoming: [], outgoing: [asPlayer(2)] }),
        );
      });
    });

    describe("add buttons", () => {
      it("offers player and pick on both sides in dynasty", () => {
        const t = setup();
        for (const heading of ["You send", "You receive"] as const) {
          expect(t.names(t.side(heading))).toEqual(["Add player", "Add draft pick"]);
        }
      });

      it.each([
        ["the league is redraft", { isDynasty: false, allowPicks: false, teams: REDRAFT }],
        ["the league is not dynasty", { isDynasty: false }],
        ["picks are not allowed", { allowPicks: false }],
      ])("has no pick button when %s", (_, overrides) => {
        const t = setup(overrides);
        expect(t.names(t.side("You send"))).toEqual(["Add player"]);
        expect(t.names(t.side("You receive"))).toEqual(["Add player"]);
      });

      it("has no pick button on the side of a team that holds none", () => {
        const t = setup();
        t.view.change(t.select(), "3");
        expect(t.names(t.side("You receive"))).toEqual(["Add player"]);
        expect(t.names(t.side("You send"))).toEqual(["Add player", "Add draft pick"]);
      });
    });

    describe("drawer", () => {
      it("lists the roster by value with one Add button per row", () => {
        const t = setup();
        t.open("You send", "Add player");
        expect(t.drawer().props["aria-label"]).toBe("Add a player");
        expect(t.drawer().props["data-subtitle"]).toBe("My Squad, to what you send");
        expect(t.names(t.drawer())).toEqual([
          "Close panel",
          "Add Alpha One to what you send",
          "Add Bravo Two to what you send",
          "Add Unpriced Defender to what you send",
        ]);
        expect(t.rows()).toEqual([
          "Alpha OneQB, KC. 3,000, 18.3 pts/wkAdd",
          "Bravo TwoWR, BUF. 1,000Add",
          "Unpriced DefenderLB. No market valueAdd",
        ]);
      });

      it("stays open, flips the row to Remove and announces each change", () => {
        const t = setup();
        t.open("You receive", "Add player");
        expect(t.drawer().props["data-subtitle"]).toBe(
          "Their Squad (@them), to what you receive",
        );
        t.press("Add Charlie Three to what you receive");
        expect(t.drawers()).toHaveLength(1);
        expect(t.names(t.drawer())).toContain("Remove Charlie Three from what you receive");
        expect(textOf(t.statuses(t.drawer())[0])).toBe(
          "Charlie Three added to what you receive.",
        );
        const addedSentence =
          "Charlie Three added to what you receive. You receive 4,500 in value and send 0. You are up 4,500.";
        if (onlyDrawerAnnouncesWhileOpen) {
          expect(t.announcement()).toBe("");
          t.press("Close panel");
          expect(t.announcement()).toBe(addedSentence);
          t.open("You receive", "Add player");
        } else {
          expect(t.announcement()).toBe(addedSentence);
        }

        t.view.click(t.button("Remove Charlie Three from what you receive", t.drawer()));
        expect(t.drawers()).toHaveLength(1);
        expect(t.names(t.drawer())).toContain("Add Charlie Three to what you receive");
        expect(textOf(t.statuses(t.drawer())[0])).toBe(
          "Charlie Three removed from what you receive.",
        );
        if (onlyDrawerAnnouncesWhileOpen) {
          expect(t.announcement()).toBe("");
          t.press("Close panel");
        }
        expect(t.announcement()).toBe(
          "Charlie Three removed from what you receive. You receive 0 in value and send 0. The two sides are level.",
        );
      });

      it("closes, and opens again with an empty announcement", () => {
        const t = setup();
        t.open("You send", "Add player");
        t.press("Add Bravo Two to what you send");
        t.press("Close panel");
        expect(t.drawers()).toHaveLength(0);
        t.open("You send", "Add player");
        expect(textOf(t.statuses(t.drawer())[0])).toBe("");
        expect(t.names(t.drawer())).toContain("Remove Bravo Two from what you send");
      });

      it("has no filter at eight rows or fewer", () => {
        const t = setup();
        t.open("You send", "Add player");
        expect(t.view.all((n) => n.tag === "input")).toHaveLength(0);
      });

      it("filters a longer roster by name, position or team", () => {
        const t = setup();
        t.view.change(t.select(), "3");
        t.open("You receive", "Add player");
        const input = () => t.view.one((n) => n.tag === "input", "filter");
        const filterStatus = () => textOf(t.statuses(t.drawer())[1]);
        expect(textOf(t.view.one((n) => n.tag === "label" && n.props.htmlFor === input().props.id, "label"))).toBe(
          "Filter players",
        );
        expect(input().props.placeholder).toBe("Name, position, or team");
        expect(filterStatus()).toBe("9 players to choose from.");

        t.view.change(input(), "dal");
        expect(t.rows()).toEqual(["Depth 9TE, DAL. 100Add"]);
        expect(filterStatus()).toBe("1 player match dal.");

        t.view.change(input(), "te");
        expect(t.rows()).toHaveLength(1);

        t.view.change(input(), "nobody");
        expect(t.rows()).toEqual([]);
        expect(textOf(t.drawer())).toContain("Nothing on this roster matches that.");
      });

      it("says so when there is nobody to offer", () => {
        const t = setup({ teams: [MINE, { ...THEIRS, players: [] }] });
        t.open("You receive", "Add player");
        expect(textOf(t.drawer())).toContain(
          "We hold no values for that roster, so there is nobody to offer.",
        );
      });

      it("lists picks by season and round with the pick footnote", () => {
        const t = setup();
        t.open("You send", "Add draft pick");
        expect(t.drawer().props["aria-label"]).toBe("Add a draft pick");
        expect(t.names(t.drawer()).slice(1)).toEqual([
          "Add 2028 R2 from 1 to what you send",
          "Add 2029 R5 from 1 to what you send",
        ]);
        expect(t.rows()[0]).toContain("400");
        expect(t.rows()[1]).toContain("No market value");
        expect(textOf(t.drawer())).toContain(
          "Early, Mid and Late come from where the pick's original owner is projected to finish",
        );
      });
    });

    describe("rows, totals and value gap", () => {
      it("shows a player's figures, names the remove button, and totals the sides", () => {
        const t = setup();
        t.open("You send", "Add player");
        t.press("Add Alpha One to what you send");
        t.press("Close panel");
        t.open("You receive", "Add player");
        t.press("Add Delta Four to what you receive");
        t.press("Close panel");

        expect(textOf(t.side("You send"))).toContain("Alpha OneQB, KC. value 3,000, 18.3 pts/wk");
        expect(textOf(t.side("You send"))).toContain("Total value 3,000");
        expect(textOf(t.side("You receive"))).toContain("Delta FourWR, BUF. value 500");
        expect(t.names(t.side("You send"))).toContain("Remove Alpha One from what you send");
        expect(t.names(t.side("You receive"))).toContain("Remove Delta Four from what you receive");
        expect(t.totals()).toEqual([
          "You receive",
          "500",
          "You send",
          "3,000",
          "Value gap, they gain",
          "2,500",
        ]);
        expect(t.announcement()).toBe(
          "Delta Four added to what you receive. You receive 500 in value and send 3,000. You are down 2,500.",
        );

        t.press("Remove Alpha One from what you send");
        expect(t.totals().slice(4)).toEqual(["Value gap, you gain", "500"]);
        expect(t.announcement()).toBe(
          "Alpha One removed from what you send. You receive 500 in value and send 0. You are up 500.",
        );
      });

      it("reads No market value for an unpriced player and picks", () => {
        const t = setup({
          initialProposal: {
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [],
            outgoing: [
              asPlayer(3),
              { kind: "pick", season: 2029, round: 5, pickPosition: "early", originalRosterId: 1 },
            ],
          },
        });
        const send = textOf(t.side("You send"));
        expect(send).toContain("Unpriced DefenderLB. No market value");
        expect(send).toContain("Draft pick, No market value");
        expect(send).toContain(
          namesUnpricedInTotals ? "Total value: No market value" : "Total value 0",
        );
        expect(t.totals().slice(4)).toEqual(
          namesUnpricedInTotals ? ["Value gap", "Not compared"] : ["Value gap, level", "0"],
        );
      });

      it("shows a stale player and a stale pick as rows left out of the total", () => {
        const t = setup({
          initialProposal: {
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [
              asPlayer(99),
              { kind: "pick", season: 2027, round: 1, pickPosition: "early", originalRosterId: 9 },
              asPlayer(12),
            ],
            outgoing: [],
          },
        });
        const receive = textOf(t.side("You receive"));
        expect(receive).toContain(`A player in this link${STALE}`);
        expect(receive).toContain(`The 2027 round 1 pick${STALE}`);
        expect(receive).toContain("Total value 500");
        const removers = t.names(t.side("You receive"));
        expect(
          removers.filter((n) => n === "Remove this asset from what you receive"),
        ).toHaveLength(2);

        t.view.click(
          t.view.all(
            (n) => nameOf(n) === "Remove this asset from what you receive" && n.tag === "button",
          )[0],
        );
        expect(textOf(t.side("You receive"))).not.toContain("A player in this link");
        expect(t.announcement()).toBe(
          "This asset removed from what you receive. You receive 500 in value and send 0. You are up 500.",
        );
      });
    });

    describe("rules", () => {
      const six = [21, 22, 23, 24, 25, 26].map(asPlayer);
      const full: TradeProposal = {
        myRosterId: 1,
        theirRosterId: 3,
        incoming: six,
        outgoing: [],
      };

      it("stops a side at six and says why", () => {
        const t = setup({ initialProposal: full });
        if (fullSideAddStaysFocusable) {
          const add = t.button("Add player", t.side("You receive"));
          expect(add.props.disabled).toBeUndefined();
          expect(add.props["aria-disabled"]).toBe(true);
          const why = t.view.one((n) => n.tag === "p" && textOf(n) === CAP_REASON, "reason");
          expect(add.props["aria-describedby"]).toBe(why.props.id);
          t.view.click(add);
          expect(t.drawers()).toHaveLength(0);
          const open = t.button("Add player", t.side("You send"));
          expect(open.props["aria-disabled"]).toBeUndefined();
          expect(open.props["aria-describedby"]).toBeUndefined();
        } else {
          const add = t.button(`Add player. ${CAP_REASON}`, t.side("You receive"));
          expect(add.props.disabled).toBe(true);
          expect(textOf(t.side("You receive"))).toContain(CAP_REASON);
          expect(t.button("Add player", t.side("You send")).props.disabled).toBe(false);
        }
      });

      it("disables Add in an open full drawer and leaves Remove working", () => {
        const t = setup({ initialProposal: { ...full, incoming: six.slice(0, 5) } });
        t.open("You receive", "Add player");
        t.press("Add Depth 6 to what you receive");
        expect(textOf(t.drawer())).toContain(
          "That side already holds 6 assets, which is the most one side can carry. Remove one below to add another.",
        );
        const blocked = t.button(
          "Add Depth 7 to what you receive. That side is full, so remove something first.",
        );
        expect(blocked.props.disabled).toBe(true);
        t.view.click(t.button("Remove Depth 1 from what you receive", t.drawer()));
        expect(t.button("Add Depth 7 to what you receive").props.disabled).toBe(false);
      });

      it("holds an asset once, so an added row only offers Remove", () => {
        const t = setup();
        t.open("You send", "Add player");
        t.press("Add Bravo Two to what you send");
        expect(t.names(t.drawer())).not.toContain("Add Bravo Two to what you send");
        expect(t.view.all((n) => n.tag === "li", t.side("You send"))).toHaveLength(1);
      });

      it("will not put an asset already on one side onto the other", () => {
        const shared = player(2, "Bravo Two", 1000);
        const t = setup({ teams: [MINE, { ...THEIRS, players: [shared] }] });
        t.open("You send", "Add player");
        t.press("Add Bravo Two to what you send");
        t.press("Close panel");
        t.open("You receive", "Add player");
        t.press("Add Bravo Two to what you receive");
        expect(textOf(t.side("You receive"))).toContain("Nothing here yet.");
        // Today the drawer says "added" even though the builder refused it.
        expect(textOf(t.statuses(t.drawer())[0])).toBe("Bravo Two added to what you receive.");
        if (onlyDrawerAnnouncesWhileOpen) t.press("Close panel");
        expect(t.announcement()).toContain("added to what you send");
      });

      it("treats two picks of one season and round as two assets by original owner", () => {
        const t = setup();
        t.open("You receive", "Add draft pick");
        t.press("Add 2027 R1 from 4 to what you receive");
        expect(t.names(t.drawer())).toContain("Add 2027 R1 from 3 to what you receive");
        expect(t.totals()[1]).toBe("1,500");
        t.press("Add 2027 R1 from 3 to what you receive");
        expect(t.totals()[1]).toBe("3,500");
        expect(textOf(t.side("You receive"))).toContain("Draft pick, value 1,500");
        expect(t.names(t.side("You receive"))).toContain("Remove 2027 R1 from 4 from what you receive");
        expect(t.links()[0].props.href).toBe(
          hrefFor({
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [
              { kind: "pick", season: 2027, round: 1, pickPosition: "late", originalRosterId: 4 },
              { kind: "pick", season: 2027, round: 1, pickPosition: "early", originalRosterId: 3 },
            ],
            outgoing: [],
          }),
        );
      });

      it("matches a pick whatever slot the address carries", () => {
        const t = setup({
          initialProposal: {
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [
              { kind: "pick", season: 2027, round: 1, pickPosition: "mid", originalRosterId: 4 },
            ],
            outgoing: [],
          },
        });
        expect(t.totals()[1]).toBe("1,500");
        t.open("You receive", "Add draft pick");
        expect(t.names(t.drawer())).toContain("Remove 2027 R1 from 4 from what you receive");
      });

      it("resolves an old pick with no original owner to the first one, and removes it", () => {
        const t = setup({
          initialProposal: {
            myRosterId: 1,
            theirRosterId: 2,
            incoming: [{ kind: "pick", season: 2027, round: 1, pickPosition: "early" }],
            outgoing: [],
          },
        });
        expect(t.totals()[1]).toBe("2,000");
        t.open("You receive", "Add draft pick");
        t.view.click(t.button("Remove 2027 R1 from 3 from what you receive", t.drawer()));
        expect(textOf(t.side("You receive"))).toContain("Nothing here yet.");
      });
    });

    describe("Evaluate trade", () => {
      it("is a link to the proposal address, parameters in order", () => {
        const t = setup();
        t.open("You receive", "Add player");
        t.press("Add Charlie Three to what you receive");
        t.press("Close panel");
        t.open("You send", "Add player");
        t.press("Add Alpha One to what you send");
        t.press("Close panel");

        const [link] = t.links();
        expect(t.links()).toHaveLength(1);
        expect(nameOf(link)).toBe("Evaluate trade");
        expect(link.props.href).toBe(
          hrefFor({ myRosterId: 1, theirRosterId: 2, incoming: [asPlayer(11)], outgoing: [asPlayer(1)] }),
        );
        expect(link.props.href).toBe(
          `/leagues/${LEAGUE}/trade-ideas?mode=build&with=2&in=${uuid(11)}&out=${uuid(1)}&roster=1&username=reader&source=ktc#trade-evaluation`,
        );
        expect(t.text()).toContain(
          "The review appears below, at its own address, so you can send it to whoever you are trading with.",
        );
        expect(t.text()).not.toContain(EMPTY_MESSAGE);
        expect(t.names()).not.toContain("Evaluate trade");
      });

      it("leaves out username and source when there are none", () => {
        const t = setup({ linkUsername: null, linkSource: null });
        t.open("You send", "Add player");
        t.press("Add Bravo Two to what you send");
        expect(t.links()[0].props.href).toBe(
          `/leagues/${LEAGUE}/trade-ideas?mode=build&with=2&out=${uuid(2)}&roster=1#trade-evaluation`,
        );
      });

      it("goes back to the disabled button when the last asset is removed", () => {
        const t = setup();
        t.open("You send", "Add player");
        t.press("Add Bravo Two to what you send");
        t.view.click(t.button("Remove Bravo Two from what you send", t.drawer()));
        expect(t.links()).toHaveLength(0);
        expect(t.button("Evaluate trade").props.disabled).toBe(true);
      });
    });

    describe("restoring from the address", () => {
      it("rebuilds both sides from with, in and out", () => {
        const params = {
          with: "2",
          in: `${uuid(11)}_2027-1-late-4`,
          out: `${uuid(2)}_2028-2-early-1`,
        };
        const { proposal } = decodeProposal(params, 1);
        const t = setup({ initialProposal: proposal });
        expect(t.select().props.value).toBe(2);
        expect(t.names(t.side("You receive"))).toContain("Remove Charlie Three from what you receive");
        expect(t.names(t.side("You receive"))).toContain("Remove 2027 R1 from 4 from what you receive");
        expect(t.names(t.side("You send"))).toContain("Remove Bravo Two from what you send");
        expect(t.names(t.side("You send"))).toContain("Remove 2028 R2 from 1 from what you send");
        expect(t.totals()).toEqual([
          "You receive",
          "6,000",
          "You send",
          "1,400",
          "Value gap, you gain",
          "4,600",
        ]);
        expect(t.announcement()).toBe("");
        expect(t.links()[0].props.href).toContain(`mode=build&with=2&in=${params.in}&out=${params.out}`);
      });

      it("selects the counterparty the address names", () => {
        const { proposal } = decodeProposal({ with: "3", in: uuid(21) }, 1);
        const t = setup({ initialProposal: proposal });
        expect(t.select().props.value).toBe(3);
        expect(textOf(t.side("You receive"))).toContain("Depth 1");
      });
    });
  });
}
