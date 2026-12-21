import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import type { TradeProposal } from "@/lib/trade-impact/types";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { builderHref } from "./bits";
import { PartnersList } from "./partners-list";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const proposal: TradeProposal = { myRosterId: 1, theirRosterId: 2, incoming: [], outgoing: [] };

// The view's own source is the decision source; no link may carry it.
const view = {
  sleeperLeagueId: "123",
  rosterId: 1,
  header: { sourceSlug: "ffbeacon" },
  partners: [{ rosterId: 2, teamName: "Team Two", ownerHandle: null, statusLabel: "Contender", reason: "Fits." }],
} as unknown as BlueprintView;

function partnerHref(linkSource: string | null): string {
  const html = renderToStaticMarkup(<PartnersList view={view} linkUsername={null} linkSource={linkSource} />);
  return /href="([^"]*)"/.exec(html)![1].replaceAll("&amp;", "&");
}

describe("Blueprint links use the reader's own source", () => {
  it("builderHref has no source parameter when linkSource is null", () => {
    expect(builderHref("123", proposal, null, null)).not.toMatch(/source=/);
  });

  it("builderHref carries the reader's source", () => {
    const href = builderHref("123", proposal, null, "ktc");
    expect(href).toContain("source=ktc");
    expect(href).not.toContain("ffbeacon");
  });

  it("partner links have no source parameter when linkSource is null", () => {
    const href = partnerHref(null);
    expect(href).not.toMatch(/source=/);
    expect(href).not.toContain("ffbeacon");
  });

  it("partner links carry source=ktc and never the decision source", () => {
    const href = partnerHref("ktc");
    expect(href).toContain("source=ktc");
    expect(href).not.toContain("ffbeacon");
  });
});
