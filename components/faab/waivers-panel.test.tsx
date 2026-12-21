import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/waivers", () => ({
  loadWaiverFreeAgents: vi.fn(),
  priceWaiverBid: vi.fn(),
}));

import { WaiversPanel } from "./waivers-panel";
import { WaiversFreeAgentField, type WaiversFreeAgentList } from "./waivers-free-agent-field";
import { waiverBidRequest, waiverFreeAgentRequest } from "@/lib/league-waivers/requests";

const CLOSEST =
  "This league uses scoring that KeepTradeCut does not publish values for. Player values here use the closest match, Redraft 1QB PPR.";

function list(closestMatch: boolean | null): WaiversFreeAgentList {
  return {
    players: [
      {
        slug: "a",
        player_id: "p1",
        name: "Some Runner",
        position: "RB",
        team: "NYJ",
        sleeper_id: "4046",
        overall_rank: 40,
        position_rank: 12,
        value: 2000,
      },
    ],
    rostered: 210,
    positions: ["QB", "RB", "WR", "TE"],
    valueBoard:
      closestMatch === null
        ? null
        : { formatDisplay: "Redraft 1QB PPR", sourceDisplay: "KeepTradeCut", closestMatch },
  };
}

function field(props: Partial<Parameters<typeof WaiversFreeAgentField>[0]>) {
  return renderToStaticMarkup(
    createElement(WaiversFreeAgentField, {
      loading: false,
      error: null,
      list: null,
      query: "",
      onQueryChange: () => {},
      selected: null,
      onSelect: () => {},
      formatName: "Redraft 1QB PPR",
      ...props,
    }),
  );
}

describe("WaiversPanel", () => {
  it("opens on the loading line, with one polite region and no result", () => {
    const html = renderToStaticMarkup(
      createElement(WaiversPanel, {
        sleeperLeagueId: "123",
        formatSlug: "redraft-1qb-ppr",
        formatName: "Redraft 1QB PPR",
        sourceSlug: "ffbeacon",
        leagueModeNotice: "Notice",
      }),
    );
    expect(html).toContain("Checking who is available.");
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(html).not.toContain("Price this bid");
  });
});

describe("the Price this bid button", () => {
  const source = readFileSync(join(process.cwd(), "components", "faab", "waivers-panel.tsx"), "utf8");

  it("stays focusable: aria-disabled, described by the help sentence, never disabled", () => {
    expect(source).toContain("aria-disabled={pricing || !player?.sleeper_id}");
    expect(source).toContain("aria-describedby={player?.sleeper_id ? undefined : `${ids}-price-help`}");
    expect(source).toContain("Pick a free agent first.");
    expect(source).not.toMatch(/\sdisabled=\{/);
  });

  it("does nothing when clicked before a pick or while pricing", () => {
    expect(source).toContain("if (pricing || !player?.sleeper_id) return;");
  });
});

describe("WaiversFreeAgentField", () => {
  it("shows the count line the calculator shows", () => {
    const html = field({ list: list(false) });
    expect(html).toContain("1 free agents, in the positions this league starts (QB, RB, WR, TE). 210 ranked players are already owned.");
    expect(html).toContain("Free agent you are bidding on");
  });

  it("says when the values come from a closest match", () => {
    expect(field({ list: list(true) })).toContain(CLOSEST);
  });

  it("says nothing for an exact match or a league with no board", () => {
    expect(field({ list: list(false) })).not.toContain("closest match");
    expect(field({ list: list(null) })).not.toContain("closest match");
  });

  it("shows an error as an alert", () => {
    expect(field({ error: "Slow down a moment and try that again." })).toContain(
      '<p role="alert" class="text-sm text-signal-danger">Slow down a moment and try that again.</p>',
    );
  });
});

describe("the calculator's league panel", () => {
  it("renders the closest-match sentence beside its free agent count line", () => {
    const source = readFileSync(join(process.cwd(), "app", "tools", "faab", "league-panel.tsx"), "utf8");
    const countLine = source.indexOf("free agents, in the positions this league starts");
    const note = source.indexOf("<ClosestMatchNote board={valueBoard} />");
    expect(countLine).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(countLine);
    expect(source).toContain("setValueBoard(result.valueBoard);");
  });
});

describe("one source for the masthead, the list and the bid", () => {
  it("sends the same source slug with both requests and no roster id", () => {
    const ctx = { sleeperLeagueId: "123", formatSlug: "redraft-1qb-ppr", sourceSlug: "fantasycalc" };
    const agents = waiverFreeAgentRequest(ctx);
    const bid = waiverBidRequest(ctx, "4046");
    expect(agents.sourceSlug).toBe("fantasycalc");
    expect(bid.sourceSlug).toBe(agents.sourceSlug);
    expect(bid).not.toHaveProperty("sleeperRosterId");
  });

  it("the page hands FF Beacon's source slug to the masthead's context and the panel", () => {
    const source = readFileSync(
      join(process.cwd(), "app", "leagues", "[league_id]", "waivers", "page.tsx"),
      "utf8",
    );
    expect(source).toContain("const sourceSlug = FFBEACON_SOURCE_SLUG;");
    expect(source).toContain("resolveLeagueContext(adminClient, sleeperLeague, sourceSlug)");
    expect(source).toContain("sourceSlug={sourceSlug}");
    // Declared once; the reader's own source is never handed on.
    expect(source.match(/const sourceSlug\b/g)?.length).toBe(1);
    expect(source).not.toContain("sourceSlug={resolvedSource.slug}");
  });
});
