/**
 * How the computer teams draft, measured on today's real players.
 *
 * Plays whole mock drafts with a computer in every seat and prints, for each mode, the
 * roster shape, age, projected points, hurt players and rookie picks, then where hurt
 * players go, how soon a falling player is taken, and how alike the teams are. Reads
 * the database and writes nothing to it. Room ids are fixed, so a number only moves
 * when the code or the players do.
 *
 *   npm run sim:mock-draft-cpu -- [options]
 *     --drafts=30       drafts for each setup
 *     --formats=a,b     format slugs. Default: one quarterback, superflex and both with
 *                       tight end premium
 *     --teams=12        teams in a room
 *     --order=snake     snake, snake_3rr or linear, in every part
 *     --rounds=20,25    draft lengths in the shape part
 *     --parts=a,b       early, shape, bench, checks, starters, lineups, injury, fall, overlap.
 *                       Default: all of those. print shows one draft pick by pick
 *     --room=name       the room the print part plays. A real room's id plays that room again
 *     --seats=a,b       the mode of each seat in the print part, in order
 *     --lineup=TE:2     lineup changes for the print part
 *     --kickers=1       start a kicker and a defense too
 *     --names=a,b       players whose average pick the injury part always prints
 *     --set=now         now, before (the numbers before MD-T115) or both
 *     --change=a:1,b:2  try other numbers, by their path in the weights. A path starting with
 *                       "all." is set in every mode, such as all.patience:0.5
 *     --pools=folder    keep the players read in this folder and use them again
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMissedGameStatus } from "@/lib/injury-history/levels";
import { readPlayerInjuries } from "@/lib/injury-history/read";
import { addInjuries, injuryClass, isOutNow } from "@/lib/mock-draft/availability";
import { chooseCpuPick, type CpuPick } from "@/lib/mock-draft/cpu";
import { CPU_MODES } from "@/lib/mock-draft/cpu-modes";
import { FIRST_CPU_WEIGHTS } from "@/lib/mock-draft/cpu-modes/first-numbers-fixture";
import { DEFAULT_CPU_WEIGHTS, withWeight, type RoomCpuWeights } from "@/lib/mock-draft/cpu-weights";
import { resolveRoomCpu } from "@/lib/mock-draft/cpu-plans";
import { getKind } from "@/lib/mock-draft/kinds";
import { roundForPick, seatForRoomPick } from "@/lib/mock-draft/order";
import { createPoolLoaders, readShortInjuriesHeal, resolvePoolProjectionSource } from "@/lib/mock-draft/pool-loader";
import { nextRookieClassYear } from "@/lib/mock-draft/rookie-picks";
import { buildTeamRoster } from "@/lib/mock-draft/roster";
import {
  savedPickFields,
  type DraftOrderType,
  type FormatChoice,
  type LineupSlots,
  type PlayerEntry,
  type PoolEntry,
  type RoomPick,
} from "@/lib/mock-draft/types";
import { getServiceClient } from "./_supabase";

const TEAMS = Number(option("teams", "12")) as 10 | 12 | 14 | 16;
const ORDER = option("order", "snake") as DraftOrderType;
const EARLY = 10;
const KICKERS = option("kickers", "0") === "1";
const MODES = CPU_MODES.map((mode) => mode.slug);
const nameOf = (slug: string) => CPU_MODES.find((mode) => mode.slug === slug)?.label ?? slug;

interface Data {
  format: FormatChoice;
  lineup: LineupSlots;
  entries: PoolEntry[];
  /** Projected points this season, by player id. */
  proj: Record<string, number | null>;
}

function option(name: string, fallback: string): string {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
}

const mean = (list: readonly number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN);
const show = (n: number, digits = 1) => (Number.isNaN(n) ? "none" : n.toFixed(digits));
const percent = (share: number) => (Number.isNaN(share) ? "none" : `${(100 * share).toFixed(0)}%`);

async function readPools(slugs: readonly string[], folder: string): Promise<Data[]> {
  const kept = (slug: string) => join(folder, `${slug}-${TEAMS}${KICKERS ? "-kickers" : ""}.json`);
  if (folder && slugs.every((slug) => existsSync(kept(slug)))) {
    return slugs.map((slug) => JSON.parse(readFileSync(kept(slug), "utf8")) as Data);
  }
  const db = getServiceClient();
  const kind = getKind("dynasty-startup")!;
  const projectionSource = await resolvePoolProjectionSource(db);
  const loaders = createPoolLoaders(db);
  const formats = await kind.formats(loaders);
  const out: Data[] = [];
  for (const slug of slugs) {
    const format = formats.find((candidate) => candidate.slug === slug);
    if (!format) throw new Error(`format not offered: ${slug}. Offered: ${formats.map((f) => f.slug).join(", ")}`);
    const lineup = { ...kind.defaultLineup(format), ...(KICKERS ? { K: 1, DEF: 1 } : {}) };
    const now = new Date();
    const snapshot = await kind.buildPool(
      {
        formatSlug: slug,
        teams: TEAMS,
        lineup,
        rookiePicks: true,
        rookieRounds: 4,
        rookieClassYear: nextRookieClassYear(now, null),
        projectionSource,
      },
      loaders,
      now,
    );
    const ids = snapshot.entries.flatMap((entry) => (entry.kind === "player" ? [entry.playerId] : []));
    const injuries = await readPlayerInjuries(db, ids);
    const shortHeal = await readShortInjuriesHeal(db, now, kind.cpuProfile.rules.lateSeasonWeek);
    const proj: Data["proj"] = {};
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("draft_value_targets")
        .select("player_id, projected_points")
        .eq("format_slug", slug)
        .order("player_id")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const row of data) proj[row.player_id] = row.projected_points === null ? null : Number(row.projected_points);
      if (data.length < 1000) break;
    }
    const entries = addInjuries(snapshot.entries, injuries, shortHeal);
    const unknown = entries.filter((entry) => entry.kind === "player" && entry.injuryUnknown).length;
    console.log(`${slug}: ${ids.length} players, injuries not known for ${unknown}, short injuries heal: ${shortHeal}`);
    const data: Data = { format, lineup, entries, proj };
    if (folder) writeFileSync(kept(slug), JSON.stringify(data));
    out.push(data);
  }
  return out;
}

interface DraftInput {
  data: Data;
  weights: RoomCpuWeights;
  roomId: string;
  rounds: number;
  pool: readonly PoolEntry[];
  modeOf(seat: number): string;
  /** Stop after this pick. */
  until?: number;
  /** A player nobody may take before a pick. */
  held?: { entryId: string; release: number };
  onPick?(pickNo: number, seat: number, choice: CpuPick): void;
}

function playDraft(input: DraftInput): RoomPick[] {
  const { data, weights, roomId, rounds, pool, modeOf, held } = input;
  const without = held ? pool.filter((entry) => entry.entryId !== held.entryId) : pool;
  const picks: RoomPick[] = [];
  for (let pickNo = 1; pickNo <= Math.min(input.until ?? Infinity, TEAMS * rounds); pickNo += 1) {
    const seat = seatForRoomPick(pickNo, TEAMS, ORDER);
    const choice = chooseCpuPick({
      roomId,
      kind: "dynasty-startup",
      pickNo,
      seat,
      settings: { teams: TEAMS, rounds, lineup: data.lineup, draftOrder: ORDER },
      format: data.format,
      pool: held && pickNo < held.release ? without : pool,
      picks,
      weights,
      plan: modeOf(seat),
    });
    if (!choice) throw new Error(`${roomId}: no pick at ${pickNo}`);
    picks.push({
      ...savedPickFields(choice.entry),
      pickNo,
      round: roundForPick(pickNo, TEAMS),
      seat,
      seq: pickNo,
      pickedAt: "",
      madeBy: "computer",
      changed: false,
    });
    input.onPick?.(pickNo, seat, choice);
    if (held && choice.entry.entryId === held.entryId) break;
  }
  return picks;
}

const ELIGIBLE: readonly [keyof LineupSlots, readonly string[]][] = [
  ["QB", ["QB"]],
  ["RB", ["RB"]],
  ["WR", ["WR"]],
  ["TE", ["TE"]],
  ["FLEX", ["RB", "WR", "TE"]],
  ["SUPER_FLEX", ["QB", "RB", "WR", "TE"]],
];

function lineupPoints(players: readonly PlayerEntry[], lineup: LineupSlots, points: (p: PlayerEntry) => number): number {
  const left = [...players].sort((a, b) => points(b) - points(a));
  let sum = 0;
  for (const [slot, positions] of ELIGIBLE) {
    for (let i = 0; i < lineup[slot]; i += 1) {
      const at = left.findIndex((player) => positions.includes(player.position));
      if (at >= 0) sum += points(left.splice(at, 1)[0]);
    }
  }
  return sum;
}

const isPlayer = (entry: PoolEntry): entry is PlayerEntry => entry.kind === "player";
const isLong = (entry: PoolEntry) => injuryClass(entry) === "severe";
/** Listed out with something that heals sooner, or that is not an injury. */
const isShort = (entry: PlayerEntry) => isMissedGameStatus(entry.injury?.status) && !isLong(entry);
/** Four teams on each mode, moving round the seats from draft to draft. */
const mixedRoom = (draft: number) => (seat: number) => MODES[(seat + draft) % MODES.length];

function shapeReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const byId = new Map(data.entries.filter(isPlayer).map((entry) => [entry.entryId, entry]));
  for (const rounds of option("rounds", "20,25").split(",").map(Number)) {
    for (const rookies of [false, true]) {
      const pool = rookies ? data.entries : data.entries.filter(isPlayer);
      const teams = Array.from({ length: drafts }, (_, draft) => {
        const modeOf = mixedRoom(draft);
        const roomId = `shape-${data.format.slug}-${rounds}-${rookies}-${draft}`;
        const picks = playDraft({ data, weights, roomId, rounds, pool, modeOf });
        return Array.from({ length: TEAMS }, (_unused, i) => {
          const mine = picks.filter((pick) => pick.seat === i + 1);
          const early = mine.filter((pick) => pick.round <= EARLY).flatMap((pick) => byId.get(pick.entryId) ?? []);
          const players = mine.flatMap((pick) => byId.get(pick.entryId) ?? []);
          const healthy = mine.filter((pick) => {
            const entry = byId.get(pick.entryId);
            return entry !== undefined && !isOutNow(entry);
          });
          return {
            mode: modeOf(i + 1),
            count: (position: string) => players.filter((p) => p.position === position).length,
            rookies: mine.filter((pick) => pick.kind === "rookie_pick").length,
            full: buildTeamRoster(data.lineup, mine).openStarterCount === 0,
            healthyFull: buildTeamRoster(data.lineup, healthy).openStarterCount === 0,
            age: mean(early.flatMap((p) => p.ageDecimal ?? [])),
            projected: lineupPoints(players, data.lineup, (p) => data.proj[p.playerId] ?? 0),
            perGame: lineupPoints(players, data.lineup, (p) => p.stats?.pointsPerGame ?? 0),
            earlyLong: early.filter(isLong).length,
            earlyShort: early.filter(isShort).length,
            allLong: players.filter(isLong).length,
            allShort: players.filter(isShort).length,
            earlyQbs: early.slice(0, 8).filter((p) => p.position === "QB").length,
          };
        });
      }).flat();
      console.log(`\n${data.format.displayName}, ${rounds} rounds, rookie picks ${rookies ? "on" : "off"}`);
      for (const mode of MODES) {
        const own = teams.filter((team) => team.mode === mode);
        const count = (position: string) => {
          const counts = own.map((team) => team.count(position));
          return `${position} ${show(mean(counts))} (${Math.min(...counts)} to ${Math.max(...counts)})`;
        };
        const average = (read: (team: (typeof own)[number]) => number) => mean(own.map(read));
        console.log(
          `  ${nameOf(mode)}: ${["QB", "RB", "WR", "TE"].map(count).join(", ")}, rookie picks ${show(average((t) => t.rookies))}; ` +
            `age ${show(average((t) => t.age))}, projected ${show(average((t) => t.projected), 0)}, per game ${show(average((t) => t.perGame))}; ` +
            `long injuries in 10 rounds ${show(average((t) => t.earlyLong), 2)}, in all ${show(average((t) => t.allLong), 2)}; ` +
            `short in 10 rounds ${show(average((t) => t.earlyShort), 2)}, in all ${show(average((t) => t.allShort), 2)}; ` +
            `lineup full ${percent(average((t) => Number(t.full)))}, without hurt players ${percent(average((t) => Number(t.healthyFull)))}; ` +
            `quarterbacks in 8 rounds ${show(average((t) => t.earlyQbs))}`,
        );
      }
    }
  }
}

/** Picks a player has fallen past the later of his rank and ADP. */
const pastPrice = (entry: PlayerEntry, pickNo: number) => pickNo - Math.max(entry.overallRank, entry.adp ?? 0);

/** How the whole roster looks, and how often a team breaks a shape a person would keep. */
function benchReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const byId = new Map(data.entries.filter(isPlayer).map((entry) => [entry.entryId, entry]));
  const { lineup } = data;
  const superflex = lineup.SUPER_FLEX > 0;
  const starters: Record<string, number> = { QB: lineup.QB + lineup.SUPER_FLEX, TE: lineup.TE };
  for (const rounds of option("rounds", "20,25").split(",").map(Number)) {
    for (const rookies of [false, true]) {
      const pool = rookies ? data.entries : data.entries.filter(isPlayer);
      console.log(`\n${data.format.displayName}, ${rounds} rounds, rookie picks ${rookies ? "on" : "off"}: the whole roster`);
      const tally = new Map(MODES.map((mode) => [mode, { teams: 0, counts: new Map<string, number[]>(), broken: new Map<string, number>(), late: new Map<string, number[]>(), runs: [] as string[] }]));
      for (let draft = 0; draft < drafts; draft += 1) {
        const modeOf = mixedRoom(draft);
        const roomId = `shape-${data.format.slug}-${rounds}-${rookies}-${draft}`;
        const picks = playDraft({ data, weights, roomId, rounds, pool, modeOf });
        for (let seat = 1; seat <= TEAMS; seat += 1) {
          const own = tally.get(modeOf(seat))!;
          own.teams += 1;
          const mine = picks.filter((pick) => pick.seat === seat);
          const have: Record<string, number> = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
          let before = "";
          let row = 0;
          let longest = 0;
          for (const pick of mine) {
            const position = pick.kind === "player" ? pick.position : "";
            const single = position === "TE" || (position === "QB" && (!superflex || have.QB >= starters.QB));
            row = single ? row + 1 : 0;
            longest = Math.max(longest, row);
            const entry = byId.get(pick.entryId);
            if (entry && position === before && position in starters && have[position] > starters[position]) {
              own.runs.push(`${entry.name} at ${pick.pickNo}, ${show(pastPrice(entry, pick.pickNo), 0)} past price`);
            }
            if (position === "K" || position === "DEF") own.late.set(position, [...(own.late.get(position) ?? []), pick.round]);
            if (position) have[position] += 1;
            before = position;
          }
          for (const [position, count] of Object.entries(have)) own.counts.set(position, [...(own.counts.get(position) ?? []), count]);
          const checks: [string, boolean][] = [
            [superflex ? "over 4 QB" : "over 3 QB", have.QB > (superflex ? 4 : 3)],
            ["over 3 TE", have.TE > 3],
            ["RB and WR past 1 to 2", have.RB > 2 * have.WR || have.WR > 2 * have.RB],
            ["under 4 RB or WR", rounds >= 20 && (have.RB < 4 || have.WR < 4)],
            ["3 single-slot picks in a row", longest >= 3],
          ];
          for (const [name, broken] of checks) own.broken.set(name, (own.broken.get(name) ?? 0) + Number(broken));
        }
      }
      for (const [mode, { teams, counts, broken, late, runs }] of tally) {
        const spread = [...counts].filter(([, list]) => Math.max(...list) > 0).map(([position, list]) => `${position} ${Math.min(...list)} to ${Math.max(...list)}`);
        const rounds = [...late].map(([position, list]) => `${position} in rounds ${Math.min(...list)} to ${Math.max(...list)}`);
        console.log(
          `  ${nameOf(mode)}, ${teams} teams: ${[...spread, ...rounds].join(", ")}; ` +
            [...broken].map(([name, count]) => `${name} ${count}`).join(", ") +
            `; same single-slot position twice in a row past a backup ${runs.length}${runs.length ? ` (${runs.slice(0, 4).join("; ")})` : ""}`,
        );
      }
    }
  }
}

/** Picks a team takes a player ahead of the earlier of his rank and ADP. */
const beforePrice = (entry: PlayerEntry, pickNo: number) => Math.min(entry.overallRank, entry.adp ?? Infinity) - pickNo;
/** Further ahead than this is a reach, in rounds. */
const REACH_ROUNDS = 1.5;
/** The last round in which a reach is counted. After it, ranks mean little. */
const REACH_UNTIL = 14;

/** Things a person would not do, counted over whole drafts: reaching, and spares before starters. */
function checksReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const spots: Record<string, number> = { QB: data.lineup.QB + data.lineup.SUPER_FLEX, TE: data.lineup.TE };
  const rooms: [string, (draft: number) => (seat: number) => string][] = [
    ["Mixed", mixedRoom],
    ...MODES.map((mode): [string, () => () => string] => [nameOf(mode), () => () => mode]),
  ];
  const best = pool.filter((entry) => !isOutNow(entry) && entry.injury?.level !== 3).slice(0, 3);
  console.log(`\n${data.format.displayName}, 20 rounds, rookie picks off, counts for each draft`);
  for (const [name, room] of rooms) {
    const tally = { reach: 0, forced: 0, spareQb: 0, spareTe: 0, bargains: 0, early: 0, stacks: 0 };
    const reached = new Map<string, number>();
    const latest = best.map(() => 0);
    for (let draft = 0; draft < drafts; draft += 1) {
      const have = Array.from({ length: TEAMS + 1 }, (): Record<string, number> => ({ QB: 0, TE: 0 }));
      const teammates = new Map<string, number>();
      playDraft({
        data, weights, roomId: `checks-${data.format.slug}-${draft}`, rounds: 20, pool, modeOf: room(draft),
        onPick: (pickNo, seat, { entry, explanation }) => {
          if (entry.kind !== "player") return;
          const top = best.indexOf(entry);
          if (top >= 0) latest[top] = Math.max(latest[top], pickNo);
          if (roundForPick(pickNo, TEAMS) <= REACH_UNTIL && beforePrice(entry, pickNo) > REACH_ROUNDS * TEAMS) {
            tally[explanation.mustFillStarter ? "forced" : "reach"] += 1;
            if (!explanation.mustFillStarter) reached.set(entry.name, (reached.get(entry.name) ?? 0) + 1);
          }
          if (entry.nflTeam) {
            const key = `${seat} ${entry.position} ${entry.nflTeam}`;
            teammates.set(key, (teammates.get(key) ?? 0) + 1);
            if (teammates.get(key) === 3) tally.stacks += 1;
          }
          if (!(entry.position in spots)) return;
          const own = have[seat];
          const spare = own[entry.position] >= spots[entry.position];
          if (spare && explanation.openStarters > 0) {
            tally[entry.position === "QB" ? "spareQb" : "spareTe"] += 1;
            if (explanation.reason === "value") tally.bargains += 1;
          }
          if (entry.position === "TE" && spare && roundForPick(pickNo, TEAMS) <= 6) tally.early += 1;
          own[entry.position] += 1;
        },
      });
    }
    const each = (count: number) => show(count / drafts, 2);
    console.log(
      `  ${name}: unforced reaches past ${REACH_ROUNDS * TEAMS} picks ${each(tally.reach)}, forced ${each(tally.forced)}; ` +
        `taken with a starting spot open: spare quarterbacks ${each(tally.spareQb)}, spare tight ends ${each(tally.spareTe)}, ` +
        `of these by the value rule ${each(tally.bargains)}; spare tight ends in 6 rounds ${each(tally.early)}; three at one position from one NFL team ${each(tally.stacks)}; ` +
        `latest pick of ${best.map((entry, i) => `${entry.name} ${latest[i]}`).join(", ")}` +
        (reached.size ? `; reached for ${[...reached].map(([who, count]) => `${who} ${count}`).join(", ")}` : ""),
    );
  }
}

/** "TE:2,QB:2" as lineup changes. */
const lineupChange = (text: string): Partial<LineupSlots> =>
  Object.fromEntries(text.split(",").filter(Boolean).map((part) => [part.split(":")[0], Number(part.split(":")[1])]));

/** One room, pick by pick, with the modes dealt as a real room deals them unless --seats lists them. */
function printReport(usual: Data, weights: RoomCpuWeights): void {
  const data = { ...usual, lineup: { ...usual.lineup, ...lineupChange(option("lineup", "")) } };
  const pool = data.entries.filter(isPlayer);
  const roomId = option("room", "print-1");
  const seats = Array.from({ length: TEAMS }, (_, i) => ({ seat: i + 1, plan: "mix" as const }));
  const { plans } = resolveRoomCpu({ roomId, kind: "dynasty-startup", override: null, teams: seats });
  const listed = option("seats", "").split(",").filter(Boolean);
  const modeOf = (seat: number) => listed[seat - 1] ?? plans.get(seat)!;
  const teams = seats.map(() => [] as string[]);
  console.log(`\n${data.format.displayName}, room ${roomId}, one draft pick by pick`);
  for (const { seat } of seats) console.log(`  Team ${seat}: ${nameOf(modeOf(seat))}`);
  playDraft({
    data, weights, roomId, rounds: 20, pool, modeOf,
    onPick: (pickNo, seat, { entry, explanation }) => {
      if ((pickNo - 1) % TEAMS === 0) console.log(`\nRound ${roundForPick(pickNo, TEAMS)}`);
      if (entry.kind !== "player") return;
      teams[seat - 1].push(`${entry.position}${entry.positionRank ?? ""}`);
      const injury = injuryClass(entry);
      const notes = [
        injury ? `${injury} injury, ${entry.injury?.bodyPart ?? "no part listed"}` : "",
        explanation.mustFillStarter ? "had to fill a spot" : "",
        explanation.reason === "value" ? "taken for value" : explanation.reason === "fall" ? "waited too long" : explanation.reason === "draw" ? "" : explanation.reason,
        beforePrice(entry, pickNo) > REACH_ROUNDS * TEAMS ? `REACH, ${show(beforePrice(entry, pickNo), 0)} ahead` : "",
        pastPrice(entry, pickNo) >= 2 * TEAMS ? `FELL ${show(pastPrice(entry, pickNo), 0)} past` : "",
      ].filter(Boolean);
      console.log(
        `${pickNo}. Team ${seat}, ${nameOf(modeOf(seat))}: ${entry.name}, ${entry.position}${entry.positionRank ?? ""}, ` +
          `age ${show(Math.floor(entry.ageDecimal ?? NaN), 0)}, rank ${entry.overallRank}, ADP ${entry.adp === null ? "none" : show(entry.adp, 0)}` +
          (notes.length ? ` (${notes.join("; ")})` : ""),
      );
    },
  });
  console.log("\nEach team in the order it picked");
  teams.forEach((team, i) => console.log(`  Team ${i + 1}, ${nameOf(modeOf(i + 1))}: ${team.join(" ")}`));
}

const ROOMS_TO_START: readonly { name: string; change: Partial<LineupSlots> }[] = [
  { name: "usual lineup", change: {} },
  { name: "two tight ends", change: { TE: 2 } },
  { name: "two quarterbacks", change: { QB: 2, SUPER_FLEX: 0 } },
  { name: "three backs", change: { RB: 3, FLEX: 1 } },
  { name: "four receivers", change: { WR: 4, FLEX: 1 } },
];

/** When every required starting spot is filled, who waits, and how far apart the rosters end. */
function startersReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const valueOf = new Map(pool.map((entry) => [entry.entryId, entry]));
  console.log(`\n${data.format.displayName}, filling the required starting spots, rookie picks off, 20 rounds`);
  for (const { name, change } of ROOMS_TO_START) {
    const lineup = { ...data.lineup, ...change };
    const need = { QB: lineup.QB + lineup.SUPER_FLEX, RB: lineup.RB, WR: lineup.WR, TE: lineup.TE };
    const positions = Object.keys(need) as (keyof typeof need)[];
    const done: number[] = [];
    const emptyAfter = { 8: 0, 10: 0 };
    const firsts = new Map(positions.map((p) => [p, [] as number[]]));
    const fills = new Map(positions.map((p) => [p, [] as number[]]));
    const counts = new Map(positions.map((p) => [p, [] as number[]]));
    const best = new Map(positions.map((p) => [p, [] as number[]]));
    const noBack = new Map(MODES.map((mode) => [mode, [] as number[]]));
    const shapes: number[] = [];
    const all = new Map<string, number>();
    let hoards = 0;
    for (let draft = 0; draft < drafts; draft += 1) {
      const roomId = `starters-${data.format.slug}-${draft}`;
      const have = Array.from({ length: TEAMS + 1 }, () => ({ QB: 0, RB: 0, WR: 0, TE: 0 }));
      const picks = playDraft({
        data: { ...data, lineup }, weights, roomId, rounds: 20, pool, modeOf: mixedRoom(draft),
        onPick: (_pickNo, seat, { entry }) => {
          if (entry.kind !== "player") return;
          const p = entry.position as keyof typeof need;
          // Two past the lineup's own spots while another team has nobody there.
          if ((p === "QB" || p === "TE") && have[seat][p] > need[p] && have.slice(1).some((team) => team[p] === 0)) hoards += 1;
          have[seat][p] += 1;
        },
      });
      const kinds = new Set<string>();
      for (let seat = 1; seat <= TEAMS; seat += 1) {
        const mine = picks.filter((pick) => pick.seat === seat && pick.kind === "player");
        let last = 0;
        for (const p of positions) {
          const at = mine.filter((pick) => pick.kind === "player" && pick.position === p);
          const filled = at[need[p] - 1]?.round ?? 21;
          last = Math.max(last, filled);
          firsts.get(p)!.push(at[0]?.round ?? 21);
          fills.get(p)!.push(filled);
          counts.get(p)!.push(at.length);
          best.get(p)!.push(Math.min(999, ...at.map((pick) => valueOf.get(pick.entryId)?.positionRank ?? 999)));
        }
        done.push(last);
        noBack.get(mixedRoom(draft)(seat))!.push(Number(firsts.get("RB")!.at(-1)! > 7));
        for (const after of [8, 10] as const) emptyAfter[after] += Number(last > after);
        const shape = positions.map((p) => counts.get(p)!.at(-1)).join("-");
        kinds.add(shape);
        all.set(shape, (all.get(shape) ?? 0) + 1);
      }
      shapes.push(kinds.size);
    }
    const teams = done.length;
    const spread = (list: readonly number[]) => [...new Set(list)].sort((a, b) => a - b).map((n) => `${n}: ${percent(mean(list.map((m) => Number(m === n))))}`).join(", ");
    console.log(
      `  ${name}, ${teams} teams: all required spots filled by round ${show(mean(done))} on average, latest ${Math.max(...done)}; ` +
        `one still empty after round 8 ${show((100 * emptyAfter[8]) / teams)}%, after round 10 ${show((100 * emptyAfter[10]) / teams)}%; ` +
        `two spares while a team had none ${hoards}; different roster shapes in a room ${show(mean(shapes))}, most common ${percent(Math.max(...all.values()) / teams)}; no back in 7 rounds: ${MODES.map((mode) => `${nameOf(mode)} ${percent(mean(noBack.get(mode)!))}`).join(", ")}`,
    );
    for (const p of positions) {
      const first = firsts.get(p)!;
      console.log(
        `    ${p}: first one round ${show(mean(first))} (latest ${Math.max(...first)}, after round 7 ${show(100 * mean(first.map((r) => Number(r > 7))))}%, after round 10 ${show(100 * mean(first.map((r) => Number(r > 10))))}%), ` +
          `spots filled round ${show(mean(fills.get(p)!))} (latest ${Math.max(...fills.get(p)!)}); best one ranked ${Math.max(...best.get(p)!)} at worst; ` +
          `held ${spread(counts.get(p)!)}`,
      );
    }
  }
}

/** Lineups that are not the usual one. The first is what the others are held against. */
const LINEUPS: readonly { name: string; change: Partial<LineupSlots>; rounds?: number }[] = [
  { name: "usual lineup", change: {} },
  { name: "two tight ends", change: { TE: 2 } },
  { name: "three flex", change: { FLEX: 3 } },
  { name: "two quarterbacks", change: { QB: 2, SUPER_FLEX: 0 } },
  { name: "kicker and defense", change: { K: 1, DEF: 1 } },
  { name: "30 rounds", change: {}, rounds: 30 },
];
/** A decent starter is inside the first teams x spots x this at his position, by FF Beacon rank. */
const DECENT = 1.5;

/** Whether every team fills an unusual lineup with decent starters, and when tight ends go. */
function lineupReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const byId = new Map(pool.map((entry) => [entry.entryId, entry]));
  console.log(`\n${data.format.displayName}, unusual lineups, rookie picks off, 20 rounds unless said`);
  for (const { name, change, rounds = 20 } of LINEUPS) {
    const lineup = { ...data.lineup, ...change };
    if (lineup.K > 0 && !pool.some((entry) => entry.position === "K")) continue;
    const spots: [string, number][] = [["QB", lineup.QB + lineup.SUPER_FLEX], ["RB", lineup.RB], ["WR", lineup.WR], ["TE", lineup.TE]];
    let teams = 0;
    let full = 0;
    const decent = new Map(spots.map(([position]) => [position, 0]));
    const counts = new Map<string, number[]>();
    const tightEnds: number[][] = [[], [], []];
    const gone = { 48: 0, 96: 0, 144: 0 };
    const late: number[] = [];
    const bestTightEnds: number[] = [];
    for (let draft = 0; draft < drafts; draft += 1) {
      const roomId = `lineup-${data.format.slug}-${draft}`;
      const picks = playDraft({ data: { ...data, lineup }, weights, roomId, rounds, pool, modeOf: mixedRoom(draft) });
      for (const at of [48, 96, 144] as const) {
        gone[at] += picks.filter((pick) => pick.pickNo <= at && pick.kind === "player" && pick.position === "TE").length / drafts;
      }
      for (let seat = 1; seat <= TEAMS; seat += 1) {
        const mine = picks.filter((pick) => pick.seat === seat);
        const players = mine.flatMap((pick) => byId.get(pick.entryId) ?? []);
        teams += 1;
        full += Number(buildTeamRoster(lineup, mine).openStarterCount === 0);
        for (const [position, spot] of spots) {
          const ranks = players.filter((p) => p.position === position).map((p) => p.positionRank ?? 999).sort((a, b) => a - b);
          decent.set(position, decent.get(position)! + Number((ranks[spot - 1] ?? 999) <= Math.ceil(TEAMS * spot * DECENT)));
          counts.set(position, [...(counts.get(position) ?? []), ranks.length]);
          if (position === "TE") bestTightEnds.push(ranks[0] ?? 999);
        }
        mine.filter((pick) => pick.kind === "player" && pick.position === "TE").slice(0, 3).forEach((pick, i) => tightEnds[i].push(pick.pickNo));
        for (const pick of mine) if (pick.kind === "player" && (pick.position === "K" || pick.position === "DEF")) late.push(pick.round);
      }
    }
    const poor = (line: number) => `${show(100 * mean(bestTightEnds.map((rank) => Number(rank > line))))}% past TE${line}`;
    const lines = [...new Set([1.2, 1.5, 1.5 * lineup.TE].map((share) => Math.floor(TEAMS * share)))];
    console.log(
      `  ${name}, ${teams} teams: full lineup ${percent(full / teams)}; best tight end ${lines.map(poor).join(", ")}; last starter decent ` +
        [...decent].map(([position, count]) => `${position} ${percent(count / teams)}`).join(", ") +
        `; roster ${[...counts].map(([position, list]) => `${position} ${show(mean(list))} (${Math.min(...list)} to ${Math.max(...list)})`).join(", ")}` +
        `; first, second and third tight end at pick ${tightEnds.map((list) => show(mean(list), 0)).join(", ")}; tight ends gone by pick 48, 96 and 144: ${Object.values(gone).map((n) => show(n)).join(", ")}` +
        (late.length ? `; K and DEF ${show(late.length / teams)} a team, rounds ${Math.min(...late)} to ${Math.max(...late)}` : ""),
    );
  }
}

function injuryReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const top = pool.filter((entry) => entry.overallRank <= 150);
  const groups: [string, (entry: PlayerEntry) => boolean][] = [
    ["long injury", isLong],
    ["short injury", isShort],
    ["high risk", (e) => !isLong(e) && !isShort(e) && e.injury?.level === 3],
    ["repeat", (e) => !isLong(e) && !isShort(e) && e.injury?.level === 2],
    ["healthy", (e) => injuryClass(e) === null && !e.injury?.level],
  ];
  console.log(`\n${data.format.displayName}, average pick less FF Beacon rank, top 150, in rooms of mixed modes and of one mode`);
  const names = option("names", "De'Von Achane,Drake Maye,Saquon Barkley").split(",");
  const stars = top.filter((entry, i) => names.includes(entry.name) || (i < 100 && (isLong(entry) || isShort(entry))));
  const rooms: [string, (draft: number) => (seat: number) => string][] = [
    ["Mixed", mixedRoom],
    ...MODES.map((mode): [string, () => () => string] => [nameOf(mode), () => () => mode]),
  ];
  for (const [name, room] of rooms) {
    const at = new Map<string, number[]>();
    for (let draft = 0; draft < drafts; draft += 1) {
      const roomId = `injury-${data.format.slug}-${name}-${draft}`;
      for (const pick of playDraft({ data, weights, roomId, rounds: 20, pool, modeOf: room(draft) })) {
        at.set(pick.entryId, [...(at.get(pick.entryId) ?? []), pick.pickNo]);
      }
    }
    const pickOf = (entry: PlayerEntry) => {
      const went = at.get(entry.entryId) ?? [];
      return mean([...went, ...Array<number>(drafts - went.length).fill(TEAMS * 20 + 1)]);
    };
    const fell = groups.map(
      ([group, test]) => `${group} ${show(mean(top.filter(test).map((entry) => pickOf(entry) - entry.overallRank)))}`,
    );
    console.log(`  ${name}: ${fell.join(", ")}`);
    console.log(
      `    ${stars.map((e) => `${e.name} (rank ${e.overallRank}, ${e.injury?.bodyPart ?? "no part listed"}) ${show(pickOf(e), 0)}`).join("; ")}`,
    );
  }
}

function fallReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const price = (entry: PlayerEntry) => Math.round(Math.max(entry.adp ?? 0, entry.overallRank));
  const targets = pool.filter(
    (e) => e.adp !== null && injuryClass(e) === null && (e.injury?.level ?? 0) < 2 && price(e) >= 8 && price(e) <= 70,
  );
  const trials = Math.max(2, Math.round(drafts / 10));
  for (const gap of [12, 24]) {
    const seen = new Map(MODES.map((mode) => [mode, { turns: 0, taken: 0 }]));
    const waits: number[] = [];
    /** Every team's answer on the first board he is back on, by mode and by what he is to it. */
    const asked = new Map<string, { teams: number; taken: number }>();
    for (const entry of targets) {
      for (let trial = 0; trial < trials; trial += 1) {
        const release = price(entry) + gap;
        const modeOf = mixedRoom(trial);
        let went = release + 60;
        const picks = playDraft({
          data,
          weights,
          roomId: `fall-${data.format.slug}-${entry.entryId}-${gap}-${trial}`,
          rounds: 20,
          pool,
          modeOf,
          held: { entryId: entry.entryId, release },
          until: release + 60,
          onPick: (pickNo, seat, choice) => {
            if (pickNo < release) return;
            const mode = seen.get(modeOf(seat))!;
            mode.turns += 1;
            if (choice.entry.entryId === entry.entryId) {
              mode.taken += 1;
              went = pickNo;
            }
          },
        });
        waits.push(went - release);
        for (let seat = 1; seat <= TEAMS; seat += 1) {
          const choice = chooseCpuPick({
            roomId: `fall-${data.format.slug}-${entry.entryId}-${gap}-${trial}`,
            kind: "dynasty-startup",
            pickNo: release,
            seat,
            settings: { teams: TEAMS, rounds: 20, lineup: data.lineup, draftOrder: ORDER },
            format: data.format,
            pool,
            picks: picks.slice(0, release - 1),
            weights,
            plan: modeOf(seat),
          })!;
          const found = choice.explanation.candidates.find((candidate) => candidate.entry.entryId === entry.entryId);
          const scorer = !found ? "low" : found.production >= 0.7 ? "top" : found.production >= 0.4 ? "middle" : "low";
          const key = `${nameOf(modeOf(seat))}, ${found?.slot ? "open spot" : "bench"}, ${scorer} scorer`;
          const tally = asked.get(key) ?? { teams: 0, taken: 0 };
          tally.teams += 1;
          if (choice.entry.entryId === entry.entryId) tally.taken += 1;
          asked.set(key, tally);
        }
      }
    }
    const byMode = MODES.map((mode) => `${nameOf(mode)} ${percent(seen.get(mode)!.taken / seen.get(mode)!.turns)}`);
    console.log(
      `\n${data.format.displayName}, a healthy player ${gap} picks past his rank and ADP, ${waits.length} tries: ` +
        `the next team takes him ${percent(mean(waits.map((wait) => Number(wait === 0))))}, longest wait ${Math.max(...waits)} picks. ` +
        `Chance on each turn: ${byMode.join(", ")}`,
    );
    for (const [key, { teams, taken }] of [...asked].sort()) console.log(`  ${key}: ${percent(taken / teams)} of ${teams}`);
  }
}

function overlapReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const rooms: [string, (draft: number) => (seat: number) => string][] = [
    ["mixed modes", mixedRoom],
    ...MODES.map((mode): [string, () => () => string] => [`all ${nameOf(mode)}`, () => () => mode]),
  ];
  for (const [name, room] of rooms) {
    const firsts: number[] = [];
    const takes: number[] = [];
    const shared: number[] = [];
    /** The first 10 players of each seat, room by room. */
    const early = Array.from({ length: TEAMS }, () => [] as Set<string>[]);
    for (let draft = 0; draft < Math.min(12, drafts); draft += 1) {
      const roomId = `overlap-${data.format.slug}-${draft}`;
      const modeOf = room(draft);
      const picks = playDraft({ data, weights, roomId, rounds: 20, pool, modeOf, until: 12 * TEAMS });
      early.forEach((rosters, i) =>
        rosters.push(new Set(picks.filter((pick) => pick.seat === i + 1 && pick.round <= EARLY).map((pick) => pick.entryId))),
      );
      for (const round of [1, 3, 5, 7, 9, 11]) {
        const choices = Array.from({ length: TEAMS }, (_, i) =>
          chooseCpuPick({
            roomId,
            kind: "dynasty-startup",
            pickNo: round * TEAMS + 1,
            seat: i + 1,
            settings: { teams: TEAMS, rounds: 20, lineup: data.lineup, draftOrder: ORDER },
            format: data.format,
            pool,
            picks: picks.slice(0, round * TEAMS),
            weights,
            plan: modeOf(i + 1),
          })!,
        );
        const wanted = choices.map((choice) => choice.explanation.candidates.slice(0, 3).map(({ entry }) => entry.entryId));
        takes.push(new Set(choices.map((choice) => choice.entry.entryId)).size);
        firsts.push(new Set(wanted.map(([first]) => first)).size);
        for (let a = 0; a < TEAMS; a += 1) {
          for (let b = a + 1; b < TEAMS; b += 1) shared.push(wanted[a].filter((id) => wanted[b].includes(id)).length / 3);
        }
      }
    }
    const same = early.flatMap((rosters) =>
      rosters.flatMap((one, a) => rosters.slice(a + 1).map((other) => [...one].filter((id) => other.has(id)).length)),
    );
    console.log(
      `\n${data.format.displayName}, ${name}: on the same board ${TEAMS} teams name ${show(mean(firsts), 2)} different first choices and would take ${show(mean(takes), 2)} different players, ` +
        `and two teams share ${percent(mean(shared))} of their top three. ` +
        `The same seat in two rooms shares ${show(mean(same))} of its first 10 players`,
    );
  }
}

/** When quarterbacks and tight ends go, and how alike the first 24 picks of two drafts are (MD-T138). */
function earlyReport(data: Data, weights: RoomCpuWeights, drafts: number): void {
  const pool = data.entries.filter(isPlayer);
  const { lineup } = data;
  const qbSpots = lineup.QB + lineup.SUPER_FLEX;
  const range = (list: readonly number[]) => {
    const sorted = [...list].sort((a, b) => a - b);
    const at = (share: number) => sorted[Math.floor((sorted.length - 1) * share)];
    return `${show(mean(list))} (${at(0)} to ${at(1)}, middle 80% ${at(0.1)} to ${at(0.9)})`;
  };
  const counted = (list: readonly number[]) =>
    [...new Set(list)].sort((a, b) => a - b).map((n) => `${n}: ${percent(mean(list.map((m) => Number(m === n))))}`).join(", ");
  const spreadOf = (list: readonly number[]) => Math.sqrt(mean(list.map((n) => (n - mean(list)) ** 2)));
  const names = (position: string) => pool.filter((entry) => entry.position === position).slice(0, 12);
  const went = new Map<string, number[]>();
  const perRound = { QB: Array<number>(10).fill(0), TE: Array<number>(10).fill(0) };
  const earlyQbs: number[] = [];
  const roundOneQbs: number[] = [];
  const earlyTes: number[] = [];
  const bunches: number[] = [];
  const streaks: number[] = [];
  /** The round of rounds 1 to 10 in which most went, the first of any that are level. */
  const heaviest: number[] = [];
  const nth = { first: [] as number[], second: [] as number[] };
  const firstTe: number[] = [];
  let shortTeams = 0;
  let firstQbPicks: number[] = [];
  const openings: string[][] = [];
  const why = new Map<string, number>();
  for (let draft = 0; draft < drafts; draft += 1) {
    const roomId = `early-${data.format.slug}-${TEAMS}-${draft}`;
    const seats = Array.from({ length: TEAMS }, (_, i) => ({ seat: i + 1, plan: "mix" as const }));
    const { plans } = resolveRoomCpu({ roomId, kind: "dynasty-startup", override: null, teams: seats });
    const picks = playDraft({ data, weights, roomId, rounds: 20, pool, modeOf: (seat) => plans.get(seat)!,
      onPick: (pickNo, _seat, { entry, explanation }) => {
        const round = roundForPick(pickNo, TEAMS);
        if (entry.kind !== "player" || entry.position !== "QB" || round > 8) return;
        const key = `${round} ${explanation.reason}`;
        why.set(key, (why.get(key) ?? 0) + 1 / drafts);
      },
    });
    const inRounds = (position: string, last: number) =>
      picks.filter((pick) => pick.round <= last && pick.kind === "player" && pick.position === position);
    for (const pick of picks) {
      went.set(pick.entryId, [...(went.get(pick.entryId) ?? []), pick.pickNo]);
      if (pick.kind === "player" && pick.round <= 10 && (pick.position === "QB" || pick.position === "TE")) {
        perRound[pick.position][pick.round - 1] += 1 / drafts;
      }
    }
    earlyQbs.push(inRounds("QB", 2).length);
    roundOneQbs.push(inRounds("QB", 1).length);
    earlyTes.push(inRounds("TE", 2).length);
    firstQbPicks = [...firstQbPicks, inRounds("QB", 20)[0]?.pickNo ?? 0];
    const spots = inRounds("QB", 10).map((pick) => pick.pickNo);
    /** The most quarterbacks in any six picks of rounds 1 and 2, and the most in a row in ten rounds. */
    bunches.push(Math.max(0, ...spots.filter((at) => at <= 2 * TEAMS).map((at) => spots.filter((n) => n >= at && n < at + 6 && n <= 2 * TEAMS).length)));
    streaks.push(Math.max(...spots.map((at) => { let n = 1; while (spots.includes(at + n)) n += 1; return n; })));
    const byRound = Array.from({ length: 10 }, (_, i) => spots.filter((at) => roundForPick(at, TEAMS) === i + 1).length);
    heaviest.push(byRound.indexOf(Math.max(...byRound)) + 1);
    for (let seat = 1; seat <= TEAMS; seat += 1) {
      const qbs = inRounds("QB", 20).filter((pick) => pick.seat === seat);
      nth.first.push(qbs[0]?.round ?? 21);
      nth.second.push(qbs[1]?.round ?? 21);
      firstTe.push(inRounds("TE", 20).find((pick) => pick.seat === seat)?.round ?? 21);
      shortTeams += Number(qbs.length < Math.max(1, qbSpots));
    }
    openings.push(picks.slice(0, 24).map((pick) => pick.entryId));
  }
  const shared: number[] = [];
  const sameSpot: number[] = [];
  openings.forEach((one, a) =>
    openings.slice(a + 1).forEach((other) => {
      shared.push(one.filter((id) => other.includes(id)).length);
      sameSpot.push(one.filter((id, i) => other[i] === id).length);
    }),
  );
  const pickLine = (entry: PlayerEntry) => {
    const list = went.get(entry.entryId) ?? [];
    return `${entry.name} (rank ${entry.overallRank}) ${show(mean(list))} spread ${show(spreadOf(list))} from ${Math.min(...list)} to ${Math.max(...list)}`;
  };
  console.log(`\n${data.format.displayName}, ${TEAMS} teams, quarterbacks and tight ends, ${drafts} drafts of dealt modes`);
  console.log(`  QBs by round 1 to 10: ${perRound.QB.map((n) => show(n)).join(", ")}`);
  console.log(`  why, by round: ${[...why].sort().map(([key, count]) => `${key} ${show(count)}`).join(", ")}`);
  console.log(`  TEs by round 1 to 10: ${perRound.TE.map((n) => show(n)).join(", ")}`);
  console.log(`  QBs in rounds 1 and 2: ${range(earlyQbs)}, inside 3 to 5 ${percent(mean(earlyQbs.map((n) => Number(n >= 3 && n <= 5))))}; ${counted(earlyQbs)}`);
  console.log(`  QBs in round 1: ${counted(roundOneQbs)}; most in any 6 picks of rounds 1 and 2: ${counted(bunches)}; most in a row in 10 rounds: ${counted(streaks)}; heaviest round of 10: ${counted(heaviest)}`);
  console.log(`  first QB at pick ${range(firstQbPicks)}`);
  console.log(`  each team's first QB, round: ${counted(nth.first)}; mean ${show(mean(nth.first))}`);
  console.log(`  each team's second QB, round: ${counted(nth.second)}; mean ${show(mean(nth.second))}`);
  console.log(`  teams short of ${Math.max(1, qbSpots)} QBs: ${shortTeams} of ${drafts * TEAMS}`);
  console.log(`  TEs in rounds 1 and 2: ${range(earlyTes)}; ${counted(earlyTes)}; each team's first TE, mean round ${show(mean(firstTe))}`);
  const top = went.get(names("TE")[0].entryId) ?? [];
  console.log(
    `  ${names("TE")[0].name}: first overall ${percent(mean(top.map((n) => Number(n === 1))))}, top 3 ${percent(mean(top.map((n) => Number(n <= 3))))}, round 1 ${percent(mean(top.map((n) => Number(n <= TEAMS))))}, ` +
      `by pick ${1.5 * TEAMS} ${percent(mean(top.map((n) => Number(n <= 1.5 * TEAMS))))}, latest ${Math.max(...top)}`,
  );
  console.log(
    `  first overall: ${[...went].map(([id, list]) => [pool.find((entry) => entry.entryId === id)!.name, mean(Array.from({ length: drafts }, (_, i) => Number(i < list.filter((n) => n === 1).length)))] as const).filter(([, share]) => share > 0).sort((a, b) => b[1] - a[1]).map(([name, share]) => `${name} ${percent(share)}`).join(", ")}`,
  );
  console.log(
    `  first 24 picks, two drafts share ${show(mean(shared))} players (most ${Math.max(...shared)}) and ${show(mean(sameSpot))} at the same pick (most ${Math.max(...sameSpot)}); ` +
      `pairs sharing 22 or more ${show(100 * mean(shared.map((n) => Number(n >= 22))), 2)}%`,
  );
  console.log(`  QBs: ${names("QB").map(pickLine).join("; ")}`);
  console.log(`  TEs: ${names("TE").slice(0, 6).map(pickLine).join("; ")}`);
}

const REPORTS = { early: earlyReport, shape: shapeReport, bench: benchReport, checks: checksReport, print: printReport, starters: startersReport, lineups: lineupReport, injury: injuryReport, fall: fallReport, overlap: overlapReport };

/** The numbers in use, with any --change laid over them. */
function numbersNow(): RoomCpuWeights {
  return option("change", "").split(",").filter(Boolean).reduce((weights, part) => {
    const [path, value] = part.split(":");
    const paths = path.startsWith("all.") ? MODES.map((mode) => `modes.${mode}.${path.slice(4)}`) : [path];
    return paths.reduce((next, at) => withWeight(next, at, Number(value)), weights);
  }, structuredClone(DEFAULT_CPU_WEIGHTS) as RoomCpuWeights);
}

async function main(): Promise<void> {
  const drafts = Number(option("drafts", "30"));
  const parts = option("parts", Object.keys(REPORTS).filter((part) => part !== "print").join(",")).split(",") as (keyof typeof REPORTS)[];
  const formats = option("formats", "dynasty-ppr-std,dynasty-ppr-sflex,dynasty-ppr-tep,dynasty-ppr-tep-sflex").split(",");
  const wanted = option("set", "now");
  const pools = await readPools(formats, option("pools", ""));
  const sets: [string, RoomCpuWeights][] = [
    ["before", FIRST_CPU_WEIGHTS],
    ["now", numbersNow()],
  ];
  for (const [name, weights] of sets) {
    if (wanted !== "both" && wanted !== name) continue;
    console.log(`\n==== Numbers: ${name}. ${drafts} drafts for each setup, ${TEAMS} teams, ${ORDER}`);
    for (const data of pools) for (const part of parts) REPORTS[part](data, weights, drafts);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
