/** The public draft card page: the 404s, the metadata, and everything as text. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardData } from "@/lib/mock-draft/draft-card-fixtures";

const TOKEN = "0123456789abcdef".repeat(2);
const read = vi.hoisted(() => vi.fn());
const claim = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: claim }));
vi.mock("react", async (original) => ({ ...(await original<object>()), cache: <T,>(fn: T) => fn }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/app-shell/breadcrumb-label", () => ({ SetBreadcrumbLabel: () => null }));
vi.mock("@/lib/mock-draft/server/share-card", () => ({ SHARE_TOKEN: /^[0-9a-f]{32}$/, readPublicCard: read }));

const { default: Page, generateMetadata } = await import("./page");
const props = () => ({ params: Promise.resolve({ token: TOKEN }) });
const draw = async () => renderToStaticMarkup(await Page(props()));

beforeEach(() => {
  read.mockReset().mockResolvedValue(cardData());
  claim.mockReset().mockResolvedValue(true);
});

describe("/draft-card/[token]", () => {
  it("is the ordinary 404 when nothing opens, and an error when the read failed", async () => {
    read.mockResolvedValue(null);
    await expect(draw()).rejects.toThrow("NOT_FOUND");
    expect(await generateMetadata(props())).toEqual({ robots: { index: false } });
    read.mockRejectedValue(new Error("down"));
    await expect(draw()).rejects.toThrow("down");
  });

  it("reads nothing for a visitor over the limit, and says so", async () => {
    claim.mockResolvedValue(false);
    const html = await draw();
    expect(html).toContain("Too many requests");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(await generateMetadata(props())).toMatchObject({ robots: { index: false }, referrer: "no-referrer" });
    expect(read).not.toHaveBeenCalled();
    expect(claim).toHaveBeenCalledWith({ bucket: "mock_draft_card_page", max: 60, windowSeconds: 60 });
  });

  it("stays out of search and sends no referrer, with the picture for a link preview", async () => {
    const meta = await generateMetadata(props());
    expect(meta).toMatchObject({
      // A title is plain text, and a screen reader may drop a lone plus or minus.
      title: "Fourth and Long: B plus, mock draft",
      robots: { index: false, follow: true },
      referrer: "no-referrer",
    });
    const [image] = (meta.openGraph?.images ?? []) as { url: string; alt: string }[];
    expect(image).toMatchObject({ url: `/api/og/draft-card/${TOKEN}`, width: 1200, height: 630 });
    expect(image.alt).toContain("Draft grade B plus, 2nd of 4.");
    read.mockResolvedValue(cardData({ grades: null }));
    expect((await generateMetadata(props())).title).toBe("Fourth and Long's mock draft");
  });

  it("has one h1 and the sections in order", async () => {
    const html = await draw();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect([...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1])).toEqual([
      "The draft", "The card", "Share this card", "Awards", "Steals", "Value by pick", "Starting lineup", "Bench", "Rookie picks", "Run your own mock draft",
    ]);
  });

  it("shows everything the picture shows as text, in a real table", async () => {
    const html = await draw();
    for (const words of [
      "Dynasty startup, 4 teams, 3 rounds, Superflex, full PPR. Finished December 30, 2026.",
      "B+", "2nd of 4 teams", "131.4", "The Steal of the Draft", "Wide Out at pick 2.01", "Big steal, 77 places",
      "Pick 2.01, ranked 44th, taken 121st", "best pick was Wide Out, 2 places before his rank, 4.1 times the steal mark",
      "Starting lineup of Fourth and Long", "7,412", "No market value", "Empty", "Free agent", "2027 Rookie Pick 1.02",
      "Values are from FF Beacon on the day of the draft.", 'href="/players/quarter-back"', 'href="/tools/mock-draft"',
    ]) {
      expect(html).toContain(words);
    }
    const [, lineup, bench] = html.split("<table").slice(1);
    const headers = (table: string) => [...table.matchAll(/<th role="columnheader" scope="col">([^<]*)</g)].map((m) => m[1]);
    expect(headers(lineup)).toEqual(["Spot", "Player", "Position", "NFL team", "Pick", "Value"]);
    expect(headers(bench)).toEqual(["Player", "Position", "NFL team", "Pick", "Value"]);
    expect(lineup.match(/role="rowheader" scope="row"/g)).toHaveLength(3);
  });

  it("shows nothing about another team or who is behind the card", async () => {
    const html = await draw();
    for (const secret of ["Other Team Player", "Their Award", "Their Steal", "Team 2", "/mock-draft/a", "@"]) {
      expect(html).not.toContain(secret);
    }
  });

  it("keeps none and unknown apart", async () => {
    read.mockResolvedValue(cardData({ awards: [], steals: [], grades: null, lineups: null }));
    const none = await draw();
    for (const words of ["This team did not win an award in this draft.", "This team had no steals in this draft.", "No grade", "No projections"]) {
      expect(none).toContain(words);
    }
    read.mockResolvedValue(cardData({ awards: null, steals: null }));
    const unknown = await draw();
    expect(unknown).toContain("Awards were not worked out for this draft.");
    expect(unknown).toContain("Steals were not worked out for this draft.");
  });
});

it("has each award as a heading, and marks the steals in the value chart", async () => {
  const html = await draw();
  expect(html).toMatch(/<h3[^>]*>The Steal of the Draft<\/h3>/);
  const chart = html.slice(html.indexOf('id="draft-card-value"'));
  expect(chart).toContain("Steals: Wide Out.");
  expect(chart).toMatch(/<summary[\s\S]*?Show as a table<span class="sr-only">: value by pick<\/span>/);
});
