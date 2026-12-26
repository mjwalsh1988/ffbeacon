import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WaiverBoard } from "@/lib/waiver-wire/types";
import { MethodRail } from "./board-rail";

function board(computedAt: string | null, rows: unknown[] = []): WaiverBoard {
  return {
    rows,
    rosterRatesComputedAt: computedAt,
    rosterRatesWindowDays: computedAt ? 21 : null,
    assumptions: { claimWeeks: null, claimAuctions: 0 },
  } as unknown as WaiverBoard;
}

const render = (b: WaiverBoard) => renderToStaticMarkup(<MethodRail board={b} />);

describe("the method rail's availability note", () => {
  it("gives the dynasty count of the leagues measured", () => {
    const html = render(
      board("2026-12-22T10:00:00Z", [
        { rosterRate: null },
        { rosterRate: { dynastyTotal: 180, total: 395 } },
      ]),
    );
    expect(html).toContain(
      "Those leagues are ones readers connected themselves, and 180 of the 395 are dynasty. They are not a random sample of Sleeper.",
    );
    expect(html).toContain("refreshed in the 21 days");
  });

  it("says nothing about a window when the rates were not read", () => {
    const html = render(board(null));
    expect(html).toContain(
      "Those leagues are ones readers connected themselves. They are not a random sample of Sleeper.",
    );
    expect(html).not.toContain("weeks old");
    expect(html).not.toContain("last rebuild");
  });
});
