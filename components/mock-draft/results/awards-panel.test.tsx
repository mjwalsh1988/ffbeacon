import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { StoredAward, StoredSteal } from "@/lib/mock-draft/draft-results";
import { AwardsPanel, type AwardsPanelProps } from "./awards-panel";
import { results } from "./results-fixtures";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const award = (id: StoredAward["id"], seat: number, over: Partial<StoredAward> = {}): StoredAward => ({
  id,
  seat,
  title: `Title ${id}`,
  category: `Category ${id}`,
  metric: null,
  ...over,
});
const steal = (pickNo: number, gap: number): StoredSteal => ({
  seat: pickNo,
  pickNo,
  playerId: String(pickNo),
  playerName: `Player ${pickNo}`,
  position: "QB",
  place: 50 + gap,
  rank: 50,
  gap,
  big: gap > 20,
  surplus: null,
});

const draw = (over: Partial<AwardsPanelProps> = {}) => {
  const { code, seats, picks, entries } = results();
  return renderToStaticMarkup(
    <AwardsPanel
      code={code}
      awards={[award("best-drafter", 1, { metric: "Top pick 2" }), award("round-steals", 1), award("round-steals", 2)]}
      steals={[steal(1, 30), steal(2, 8)]}
      seats={seats}
      picks={picks}
      entries={entries}
      mySeat={2}
      playerHref={(id) => (id === "1" ? "/players/one" : null)}
      {...over}
    />,
  );
};

it("puts the reader's award first, and a shared award on one plate", () => {
  const html = draw();
  const titles = [...html.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((match) => match[1]);
  expect(titles).toEqual(["Title round-steals", "Title best-drafter", "Steals of the draft"]);
  expect(html).toContain("Team 1, Jo; Team 2, Sam (You)");
  expect(html.match(/border-lamp bg-lamp text-on-lamp/g)).toHaveLength(1);
  expect(html).toContain("Top pick 1.02");
});

it("draws the best steal as a large band and the rest as rows, each with its facts in words", () => {
  const html = draw({ mySeat: null });
  const [, first, second] = html.slice(html.indexOf("<ol")).split("<li");
  expect(first).toContain("Best steal of the draft");
  expect(first).toContain("width:144px");
  expect(first).toContain("sm:text-[36px]");
  // 30 places at the 80th spot, where a steal needs 12.
  expect(first).toContain("2.5<span");
  expect(first).toContain("times the steal mark");
  expect(first).toContain("30 places past his rank");
  expect(first).toContain('href="/players/one"');
  expect(first).toContain("Pick 1.01. Ranked 50th, taken 80th.");
  expect(second).toContain("Pick 1.02. Ranked 50th, taken 58th.");
  expect(second).toContain("Steal, 8 places");
  expect(second).toContain("0.9 times the steal mark");
  // The track from rank to place says nothing of its own.
  expect(second).toMatch(/aria-hidden="true"[^>]*data-track/);
});

it("prints the places between the two figures beside it, also when ADP made the gap smaller", () => {
  const html = draw({ steals: [{ ...steal(1, 30), gap: 12 }, { ...steal(2, 20), gap: 11 }] });
  expect(html).toContain("30 places past his rank");
  expect(html).toContain("Steal, 20 places");
  expect(html).not.toContain("11 places");
});

it("lists steals by the measure it prints, so the best one reads as the best with fewer places", () => {
  const early = { ...steal(1, 26), place: 30, rank: 4 };
  const late = { ...steal(2, 35), place: 150, rank: 115 };
  // Handed over in the wrong order, and still listed by the one rule.
  const html = draw({ steals: [late, early] });
  const [, first, second] = html.slice(html.indexOf("<ol")).split("<li");
  expect(first).toContain("5.2<span");
  expect(first).toContain("26 places past his rank");
  expect(second).toContain("Big steal, 35 places");
  expect(second).toContain("1.5 times the steal mark");
  expect(html).toContain("The best steal is the one that passed its mark the most times over");
});

it("marks the reader's own steals in violet and in words", () => {
  const list = (html: string) => html.slice(html.indexOf("<ol")).split("<li").slice(1);
  const [first, second] = list(draw());
  expect(first).not.toContain("ss-row-mine");
  expect(second).toContain("ss-row-mine");
  expect(second).toContain("(You)");
  expect(list(draw({ mySeat: 1 }))[0]).toContain("ss-row-mine");
});

it("shows the best five at most", () => {
  const html = draw({ steals: [1, 2, 3, 4, 5, 6].map((n) => steal(n, 30 - n)) });
  expect(html.slice(html.indexOf("<ol")).match(/<li/g)).toHaveLength(5);
});

it("keeps none, unknown and not loaded apart", () => {
  const none = draw({ awards: [], steals: [] });
  expect(none).toContain("No team won an award in this draft.");
  expect(none).toContain("Nobody fell far enough to be called a steal.");
  expect(draw({ awards: null })).toContain("Awards were not worked out for this draft.");
  const failed = draw({ awards: null, steals: null });
  expect(failed).toContain("Awards and steals could not be loaded.");
  expect(failed).not.toContain("Nobody fell");
});
