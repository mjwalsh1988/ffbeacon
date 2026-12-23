import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DraftRoom } from "./draft-room";

const captured = vi.hoisted(() => ({
  room: null as null | Record<string, unknown>,
}));

// The room itself is stubbed: these tests are about the page's own nav and
// the props it hands the room.
vi.mock("@/app/tools/on-the-clock/on-the-clock-client", () => ({
  OnTheClockClient: (props: Record<string, unknown>) => {
    captured.room = props;
    return null;
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/leagues/55/draft",
  useSearchParams: () => new URLSearchParams(""),
}));

const finished = renderToStaticMarkup(
  createElement(DraftRoom, {
    backHref: "/leagues/55",
    league: { draftId: "d-1" },
    finished: true,
  } as unknown as ComponentProps<typeof DraftRoom>),
);
const html = renderToStaticMarkup(
  createElement(DraftRoom, {
    backHref: "/leagues/55?username=other",
    league: { draftId: "d-1" },
  } as unknown as ComponentProps<typeof DraftRoom>),
);

describe("DraftRoom", () => {
  it("names its nav apart from the room's view sheet", () => {
    expect(html).toContain('aria-label="Draft room views"');
  });

  it("names the draft trades view apart from the league's Trades job", () => {
    expect(html).toContain(">Draft trades</a>");
    expect(html).not.toContain(">Trades</a>");
  });

  it("names the draft trade builder apart from the league's Trade Builder job", () => {
    expect(html).toContain(">Draft trade builder</a>");
    expect(html).not.toContain(">Trade Builder</a>");
  });

  it("names the first view Draft results once the draft is over", () => {
    expect(finished).toContain(">Draft results</a>");
    expect(finished).not.toContain("Who to pick");
    expect(html).toContain(">Who to pick</a>");
  });

  it("hands the page's back link to the room", () => {
    expect(captured.room?.backHref).toBe("/leagues/55?username=other");
  });

  it("has no loading step of its own, so the room's loading card is the only one", () => {
    expect(html).not.toContain("Loading the draft room");
  });
});
