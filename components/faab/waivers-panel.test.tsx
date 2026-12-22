import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/waivers", () => ({
  loadWaiverFreeAgents: vi.fn(),
  priceWaiverBid: vi.fn(),
  findAlsoFreeLeagues: vi.fn(),
}));

import { WaiversPanel } from "./waivers-panel";
import { AlsoFreeAnswer, alsoFreeSentence } from "./also-free-answer";
import { WaiversFreeAgentTable } from "./waivers-free-agent-table";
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

describe("WaiversFreeAgentTable", () => {
  const base = list(false).players[0];
  const players = Array.from({ length: 12 }, (_, i) => ({
    ...base,
    slug: `p${i}`,
    name: `Player ${i + 1}`,
    sleeper_id: String(100 + i),
    overall_rank: 40 + i,
  }));

  function table(props: Partial<Parameters<typeof WaiversFreeAgentTable>[0]>) {
    return renderToStaticMarkup(
      createElement(WaiversFreeAgentTable, {
        players,
        headlines: {},
        failedId: null,
        alsoFree: {},
        pricing: false,
        onPrice: () => {},
        ...props,
      }),
    );
  }

  it("lists the first ten in the order given, one named button each", () => {
    const html = table({});
    expect(html.match(/<button/g)).toHaveLength(10);
    expect(html).toContain("Price a bid for Player 1<");
    expect(html).not.toContain("Player 11");
    expect(html.indexOf("Player 2<")).toBeLessThan(html.indexOf("Player 3<"));
    for (const heading of ["Player", "Position and team", "Rank", "Bid", "Also free in"]) {
      expect(html).toContain(`>${heading}</th>`);
    }
  });

  it("shows the headline unchanged and the answer only for the priced row", () => {
    const html = table({
      headlines: { "100": "Worth a small bid" },
      alsoFree: {
        "100": {
          status: "done",
          result: { ok: true, free: [{ sleeperLeagueId: "2", name: "Open League" }], checked: 2 },
        },
      },
    });
    expect(html).toContain(">Worth a small bid</p>");
    expect(html).toContain("Player 1 is also free in:");
    expect(html).toContain("<li>Open League</li>");
    expect(html.match(/Price a bid to check your other leagues/g)).toHaveLength(9);
  });

  it("says in words when there is no rank, team or Sleeper match", () => {
    const html = table({
      players: [{ ...base, team: null, sleeper_id: null, unranked: true }],
    });
    expect(html).toContain("RB, no team");
    expect(html).toContain("Not ranked");
    expect(html).toContain("No Sleeper match, so no bid");
    expect(html).not.toContain("<button");
  });

  it("keeps the buttons focusable while pricing", () => {
    const html = table({ pricing: true });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/\sdisabled=""/);
  });
});

describe("Also free in", () => {
  const SCOPE = "Only leagues FF Beacon has synced are checked.";

  it("always says which leagues are checked", () => {
    const none = alsoFreeSentence({ ok: true, free: [], checked: 3 }, "Some Runner");
    expect(none).toBe(
      `Some Runner is not free in any other league of yours that we hold. ${SCOPE}`,
    );
    const empty = alsoFreeSentence({ ok: true, free: [], checked: 0 }, "Some Runner");
    expect(empty).toContain("We hold no other league of yours this season");
    expect(empty).toContain(SCOPE);
  });

  it("shows a failure in words, not as an answer", () => {
    const html = renderToStaticMarkup(
      createElement(AlsoFreeAnswer, {
        state: { status: "done", result: { ok: false, error: "No luck." } },
        playerName: "Some Runner",
      }),
    );
    expect(html).toContain("No luck.");
    expect(html).not.toContain("not free");
  });
});
