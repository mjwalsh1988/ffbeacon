import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { RelayCardData } from "@/lib/relays/load";

vi.mock("next/link", () => ({ default: "a" }));

const { RelayCard } = await import("./relay-card");

const relay = (availability: string | null): RelayCardData => ({
  id: "r",
  slug: "a-report",
  kind: "injury",
  headline: "A report about one player.",
  facts: [],
  timeline: null,
  availability: availability as RelayCardData["availability"],
  season: "2026",
  week: 16,
  sourceHandle: "wire",
  sourceUrl: null,
  sourcePostedAt: "2026-12-24T21:49:00Z",
  followsRelayId: null,
  followsSlug: null,
  brief: null,
  category: null,
  tags: [],
  players: [],
  teams: [],
});

const html = (availability: string | null) => renderToStaticMarkup(createElement(RelayCard, { relay: relay(availability) }));

describe("the status badge on a Relay card", () => {
  it("shows a practice report with no week beside it", () => {
    expect(html("practice_dnp")).toContain(">Did not practice<");
    expect(html("practice_dnp")).not.toContain("Week");
  });

  it("shows a game status and its week as one string", () => {
    expect(html("out")).toContain(">Out, Week 16<");
  });

  it("keeps the week chip on a report with no badge", () => {
    for (const value of ["none", null, "a_word_from_later"]) {
      expect(html(value)).toContain(">Week 16<");
      expect(html(value)).not.toContain("a_word_from_later");
    }
  });
});
