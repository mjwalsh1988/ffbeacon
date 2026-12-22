import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ActivityCard } from "./activity-card";

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});

const card = (title: string) =>
  ({
    id: title,
    accent: "cyan",
    icon: "waiver",
    eyebrow: "Waiver claim",
    title,
    line: null,
    weekLabel: null,
    timeRelative: null,
    timeLabel: "Dec 22",
    timeNote: null,
    occurredAtIso: "2026-12-22T12:00:00.000Z",
    chips: [],
    columns: [],
    moves: [],
    changes: [],
    stats: [],
    footnote: null,
    href: "/leagues/123/transactions",
    hrefLabel: "Open in transactions",
  }) as unknown as ComponentProps<typeof ActivityCard>["card"];

describe("ActivityCard link name", () => {
  it("finishes the shared link words with the card's own title", () => {
    const markup = renderToStaticMarkup(
      createElement(ActivityCard, { card: card("Alice FC added Josh Allen") }),
    );
    expect(markup).toContain(
      '<span>Open in transactions<span class="sr-only">: Alice FC added Josh Allen</span></span>',
    );
  });
});

describe("ActivityCard link size", () => {
  it("stays 44 px tall at every width", () => {
    const markup = renderToStaticMarkup(
      createElement(ActivityCard, { card: card("Alice FC added Josh Allen") }),
    );
    expect(markup).toContain("min-h-[44px]");
    expect(markup).not.toContain("min-h-0");
  });

  it("keeps a team chip link 44 px tall at every width", () => {
    const withChip = {
      ...card("Alice FC added Josh Allen"),
      href: null,
      chips: [{ rosterId: 1, avatarId: null, label: "Alice FC", owner: null, href: "/leagues/123/teams/1" }],
    };
    const markup = renderToStaticMarkup(
      createElement(ActivityCard, { card: withChip as unknown as ComponentProps<typeof ActivityCard>["card"] }),
    );
    expect(markup).toContain('aria-label="Alice FC, open this team"');
    expect(markup).toContain("min-h-[44px]");
    expect(markup).not.toContain("min-h-[32px]");
  });
});
