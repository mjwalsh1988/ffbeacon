import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { BlueprintGrade, BlueprintView } from "@/lib/league-blueprint/types";
import { GradeRings } from "./grade-rings";
import { BLUEPRINT_TITLE_ID, Letterhead } from "./letterhead";

const view = {
  season: "2026",
  generatedAt: "2026-12-22T12:00:00Z",
  standing: { overall: 7.4, status: { label: "Contender", reason: "Strong." } },
  header: {
    teamName: "Team One",
    ownerHandle: "owner",
    record: { wins: 8, losses: 4, ties: 0, pointsFor: 1500 },
    teamCount: 12,
    formatDisplay: "Superflex",
    sourceDisplay: "FF Beacon",
    pickSourceDisplay: null,
    frozenSeasonNote: null,
    formatTags: [],
  },
} as unknown as BlueprintView;

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("Blueprint letterhead grade", () => {
  const html = renderToStaticMarkup(<Letterhead view={view} />);

  it("draws the grade once, as one text node, in a phrase with its label", () => {
    expect(html.match(/>7\.4</g)).toHaveLength(1);
    const phrase = html.split("<p ").find((p) => p.includes("Overall grade"))!.split("</p>")[0];
    // The scale printed around the arc is inside the hidden SVG.
    const spoken = text(`<p ${phrase.replace(/<svg[\s\S]*?<\/svg>/, "")}`);
    expect(spoken).toBe("Overall grade: 7.4 out of 10");
    expect(phrase).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("reads team name, then status and manager, then the grade", () => {
    const at = (s: string) => html.indexOf(s);
    expect(at(`id="${BLUEPRINT_TITLE_ID}"`)).toBeLessThan(at("Overall grade"));
    expect(at(`id="${BLUEPRINT_TITLE_ID}"`)).toBeLessThan(at("Contender"));
    expect(at("Contender")).toBeLessThan(at("@owner"));
    expect(at("@owner")).toBeLessThan(at("Overall grade"));
    expect(html).not.toContain("Prepared for");
  });

  it("sets every detail label over its value, with no squeezed label box", () => {
    const labels = [...html.matchAll(/<dt class="([^"]*)">([^<]*)<\/dt><dd/g)];
    expect(labels.map((m) => m[2])).toEqual([
      "Record", "Points for", "League", "Manager", "Format", "Values", "Prepared",
    ]);
    for (const m of labels) expect(m[1]).not.toMatch(/\bflex|min-w-0|\bw-/);
  });

  it("still renders every position grade", () => {
    const grades = (["QB", "RB", "WR", "TE"] as const).map((key, i) => ({
      key,
      grade: i + 3,
      valueRank: 1,
      pointsRank: 2,
      reason: `Reason ${key}.`,
    })) as unknown as BlueprintGrade[];
    const out = renderToStaticMarkup(<GradeRings grades={grades} teamCount={12} number="05" />);
    for (const g of grades) {
      expect(out).toContain(g.reason);
      expect(out).toContain(`>${g.grade}</td>`);
    }
  });
});
