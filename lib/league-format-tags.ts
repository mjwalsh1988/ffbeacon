/**
 * Derive the league-format tag chips shown on the league overview header.
 *
 * Reads from the synced Sleeper payload (`roster_positions` + `scoring_settings`)
 * and produces a stable order of short, glanceable tags:
 *   {team count}, Start {N}, PPR {x}, TEP {x}, SF Yes/No, then per-position counts.
 *
 * The shape mirrors DPC's dynasty-decoder format tags (`tone: 'format'` for the
 * meta tags, `tone: 'position'` for the per-slot tags), so the renderer can
 * apply two visual tones (cyan for format, purple for position) matching the
 * FF Beacon brand.
 */

import { pointsText, scoringLabel } from "@/lib/league-activity/labels";

export type FormatTagTone = "format" | "position";

export type FormatTag = {
  key: string;
  label: string;
  tone: FormatTagTone;
  /** The exact numbers behind a scoring tag. */
  details?: FormatTagDetails;
};

export type FormatTagDetails = {
  lines: { label: string; value: string }[];
  note?: string;
};

/** Non-starter (bench-like) slots dropped before counting starters. */
const BENCH_SLOTS = new Set(["BN", "TAXI", "IR", "RES", "COV"]);

/** Slots counted as roster spots but EXCLUDED from the "Start N" headline number. */
const EXCLUDED_FROM_START_TOTAL = new Set(["K", "DEF", "DST"]);

const POSITION_ORDER = [
  "QB",
  "RB",
  "WR",
  "TE",
  "FLEX",
  "WRRB_FLEX",
  "REC_FLEX",
  "SUPER_FLEX",
  "K",
  "DEF",
  "DST",
  "DL",
  "LB",
  "DB",
  "IDP_FLEX",
];

function labelForPosition(slot: string): string {
  if (slot === "SUPER_FLEX") return "SF";
  if (slot === "WRRB_FLEX") return "W/R";
  if (slot === "REC_FLEX") return "W/T";
  if (slot === "IDP_FLEX") return "IDP";
  return slot;
}

function getStartingPositions(rosterPositions: unknown): string[] {
  if (!Array.isArray(rosterPositions)) return [];
  const out: string[] = [];
  for (const slot of rosterPositions) {
    if (slot == null) continue;
    const u = String(slot).toUpperCase();
    if (!u || BENCH_SLOTS.has(u)) continue;
    out.push(u);
  }
  return out;
}

function isSuperflex(rosterPositions: unknown): boolean {
  if (!Array.isArray(rosterPositions)) return false;
  let qbCount = 0;
  for (const slot of rosterPositions) {
    const u = String(slot).toUpperCase();
    if (u === "SUPER_FLEX" || u === "SUPERFLEX" || u === "SF") return true;
    if (u === "QB") qbCount++;
  }
  return qbCount >= 2;
}

/**
 * Build the ordered list of tags to render. Caller passes the synced
 * `leagues.roster_positions`, `leagues.scoring_settings`, and `total_rosters`.
 * Missing fields are silently skipped so the row is dense without filler.
 */
export function buildLeagueFormatTags(input: {
  rosterPositions: unknown;
  scoringSettings: unknown;
  teamCount: number | null | undefined;
}): FormatTag[] {
  const tags: FormatTag[] = [];

  const starters = getStartingPositions(input.rosterPositions);
  const starterCount = starters.filter((s) => !EXCLUDED_FROM_START_TOTAL.has(s)).length;
  const sf = isSuperflex(input.rosterPositions);

  const scoring = (input.scoringSettings ?? {}) as Record<string, unknown>;
  const recRaw = typeof scoring.rec === "number" ? (scoring.rec as number) : null;
  const tepRaw =
    typeof scoring.bonus_rec_te === "number"
      ? (scoring.bonus_rec_te as number)
      : null;

  if (input.teamCount != null && Number.isFinite(input.teamCount)) {
    tags.push({
      key: "tc",
      label: `${input.teamCount} ${input.teamCount === 1 ? "team" : "teams"}`,
      tone: "format",
    });
  }
  if (starterCount > 0) {
    tags.push({ key: "ss", label: `Start ${starterCount}`, tone: "format" });
  }
  if (recRaw != null) {
    tags.push({ key: "ppr", label: `PPR ${formatScoring(recRaw)}`, tone: "format" });
  }
  if (tepRaw != null && tepRaw > 0) {
    tags.push({ key: "tep", label: `TEP ${formatScoring(tepRaw)}`, tone: "format" });
  }
  tags.push({ key: "sf", label: `SF ${sf ? "Yes" : "No"}`, tone: "format" });

  if (starters.length > 0) {
    const counts = new Map<string, number>();
    for (const slot of starters) counts.set(slot, (counts.get(slot) ?? 0) + 1);
    const seen = new Set<string>();
    for (const pos of POSITION_ORDER) {
      if (counts.has(pos)) {
        tags.push({
          key: `pos-${pos}`,
          label: `${labelForPosition(pos)} ${counts.get(pos) as number}`,
          tone: "position",
        });
        seen.add(pos);
      }
    }
    for (const [pos, n] of counts) {
      if (!seen.has(pos)) {
        tags.push({
          key: `pos-${pos}`,
          label: `${labelForPosition(pos)} ${n}`,
          tone: "position",
        });
      }
    }
  }

  return tags;
}

/**
 * Build the scoring-settings tags shown in the league info card's Scoring
 * section. Reads the synced Sleeper `scoring_settings` and surfaces the rules
 * that actually shape skill-position fantasy value and that vary between
 * leagues: reception type, position reception + first-down premiums, passing TD
 * value, non-standard rushing/receiving TD value, and the milestone bonus
 * families (yardage, long TD). Near-universal defaults (DST tiers, kicker
 * distances, standard INT/fumble penalties) are intentionally omitted so the
 * row stays clear. All tags render in the "format" (cyan) tone. Each carries
 * `details`, the exact values behind its label.
 */
export function buildLeagueScoringTags(scoringSettings: unknown): FormatTag[] {
  const s = (scoringSettings ?? {}) as Record<string, unknown>;
  const num = (k: string): number | null =>
    typeof s[k] === "number" ? (s[k] as number) : null;
  const positive = (k: string): number | null => {
    const v = num(k);
    return v != null && v > 0 ? v : null;
  };
  const anyPositive = (keys: string[]): boolean => keys.some((k) => positive(k) != null);
  const anyBoth = (a: string, b: string): boolean => positive(a) != null && positive(b) != null;

  const tags: FormatTag[] = [];
  const push = (key: string, label: string, details: FormatTagDetails) =>
    tags.push({ key, label, tone: "format", details });
  const line = (key: string, value: number) => ({
    label: scoringLabel(key),
    value: value === 0 ? "no points" : pointsText(value),
  });
  /** One line per key the league scores; zero and missing keys are left out. */
  const scored = (keys: string[]) =>
    keys.flatMap((k) => {
      const v = num(k);
      return v ? [line(k, v)] : [];
    });

  // Reception scoring.
  const rec = num("rec");
  const recDetails: FormatTagDetails = {
    lines: [line("rec", rec ?? 0), ...scored(["bonus_rec_te", "bonus_rec_rb", "bonus_rec_wr"])],
  };
  if (rec === 1) push("sc-rec", "PPR", recDetails);
  else if (rec === 0.5) push("sc-rec", "Half PPR", recDetails);
  else if (rec == null || rec === 0) push("sc-rec", "Standard", recDetails);
  else push("sc-rec", `PPR ${formatScoring(rec)}`, recDetails);

  // Position reception premiums.
  const premium = (key: string, position: string, bonus: number): FormatTagDetails => ({
    lines: [
      line(key, bonus),
      { label: `Total per ${position} reception`, value: pointsText((rec ?? 0) + bonus) },
    ],
  });
  const tep = positive("bonus_rec_te");
  if (tep != null) {
    push("sc-tep", `TEP +${formatScoring(tep)}`, premium("bonus_rec_te", "tight end", tep));
  }
  const rbRec = positive("bonus_rec_rb");
  if (rbRec != null) {
    push("sc-rbrec", `RB rec +${formatScoring(rbRec)}`, premium("bonus_rec_rb", "running back", rbRec));
  }
  const wrRec = positive("bonus_rec_wr");
  if (wrRec != null) {
    push("sc-wrrec", `WR rec +${formatScoring(wrRec)}`, premium("bonus_rec_wr", "receiver", wrRec));
  }

  // Point-per-first-down (position bonuses first, then the flat values).
  const flatFdKeys = ["rec_fd", "rush_fd", "pass_fd"];
  const fdDetails: FormatTagDetails = {
    lines: scored([...flatFdKeys, "bonus_fd_qb", "bonus_fd_rb", "bonus_fd_wr", "bonus_fd_te"]),
  };
  const fdByPos: Array<[string, string]> = [
    ["bonus_fd_qb", "QB"],
    ["bonus_fd_rb", "RB"],
    ["bonus_fd_wr", "WR"],
    ["bonus_fd_te", "TE"],
  ];
  for (const [key, pos] of fdByPos) {
    const v = positive(key);
    if (v != null) {
      push(`sc-fd-${pos}`, `${pos} 1D +${round3(v)}`, fdDetails);
    }
  }
  const flat = positive("rec_fd") ?? positive("rush_fd") ?? positive("pass_fd");
  if (flat != null) {
    // Rounded first: some values arrive as 32-bit floats.
    const uneven = new Set(flatFdKeys.map((k) => round3(num(k) ?? 0)).filter(Boolean)).size > 1;
    push("sc-fd", uneven ? "First down points" : `1st down +${round3(flat)}`, fdDetails);
  }

  // Passing TD value (4 vs 6 is a defining difference).
  const passTd = num("pass_td");
  if (passTd != null) {
    const passYd = num("pass_yd");
    push("sc-passtd", `Pass TD ${formatScoring(passTd)}`, {
      lines: [
        line("pass_td", passTd),
        ...(passYd ? [{ label: scoringLabel("pass_yd"), value: passingYardText(passYd) }] : []),
      ],
    });
  }

  // Non-standard rush/rec TD value (default is 6).
  const rushTd = num("rush_td");
  const recTd = num("rec_td");
  if (rushTd != null && recTd != null && rushTd === recTd && rushTd !== 6) {
    push("sc-td", `${formatScoring(rushTd)}pt TDs`, {
      lines: [line("rush_td", rushTd), line("rec_td", recTd)],
    });
  } else {
    if (rushTd != null && rushTd !== 6) {
      push("sc-rushtd", `Rush TD ${formatScoring(rushTd)}`, { lines: [line("rush_td", rushTd)] });
    }
    if (recTd != null && recTd !== 6) {
      push("sc-rectd", `Rec TD ${formatScoring(recTd)}`, { lines: [line("rec_td", recTd)] });
    }
  }

  // Milestone bonus families, summarized so the row stays readable.
  const yardageKeys = [
    "bonus_pass_yd_300",
    "bonus_pass_yd_400",
    "bonus_rush_yd_100",
    "bonus_rush_yd_200",
    "bonus_rec_yd_100",
    "bonus_rec_yd_200",
    "bonus_rush_rec_yd_100",
    "bonus_rush_rec_yd_200",
  ];
  if (anyPositive(yardageKeys)) {
    push("sc-ydbonus", "Yardage bonuses", {
      lines: scored(yardageKeys),
      note: "Only the highest tier reached in each category counts.",
    });
  }
  const longTdCategories = ["pass", "rush", "rec"];
  const longTdKeys = longTdCategories.flatMap((c) => [`${c}_td_40p`, `${c}_td_50p`]);
  if (anyPositive(longTdKeys)) {
    // Long touchdown tiers stack, unlike yardage tiers.
    const stacks = longTdCategories.some((c) => anyBoth(`${c}_td_40p`, `${c}_td_50p`));
    push("sc-longtd", "Long TD bonus", {
      lines: scored(longTdKeys),
      ...(stacks ? { note: "A touchdown of 50 or more yards earns both bonuses." } : {}),
    });
  }

  return tags;
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function formatScoring(n: number): string {
  // Sleeper stores scoring values as floats. Show as integer when whole,
  // otherwise trim trailing zeros (1.0 → 1, 0.5 → 0.5, 0.25 → 0.25).
  if (Number.isInteger(n)) return String(n);
  return String(parseFloat(n.toFixed(2)));
}

/** "1 point per 25 passing yards" when it divides cleanly, else the per yard value. */
function passingYardText(perYard: number): string {
  const yards = Math.round(1 / perYard);
  if (perYard > 0 && yards >= 1 && Math.abs(1 / perYard - yards) < 1e-4) {
    return yards === 1 ? "1 point per passing yard" : `1 point per ${yards} passing yards`;
  }
  return `${pointsText(perYard)} per passing yard`;
}

/** Sleeper's individual defensive player slot tokens. */
const IDP_SLOTS = new Set(["DL", "LB", "DB", "IDP_FLEX"]);

/**
 * True when a league starts individual defensive players (plan R-28). Read
 * from the live `roster_positions`, so a reader knows before opening a league
 * that its lineups include defenders. Bench-like slots never count.
 */
export function leagueHasIdp(rosterPositions: unknown): boolean {
  return getStartingPositions(rosterPositions).some((slot) => IDP_SLOTS.has(slot));
}
