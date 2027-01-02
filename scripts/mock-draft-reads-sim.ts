/**
 * How good the drafter's three reads are, measured on whole simulated drafts: who is likely
 * gone before the next pick, which positions run thin, and the win now or later needle.
 *
 * Reads the player files scripts/mock-draft-cpu-sim.ts keeps, so make those first. No
 * database and no writes. Room ids are fixed for a seed, so a number only moves when the
 * code, the seed or the players do.
 *
 *   npm run sim:mock-draft-cpu -- --drafts=1 --parts=checks --pools=folder
 *   npx tsx scripts/mock-draft-reads-sim.ts --pools=folder [options]
 *     --drafts=20      drafts for each format
 *     --parts=a,b      gone, thin, window. Default: all
 *     --orders=a,b     snake, snake_3rr, linear. Default: snake
 *     --people=1       every second team drafts by ADP, as people often do, and not by the computer
 *     --ratio=1.25 --share=0.5  other limits for running thin
 *     --rookies=0      leave rookie picks out
 *     --seed=7         other rooms, with the modes dealt at random
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chooseCpuPick } from "@/lib/mock-draft/cpu";
import { CPU_MODES } from "@/lib/mock-draft/cpu-modes";
import { DEFAULT_CPU_WEIGHTS } from "@/lib/mock-draft/cpu-weights";
import { GONE_RULE, goneBefore, nextTurnOf, rankedPool, type GoneLevel, type GoneRule } from "@/lib/mock-draft/gone-before";
import { roundForPick, seatForRoomPick } from "@/lib/mock-draft/order";
import type { RosterPosition } from "@/lib/mock-draft/roster-shape";
import { positionSupply, requiredStarters, starterNeed } from "@/lib/mock-draft/starter-need";
import { supplyLevel, type SupplyLevel } from "@/lib/mock-draft/supply-level";
import { teamAges } from "@/lib/mock-draft/team-window";
import {
  savedPickFields,
  type DraftOrderType,
  type FormatChoice,
  type LineupSlots,
  type PoolEntry,
  type RoomPick,
} from "@/lib/mock-draft/types";

interface Data {
  format: FormatChoice;
  lineup: LineupSlots;
  entries: PoolEntry[];
}

function option(name: string, fallback: string): string {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
}

const TEAMS = 12;
const ROUNDS = 20;
const DRAFTS = Number(option("drafts", "20"));
const PARTS = option("parts", "gone,thin,window").split(",");
const ORDERS = option("orders", "snake").split(",") as DraftOrderType[];
const PEOPLE = option("people", "0") === "1";
const ROOKIES = option("rookies", "1") === "1";
const SEED = Number(option("seed", "0"));
const THIN = { ratio: Number(option("ratio", "1.25")), share: Number(option("share", "0.5")) };
const MODES = CPU_MODES.map((mode) => mode.slug);

const percent = (part: number, whole: number) => (whole ? `${((100 * part) / whole).toFixed(0)}%` : "none");
const at = (list: readonly number[], share: number) =>
  [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] ?? NaN;

/** A small seeded generator, so a run can be repeated. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Someone who goes down the ADP list, skips a position he is full at, and sometimes takes the next man. */
function personPick(board: readonly PoolEntry[], mine: readonly RoomPick[], need: Record<RosterPosition, number>, roll: () => number) {
  const have = (position: string) => mine.filter((pick) => pick.kind === "player" && pick.position === position).length;
  const open = board
    .filter((entry) => entry.kind === "player" && entry.adp !== null && entry.position in need)
    .filter((entry) => {
      if (entry.kind !== "player") return false;
      const spots = Math.ceil(need[entry.position as RosterPosition]);
      const spare = entry.position === "QB" || entry.position === "TE" ? 1 : 4;
      return have(entry.position) < spots + spare;
    })
    .sort((a, b) => (a.kind === "player" && b.kind === "player" ? a.adp! - b.adp! : 0));
  const turn = roll();
  return open[turn < 0.5 ? 0 : turn < 0.75 ? 1 : turn < 0.9 ? 2 : 3] ?? open[0];
}

function play(data: Data, draft: number, order: DraftOrderType) {
  const roomId = `reads-${SEED ? `${SEED}-` : ""}${data.format.slug}-${order}-${draft}`;
  const pool = ROOKIES ? data.entries : data.entries.filter((entry) => entry.kind === "player");
  const need = starterNeed(data.lineup, data.format.isSuperflex);
  const roll = random(SEED * 1000 + draft + 1);
  const deal = random(SEED * 1000 + draft + 501);
  const dealt = Array.from({ length: TEAMS }, () => MODES[Math.floor(deal() * MODES.length)]);
  const modeOf = (seat: number) => (SEED ? dealt[seat - 1] : MODES[(seat + draft) % MODES.length]);
  const picks: RoomPick[] = [];
  for (let pickNo = 1; pickNo <= TEAMS * ROUNDS; pickNo += 1) {
    const seat = seatForRoomPick(pickNo, TEAMS, order);
    let entry: PoolEntry | undefined;
    if (PEOPLE && seat % 2 === 0) {
      const taken = new Set(picks.map((pick) => pick.entryId));
      entry = personPick(
        pool.filter((candidate) => !taken.has(candidate.entryId)),
        picks.filter((pick) => pick.seat === seat),
        need,
        roll,
      );
    }
    entry ??= chooseCpuPick({
      roomId,
      kind: "dynasty-startup",
      pickNo,
      seat,
      settings: { teams: TEAMS, rounds: ROUNDS, lineup: data.lineup, draftOrder: order },
      format: data.format,
      pool,
      picks,
      weights: DEFAULT_CPU_WEIGHTS,
      plan: modeOf(seat),
    })?.entry;
    if (!entry) throw new Error(`${roomId}: no pick at ${pickNo}`);
    picks.push({
      ...savedPickFields(entry),
      pickNo,
      round: roundForPick(pickNo, TEAMS),
      seat,
      seq: pickNo,
      pickedAt: "",
      madeBy: "computer",
      changed: false,
    });
  }
  return { picks, pool, modeOf };
}

type Tally = Record<GoneLevel, { said: number; gone: number }>;
const newTally = (): Tally => ({ likely: { said: 0, gone: 0 }, maybe: { said: 0, gone: 0 }, safe: { said: 0, gone: 0 } });
const RULES: [string, GoneRule][] = [
  ["in use", GONE_RULE],
  ["rank only", { ...GONE_RULE, adpShare: 0 }],
  ["half adp", { ...GONE_RULE, adpShare: 0.5 }],
  ["no need step", { ...GONE_RULE, full: 0 }],
  ["no out step", { ...GONE_RULE, out: 0 }],
  ["no wait step", { ...GONE_RULE, waits: 0 }],
  ["wait step 0.15", { ...GONE_RULE, waits: 0.15 }],
  ["wait step 0.45", { ...GONE_RULE, waits: 0.45 }],
  ["wait step 0.6", { ...GONE_RULE, waits: 0.6 }],
  ["safe from 1.75", { ...GONE_RULE, maybe: 1.75 }],
];

const files = readdirSync(option("pools", ".")).filter((name) => /^dynasty-.*-12\.json$/.test(name));
if (files.length === 0) throw new Error("no player files: see the top of this script");
const all = new Map(RULES.map(([name]) => [name, newTally()]));
const byStage = new Map<string, Tally>();
/** By rule, position and number of quarterbacks started. */
const byPosition = new Map<string, Tally>();
const gaps: { mode: string; held: number; gap: number }[] = [];

for (const order of ORDERS) {
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(option("pools", "."), file), "utf8")) as Data;
    const need = starterNeed(data.lineup, data.format.isSuperflex);
    const required = requiredStarters(data.lineup, data.format.isSuperflex);
    const own = newTally();
    const turns = new Map<RosterPosition, { first: number[]; changes: number; thinThenPlenty: number; drafts: number; seen: Record<SupplyLevel, number[]> }>();
    for (let draft = 0; draft < DRAFTS; draft += 1) {
      const { picks, pool, modeOf } = play(data, draft, order);
      const ranked = rankedPool(pool, TEAMS);
      const positionOf = new Map(pool.flatMap((entry) => (entry.kind === "player" ? [[entry.entryId, entry.position] as const] : [])));
      const pickNoOf = new Map(picks.flatMap((pick) => (pick.kind === "player" ? [[pick.entryId, pick] as const] : [])));
      const levels = new Map<RosterPosition, SupplyLevel>();
      for (let made = 0; made < picks.length; made += 1) {
        const sofar = picks.slice(0, made);
        if (PARTS.includes("gone")) {
          // The team on the clock, and one that is somewhere in its wait.
          const clock = seatForRoomPick(made + 1, TEAMS, order);
          for (const seat of [clock, ((clock + draft) % TEAMS) + 1]) {
            const turn = nextTurnOf({ seat, picks: sofar, teams: TEAMS, rounds: ROUNDS, draftOrder: order });
            if (!turn) continue;
            for (const [name, rule] of RULES) {
              for (const [id, level] of goneBefore({ ranked, picks: sofar, seats: turn.seats, need, rule })) {
                const pick = pickNoOf.get(id);
                // The one this team takes now says nothing about the others.
                if (pick && pick.seat === seat && pick.pickNo <= made + 1) continue;
                const gone = Boolean(pick && pick.pickNo < turn.pickNo);
                const stage = made < 60 ? "rounds 1 to 5" : made < 120 ? "rounds 6 to 10" : "rounds 11 to 20";
                const stages = byStage.get(stage) ?? newTally();
                byStage.set(stage, stages);
                const spot = `${name}, ${positionOf.get(id)} with ${required.QB} QB`;
                const spots = byPosition.get(spot) ?? newTally();
                byPosition.set(spot, spots);
                for (const tally of name === "in use" ? [all.get(name)!, own, stages, spots] : [all.get(name)!, spots]) {
                  tally[level].said += 1;
                  if (gone) tally[level].gone += 1;
                }
              }
            }
          }
        }
        if (PARTS.includes("thin")) {
          const taken = new Set(sofar.map((pick) => pick.entryId));
          const board = pool.filter((entry) => !taken.has(entry.entryId));
          for (const supply of positionSupply({ pool, board, picks: sofar, teams: TEAMS, need: required })) {
            const level = supplyLevel(supply, THIN);
            const held = levels.get(supply.position);
            const seen = turns.get(supply.position) ?? {
              first: [], changes: 0, thinThenPlenty: 0, drafts: 0, seen: { set: [], plenty: [], thin: [], last: [], none: [] },
            };
            turns.set(supply.position, seen);
            if (held === undefined) seen.drafts += 1;
            if (held !== undefined && held !== level) {
              seen.changes += 1;
              if (held === "thin" && level === "plenty") seen.thinThenPlenty += 1;
              seen.seen[level].push(made);
              if (level === "thin" && held === "plenty") seen.first.push(made);
            }
            levels.set(supply.position, level);
          }
        }
      }
      if (PARTS.includes("window")) {
        for (const held of [3, 5, 8, 12, 20]) {
          const sofar = picks.slice(0, held * TEAMS);
          const ages = teamAges(pool, sofar, TEAMS);
          const room = [...ages.values()].reduce((sum, { age }) => sum + age, 0) / ages.size;
          for (const [seat, { age }] of ages) gaps.push({ mode: modeOf(seat), held, gap: age - room });
        }
      }
    }
    if (PARTS.includes("gone")) {
      console.log(
        `${data.format.displayName}, ${order}: likely gone went ${percent(own.likely.gone, own.likely.said)} of ${own.likely.said}, ` +
          `could go ${percent(own.maybe.gone, own.maybe.said)}, should be there stayed ${percent(own.safe.said - own.safe.gone, own.safe.said)} of ${own.safe.said}`,
      );
    }
    for (const [position, seen] of turns) {
      const say = (level: SupplyLevel) =>
        `${level} ${(seen.seen[level].length / seen.drafts).toFixed(2)} times, middle pick ${at(seen.seen[level], 0.5) || "none"}`;
      console.log(
        `  ${data.format.displayName}, ${order}, ${position}: earliest thin ${Math.min(...seen.first, 999)}; ${say("thin")}; ${say("last")}; ${say("none")}; ` +
          `${say("set")}; back to plenty ${(seen.thinThenPlenty / seen.drafts).toFixed(2)}`,
      );
    }
  }
}

if (PARTS.includes("gone")) {
  const line = (name: string, tally: Tally) =>
    `  ${name}: likely gone went ${percent(tally.likely.gone, tally.likely.said)} of ${tally.likely.said}; could go went ${percent(tally.maybe.gone, tally.maybe.said)} of ${tally.maybe.said}; should be there stayed ${percent(tally.safe.said - tally.safe.gone, tally.safe.said)} of ${tally.safe.said}`;
  console.log(`\nEvery format together, ${files.length * DRAFTS * ORDERS.length} drafts`);
  for (const [name, tally] of all) console.log(line(name, tally));
  for (const [name, tally] of byStage) console.log(line(name, tally));
  for (const [name, tally] of [...byPosition].sort()) if (/^(in use|.*wait step)/.test(name)) console.log(line(name, tally));
}
if (PARTS.includes("window")) {
  for (const held of [3, 5, 8, 12, 20]) {
    console.log(`\nAfter ${held} picks each, years over the room's age at the 10, 25, 50, 75 and 90 percent marks`);
    for (const mode of MODES) {
      const list = gaps.filter((one) => one.held === held && one.mode === mode).map((one) => one.gap);
      const cuts = [0.5, 0.75, 1, 1.25].map(
        (cut) => `${cut}: older ${percent(list.filter((gap) => gap >= cut).length, list.length)}, younger ${percent(list.filter((gap) => gap <= -cut).length, list.length)}`,
      );
      console.log(`  ${mode}: ${[0.1, 0.25, 0.5, 0.75, 0.9].map((share) => at(list, share).toFixed(2)).join(", ")}; cut ${cuts.join("; ")}`);
    }
  }
}
