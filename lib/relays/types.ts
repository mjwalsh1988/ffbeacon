/**
 * Relays: shared shapes.
 *
 * A Relay is one short structured headline made from one accepted source
 * post (docs/beacon-brief/relays-and-briefs-plan.md, section 3). It is never
 * rewritten into prose and never indexed. The classify call returns the
 * extraction (RelayExtraction), lib/relays/grounding.ts proves every number
 * and name in it came from the post, and lib/relays/write.ts stores it.
 */

import type { Database } from "@/lib/database.types";
import { easternParts } from "./eastern-time";

export const RELAY_KINDS = [
  "injury",
  "transaction",
  "contract",
  "suspension",
  "depth_chart",
  "coaching",
  "performance",
  "draft",
  "legal",
  "other",
] as const;
export type RelayKind = (typeof RELAY_KINDS)[number];

export const RELAY_AVAILABILITIES = [
  "out",
  "doubtful",
  "questionable",
  "active",
  "ir",
  "pup",
  "released",
  "signed",
  "traded",
  "suspended",
  "waived",
  "no_designation",
  "questionable_return",
  "practice_dnp",
  "practice_limited",
  "practice_full",
  "activated",
  "elevated",
  "return_designated",
  "out_season",
  "sidelined",
  "none",
] as const;
export type RelayAvailability = (typeof RELAY_AVAILABILITIES)[number];

/** The badge text for each value, on the site and in the admin. */
export const RELAY_AVAILABILITY_LABELS: Record<Exclude<RelayAvailability, "none">, string> = {
  out: "Out",
  doubtful: "Doubtful",
  questionable: "Questionable",
  active: "Active",
  no_designation: "No injury designation",
  questionable_return: "Questionable to return",
  practice_dnp: "Did not practice",
  practice_limited: "Limited in practice",
  practice_full: "Full practice",
  activated: "Activated to roster",
  elevated: "Elevated from practice squad",
  return_designated: "Designated to return",
  ir: "Injured reserve",
  pup: "PUP list",
  released: "Released",
  signed: "Signed",
  traded: "Traded",
  suspended: "Suspended",
  waived: "Waived",
  out_season: "Out for the season",
  sidelined: "Expected to miss time",
};

/** The values that are a team's official status for one game. Only these carry a week. */
const GAME_DESIGNATIONS: ReadonlySet<string> = new Set([
  "out",
  "doubtful",
  "questionable",
  "active",
  "no_designation",
]);

/** The label of a stored value, or null for none and for a word this code does not know. */
export function relayAvailabilityLabel(availability: string | null | undefined): string | null {
  if (!availability || !Object.hasOwn(RELAY_AVAILABILITY_LABELS, availability)) return null;
  return RELAY_AVAILABILITY_LABELS[availability as keyof typeof RELAY_AVAILABILITY_LABELS];
}

/**
 * A Relay's week runs to Tuesday 9 AM Eastern, so a Monday post about next
 * Sunday carries last week's number. A post from Monday before 6 PM or Tuesday
 * before 9 AM Eastern therefore shows its status without a week.
 */
function weekIsInDoubt(postedAt: string): boolean {
  if (Number.isNaN(new Date(postedAt).getTime())) return true;
  const { weekday, hour } = easternParts(postedAt);
  return (weekday === 1 && hour < 18) || (weekday === 2 && hour < 9);
}

/**
 * The one status badge of a Relay, as one string, or null when it has none. A
 * game status reads "Out, Week 16"; every other status stands alone.
 */
export function relayStatusBadge(
  availability: string | null | undefined,
  week: number | null,
  postedAt: string,
): string | null {
  const label = relayAvailabilityLabel(availability);
  if (!label) return null;
  if (week === null || !GAME_DESIGNATIONS.has(availability as string) || weekIsInDoubt(postedAt)) return label;
  return `${label}, Week ${week}`;
}

export const RELAY_STATUSES = ["published", "hidden", "retracted"] as const;
export type RelayStatus = (typeof RELAY_STATUSES)[number];

/** Limits enforced in code, and the same 20 to 240 the database CHECK carries.
 * The PROMPT asks for a narrower 40 to 220, so a model headline that lands just
 * outside its own range is still storable and an admin edit has room. */
export const RELAY_HEADLINE_MIN = 20;
export const RELAY_HEADLINE_MAX = 240;
export const RELAY_MAX_FACTS = 6;
/** 32 so a trade side fits: "Washington Commanders receives" is 29. */
export const RELAY_FACT_LABEL_MAX = 32;
export const RELAY_FACT_VALUE_MAX = 80;

export interface RelayFact {
  label: string;
  value: string;
}

/** The `relay` object the classify call returns, after normalization. */
export interface RelayExtraction {
  headline: string;
  kind: RelayKind;
  facts: RelayFact[];
  timeline: string | null;
  availability: RelayAvailability;
}

export type RelayRow = Database["public"]["Tables"]["relays"]["Row"];
export type RelayInsert = Database["public"]["Tables"]["relays"]["Insert"];

/** Plain-language label for a kind, for chips and the admin filters. */
export const RELAY_KIND_LABELS: Record<RelayKind, string> = {
  injury: "Injury",
  transaction: "Transaction",
  contract: "Contract",
  suspension: "Suspension",
  depth_chart: "Depth chart",
  coaching: "Coaching",
  performance: "Performance",
  draft: "Draft",
  legal: "Legal",
  other: "News",
};

export function isRelayKind(value: unknown): value is RelayKind {
  return typeof value === "string" && (RELAY_KINDS as readonly string[]).includes(value);
}

export function isRelayAvailability(value: unknown): value is RelayAvailability {
  return (
    typeof value === "string" &&
    (RELAY_AVAILABILITIES as readonly string[]).includes(value)
  );
}

export function isRelayStatus(value: unknown): value is RelayStatus {
  return typeof value === "string" && (RELAY_STATUSES as readonly string[]).includes(value);
}

/** Parse the stored facts jsonb back into typed pairs, dropping malformed entries. */
export function parseRelayFacts(value: unknown): RelayFact[] {
  if (!Array.isArray(value)) return [];
  const out: RelayFact[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const label = (entry as { label?: unknown }).label;
    const val = (entry as { value?: unknown }).value;
    if (typeof label !== "string" || typeof val !== "string") continue;
    if (!label.trim() || !val.trim()) continue;
    out.push({ label: label.trim(), value: val.trim() });
    if (out.length >= RELAY_MAX_FACTS) break;
  }
  return out;
}
