import { describe, expect, it } from "vitest";
import {
  DISCORD_EMBED_DESCRIPTION_LIMIT,
  combinedViaLine,
  handleWithAt,
  renderCombinedRelayEmbed,
  renderRetractedDiscordText,
} from "./render";

const BASE = {
  headline: "Eagles place RB Saquon Barkley on injured reserve with a high ankle sprain.",
  facts: [
    { label: "Injury", value: "high ankle sprain" },
    { label: "Timeline", value: "4 to 6 weeks" },
  ],
  sourceHandle: "AdamSchefter",
  kind: "injury",
  sourcePostedAt: "2026-09-16T11:30:00Z",
};

describe("handleWithAt", () => {
  it("adds exactly one at sign", () => {
    expect(handleWithAt("AdamSchefter")).toBe("@AdamSchefter");
    expect(handleWithAt("@AdamSchefter")).toBe("@AdamSchefter");
    expect(handleWithAt("@@x")).toBe("@x");
  });
});

describe("renderCombinedRelayEmbed, a story on its own", () => {
  it("names the kind, leads with the headline and shows only the facts that add to it", () => {
    const out = renderCombinedRelayEmbed(BASE, []);
    expect(out.kindLabel).toBe("Injury");
    expect(out.title).toBe(BASE.headline);
    // "high ankle sprain" is already in the headline, so only the timeline shows.
    expect(out.description).toBe("**Timeline:** 4 to 6 weeks");
    expect(out.fields).toEqual([]);
    expect(out.fit).toBe("full");
  });

  it("credits the source and dates the report in Eastern time", () => {
    const out = renderCombinedRelayEmbed(BASE, []);
    expect(out.footer).toBe("via @AdamSchefter, Sep 16, 2026, 7:30 AM EDT");
  });

  it("is the headline alone when every fact repeats it", () => {
    const out = renderCombinedRelayEmbed(
      {
        ...BASE,
        headline: "Commanders downgrade QB Jayden Daniels to out.",
        facts: [
          { label: "Player", value: "Jayden Daniels" },
          { label: "Team", value: "Commanders" },
          { label: "Status", value: "out" },
        ],
      },
      [],
    );
    expect(out.description).toBe("");
    expect(out.fields).toEqual([]);
  });

  it("sets the two sides of a trade side by side and keeps other facts as lines", () => {
    const out = renderCombinedRelayEmbed(
      {
        headline: "Dolphins trade WR Jaylen Waddle to the Broncos.",
        facts: [
          { label: "Denver receives", value: "Jaylen Waddle, fourth-round pick" },
          { label: "Miami receives", value: "2026 first-round pick, third-round pick" },
          { label: "Physical", value: "pending" },
        ],
        sourceHandle: "AdamSchefter",
        kind: "transaction",
      },
      [],
    );
    expect(out.kindLabel).toBe("Transaction");
    expect(out.fields).toEqual([
      { name: "Denver receives", value: "Jaylen Waddle, fourth-round pick", inline: true },
      { name: "Miami receives", value: "2026 first-round pick, third-round pick", inline: true },
    ]);
    expect(out.description).toBe("**Physical:** pending");
  });

  it("carries no link and no mention, whatever the input held", () => {
    const out = renderCombinedRelayEmbed(
      {
        ...BASE,
        headline: "Read more at https://x.com/AdamSchefter/status/1 and www.espn.com @everyone <@&123>",
        facts: [{ label: "Link", value: "[here](https://example.com)" }],
      },
      [],
    );
    const all = `${out.title}\n${out.description}`;
    expect(all).not.toMatch(/https?:|www\.|<@|@everyone/);
    expect(out.description).toBe("**Link:** here");
  });

  it("escapes markdown a post brought with it, so it cannot restyle the card", () => {
    const out = renderCombinedRelayEmbed(
      { ...BASE, facts: [{ label: "Emergency third QB", value: "Jake Browning*" }] },
      [],
    );
    expect(out.description).toBe("**Emergency third QB:** Jake Browning\\*");
  });

  it("escapes markdown in the headline too, and never ends the title on a stray backslash", () => {
    const out = renderCombinedRelayEmbed({ ...BASE, headline: "Jake Browning* is the emergency third QB.", facts: [] }, []);
    expect(out.title).toBe("Jake Browning\\* is the emergency third QB.");
    const long = renderCombinedRelayEmbed({ ...BASE, headline: `${"a".repeat(255)}*`, facts: [] }, []);
    expect(long.title).toBe("a".repeat(255));
  });

  it("leaves the kind line and the time off when the row does not carry them", () => {
    const out = renderCombinedRelayEmbed({ headline: BASE.headline, facts: [], sourceHandle: "AdamSchefter" }, []);
    expect(out.kindLabel).toBeNull();
    expect(out.footer).toBe("via @AdamSchefter");
  });
});

describe("renderRetractedDiscordText", () => {
  it("says the report was removed, keeps the headline and the via line, and no link", () => {
    const text = renderRetractedDiscordText({
      headline: BASE.headline,
      sourceHandle: "@AdamSchefter",
    });
    expect(text.startsWith("Retracted: the original report was removed by its author.")).toBe(true);
    expect(text).toContain(BASE.headline);
    expect(text.endsWith("via @AdamSchefter")).toBe(true);
    expect(text).not.toMatch(/https?:/);
  });
});

describe("renderCombinedRelayEmbed, a story with updates", () => {
  const lead = {
    headline: "Cardinals trade QB Jacoby Brissett to the Ravens.",
    facts: [{ label: "Deal", value: "expected to finish this weekend" }],
    sourceHandle: "AdamSchefter",
    kind: "transaction",
    sourcePostedAt: "2026-09-16T11:30:00Z",
  };
  const update = {
    headline: "Brissett will not play Thursday; debut expected Week 10 on Monday night.",
    facts: [
      { label: "Debut", value: "Week 10 vs. Chargers" },
      { label: "Status", value: "will not play Thursday" },
    ],
    sourceHandle: "@AdamSchefter",
  };

  it("leads with the story and lists each update with the facts that add to it", () => {
    const out = renderCombinedRelayEmbed(lead, [update]);
    expect(out.fit).toBe("full");
    expect(out.title).toBe(lead.headline);
    expect(out.description).toBe(
      "**Deal:** expected to finish this weekend\n\n**Update:** Brissett will not play Thursday; debut expected Week 10 on Monday night.\n**Debut:** Week 10 vs. Chargers",
    );
    expect(out.footer).toBe("via @AdamSchefter. First reported Sep 16, 2026, 7:30 AM EDT");
  });

  it("keeps a trade as lines once an update is on the card, so it stays above the update", () => {
    const out = renderCombinedRelayEmbed(
      {
        ...lead,
        facts: [
          { label: "Ravens receive", value: "Jacoby Brissett" },
          { label: "Cardinals receive", value: "2027 fifth-round pick" },
        ],
      },
      [update],
    );
    expect(out.fields).toEqual([]);
    expect(out.description.startsWith("**Ravens receive:** Jacoby Brissett\n**Cardinals receive:** 2027 fifth-round pick")).toBe(true);
  });

  it("credits each source once, in order", () => {
    expect(combinedViaLine(["AdamSchefter", "RapSheet"])).toBe("via @AdamSchefter and @RapSheet");
    expect(combinedViaLine(["a", "b", "a", "c"])).toBe("via @a, @b and @c");
  });

  it("strips links and mentions from every line", () => {
    const out = renderCombinedRelayEmbed(lead, [
      { ...update, headline: "More at https://t.co/x <@&123> @everyone details" },
    ]);
    expect(out.description).not.toMatch(/https?:|<@&|@everyone/);
  });

  it("drops facts before headlines when it does not fit, and keeps every headline", () => {
    const longFacts = Array.from({ length: 6 }, (_, i) => ({
      label: `L${i}`,
      value: `detail${i} ${`word${i}x `.repeat(8)}`.trim(),
    }));
    const updates = Array.from({ length: 12 }, (_, i) => ({
      headline: `Update number ${i} ${"h".repeat(200)}`,
      facts: longFacts,
      sourceHandle: "AdamSchefter",
    }));
    const out = renderCombinedRelayEmbed({ ...lead, facts: longFacts }, updates);
    expect(out.fit).not.toBe("full");
    expect(out.fit).not.toBe("overflow");
    expect(out.description.length).toBeLessThanOrEqual(DISCORD_EMBED_DESCRIPTION_LIMIT);
    for (let i = 0; i < 12; i++) expect(out.description).toContain(`Update number ${i}`);
  });
});
