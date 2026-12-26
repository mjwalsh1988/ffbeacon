/**
 * A player who is not playing is moved down his team's depth chart. The profile
 * keeps the order and shows his status, never the role that slot would give.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { depthChipForPlayer, loadDepthChart } from "@/lib/player-profile";
import { METRICS } from "@/lib/breakdown/metrics";
import { notPlayingWords } from "@/lib/injury-reserve";
import { DepthChartCard } from "./depth-chart-card";
import { PlayerHero } from "./player-hero";

function back(slug: string, order: number, injury: string | null) {
  return {
    slug,
    full_name: slug,
    first_name: null,
    last_name: null,
    external_ids: {},
    metadata: { sleeper: { depth_chart_order: order, injury_status: injury } },
  };
}

async function page(injury: string | null) {
  const rows = [
    back("one", 1, null),
    back("two", 2, null),
    back("three", 3, null),
    back("five", 5, injury),
  ];
  const query = { select: () => query, eq: () => query, in: async () => ({ data: rows, error: null }) };
  const player = {
    ...rows[3],
    position: "RB",
    team: "ATL",
    status: "active",
  } as never;
  const chart = await loadDepthChart({ from: () => query } as never, player);
  const chip = depthChipForPlayer(player);
  const card = renderToStaticMarkup(
    <DepthChartCard
      room={chart!.room}
      viewedRole={chart!.viewedRole}
      viewedStatus={chart!.viewedStatus}
      position="RB"
      playerName="five"
    />,
  );
  const hero = renderToStaticMarkup(
    <PlayerHero
      player={player}
      sleeperId={null}
      scoringLabel="PPR"
      finishes={[]}
      team={null}
      role={chip.role}
      roleStatus={chip.status}
    />,
  );
  return { chart: chart!, chip, card, hero };
}

/** The text inside the viewed player's row. */
function viewedRow(card: string): string {
  return card.split("<li").find((li) => li.includes("(this player)"))!;
}

describe("depth chart role of a player who is not playing", () => {
  it("never calls an unavailable starter listed 5th a Depth Piece", async () => {
    const { chart, chip, card, hero } = await page("Out");
    expect(chip).toEqual({ role: null, status: "Listed as out" });
    expect(chart.viewedStatus).toBe("Listed as out");
    // The section above the list, his row and the masthead. The healthy man
    // listed 3rd keeps his own label.
    const header = card.split("<ol")[0];
    expect(header + viewedRow(card) + hero).not.toContain("Depth Piece");
    expect(viewedRow(card)).toContain(">Out</span>");
    expect(header).toContain("Listed as out");
    expect(hero).toContain("Listed as out");
  });

  it("lets the longest status wrap in both chips", async () => {
    const { card, hero } = await page("PUP");
    for (const html of [card, hero]) {
      expect(html).toMatch(
        /whitespace-normal leading-tight">On the physically unable to perform list</,
      );
    }
  });

  it("keeps the order and every other row's role", async () => {
    const { chart } = await page("Out");
    expect(chart.room.map((e) => [e.slug, e.role])).toEqual([
      ["one", "Starter"],
      ["two", "Handcuff"],
      ["three", "Depth Piece"],
      ["five", null],
    ]);
  });

  it("still calls a healthy or Questionable 5th running back a Depth Piece", async () => {
    for (const injury of [null, "Questionable", "Doubtful", "Mystery"]) {
      const { chip, card, hero } = await page(injury);
      expect(chip).toEqual({ role: "Depth Piece", status: null });
      expect(viewedRow(card)).toContain("Depth Piece");
      expect(hero).toContain("Depth Piece");
    }
  });

  it("says the chart is the current one", async () => {
    const { card } = await page(null);
    expect(card).toContain("Where five sits in the RB room");
    expect(card).toContain("Current depth chart. The order changes while a player is out.");
  });

  it("has words for every status that means not playing", () => {
    expect(["Out", "IR", "PUP", "Sus", "NA", "DNR", "COV"].map(notPlayingWords)).toEqual([
      "Listed as out",
      "On injured reserve",
      "On the physically unable to perform list",
      "Suspended",
      "Not on the active roster",
      "Not on the active roster",
      "On the COVID list",
    ]);
  });

  it("shows the status in the comparison tool's Opportunity row", () => {
    const row = METRICS.find((m) => m.key === "opportunity")!;
    const side = (injuryStatus: string | null) =>
      ({ player: { depthRole: "Depth Piece", injuryStatus } }) as never;
    expect(row.display(side("IR"))).toBe("On injured reserve");
    expect(row.display(side(null))).toBe("Depth Piece");
  });
});
