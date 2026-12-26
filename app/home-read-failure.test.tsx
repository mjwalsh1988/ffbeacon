import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const content = { latestBrief: null, relays: [], formats: [], sources: [], newsFailed: true };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/discord-membership", () => ({ isDiscordMember: async () => false }));
vi.mock("@/lib/discord-stats", () => ({ getDiscordGuildStats: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({}) }));
vi.mock("@/lib/home-content", () => ({ loadHomeContent: async () => content }));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({
    cockpit: { memberHome: false },
    homepage: { blueprintStrip: { enabled: false }, cards: [] },
  }),
}));

import HomePage from "./page";

/** Render one section of the page, by the name of its component. */
async function section(name: string) {
  const main = (await HomePage()) as ReactElement<{ children: ReactElement[] }>;
  const found = main.props.children.find((c) => c && (c.type as { name?: string }).name === name)!;
  const Component = found.type as (props: unknown) => ReactElement | null;
  return renderToStaticMarkup(<>{Component(found.props)}</>);
}

describe("home page after a failed read", () => {
  it("says the reports could not be loaded, not that there are none", async () => {
    const html = await section("ArticlesSection");
    expect(html).toContain("We could not load the latest reports just now.");
    expect(html).not.toContain("has not accepted a report");
  });

  it("leaves out the sources section so it counts nothing as zero", async () => {
    expect(await section("SourcesFormatsSection")).toBe("");
  });
});
