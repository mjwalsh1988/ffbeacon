/** Which job tab is marked current before and after the menu rows register. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { NavNode } from "@/lib/nav-types";

const state = vi.hoisted(() => ({ pathname: "/", extra: [] as unknown[] }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/app-shell/rail-sections", () => ({
  useRailSections: () => ({ extra: state.extra }),
}));

import { leagueRailRows } from "@/components/league-shell/league-rail-sections";
import { MobileLeagueJobTabs } from "./mobile-league-job-tabs";

const registration = [
  {
    id: "league-sections",
    label: "A league",
    children: leagueRailRows({
      sleeperLeagueId: "55",
      viewer: null,
      jobs: true,
      guest: false,
      draft: "job",
    }),
  } as unknown as NavNode,
];

function current() {
  const html = renderToStaticMarkup(<MobileLeagueJobTabs menuOpen={false} guest={false} />);
  return [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)]
    .filter((m) => m[1].includes('aria-current="page"'))
    .map((m) => m[2]);
}

beforeEach(() => {
  state.pathname = "/";
  state.extra = [];
});

describe("MobileLeagueJobTabs current tab", () => {
  // Before the rows register the bar cannot know whether this league shows a
  // Draft Room job, and for a league whose draft is a recap, or a reader who is
  // refused the page, My League is the right answer and nothing ever registers.
  it("marks My League on the Draft address before the rows register", () => {
    state.pathname = "/leagues/55/draft";
    expect(current()).toEqual(["My League"]);
  });

  it("marks Draft Room once the rows register", () => {
    state.pathname = "/leagues/55/draft";
    state.extra = registration;
    expect(current()).toEqual(["Draft Room"]);
  });

  it("marks the job of any other league address before the rows register", () => {
    state.pathname = "/leagues/55";
    expect(current()).toEqual(["My League"]);
  });
});
