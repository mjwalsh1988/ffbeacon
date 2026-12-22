import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DraftRoom } from "./draft-room";

const captured = vi.hoisted(() => ({
  loading: null as null | (() => ReactNode),
  room: null as null | Record<string, unknown>,
}));

vi.mock("next/dynamic", () => ({
  default: (_load: unknown, options: { loading: () => ReactNode }) => {
    captured.loading = options.loading;
    return (props: Record<string, unknown>) => {
      captured.room = props;
      return null;
    };
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/leagues/55/draft",
  useSearchParams: () => new URLSearchParams(""),
}));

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

  it("hands the page's back link to the room", () => {
    expect(captured.room?.backHref).toBe("/leagues/55?username=other");
  });

  it("shows the loading text without announcing it", () => {
    const loading = renderToStaticMarkup(captured.loading!() as never);
    expect(loading).toContain("Loading the draft room.");
    expect(loading).not.toMatch(/role=|aria-live/);
  });
});
