/**
 * A made-up Game Plan, shown on the locked page. Static markup with no props on
 * purpose: it cannot take a BlueprintView, so nothing from a real report can
 * reach it. Players are described by role and never named, and nothing inside
 * is a control.
 */

import type { ReactNode } from "react";
import { BuyTag, CallTag } from "@/components/league-blueprint/call-tag";
import { PositionChip } from "@/components/position-chip";
import type { RosterCall } from "@/lib/league-blueprint/types";

const call = (kind: RosterCall, hard = false) => (
  <CallTag call={{ call: kind, strength: hard ? "hard" : null, note: null }} />
);

const PRIORITIES = [
  "Fix wide receiver: graded 3 of 10, 10th of 12 in value.",
  "Upgrade wide receiver: the lineup is 4.6 points a week short there.",
  "Set better lineups: 6.2 points a week left on the bench, 9th of 12.",
];

const PLAYERS: { name: string; position: string; value: string; tag: ReactNode; note: string }[] = [
  { name: "Veteran lead back, age 28", position: "RB", value: "4,180", tag: call("sell", true), note: "Aging and priced near his 90-day high." },
  { name: "Young lead back, age 23", position: "RB", value: "7,310", tag: call("build"), note: "The player this team is built on." },
  { name: "Starting tight end, age 26", position: "TE", value: "2,410", tag: call("hold"), note: "Priced near his 90-day low: do not sell now." },
  { name: "Second-year receiver on Fourth and Casserole", position: "WR", value: "4,330", tag: <BuyTag strength="hard" />, note: "Starts for you right away at your weakest position." },
];

const TRADES = [
  {
    title: "Example trade 1, pivot: one for one at a position you need",
    with: "With Fourth and Casserole",
    send: ["Veteran lead back, age 28 (RB, 4,180)"],
    get: ["Second-year receiver (WR, 4,330)"],
    value: "+150",
    wins: "+0.38",
    acceptance: "Likely",
    why: "They are 3.1 points a week short at running back, where you have depth to spare.",
  },
  {
    title: "Example trade 2, uptier: two pieces out, one difference-maker in",
    with: "With Two Minute Warnings",
    send: ["Third running back (RB, 2,960)", "Slot receiver (WR, 3,020)"],
    get: ["Top-ten receiver, age 24 (WR, 6,050)"],
    value: "+70",
    wins: "+0.22",
    acceptance: "Long shot",
    why: "You turn two part-time starters into one every-week starter and open a roster spot.",
  },
];

const LINEUP: { slot: string; player: string; value: string; tag: ReactNode }[] = [
  { slot: "Quarterback", player: "Pocket passer, age 27", value: "5,240", tag: call("hold") },
  { slot: "Running back", player: "Young lead back, age 23", value: "7,310", tag: call("build") },
  { slot: "Running back", player: "Veteran lead back, age 28", value: "4,180", tag: call("sell", true) },
  { slot: "Wide receiver", player: "Slot receiver, age 27", value: "3,020", tag: call("hold") },
];

const GRADES: [string, number][] = [
  ["Quarterback", 8],
  ["Running back", 9],
  ["Wide receiver", 3],
  ["Tight end", 6],
  ["Bench", 5],
  ["Draft capital", 4],
];

function Part({
  title,
  level: Heading,
  first = false,
  children,
}: {
  title: string;
  level: "h2" | "h3";
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`py-8 ${first ? "" : "border-t border-line-soft"}`}>
      <Heading className="ss-display text-[24px] text-ink sm:text-[28px]">{title}</Heading>
      {children}
    </section>
  );
}

function Side({ label, players }: { label: string; players: string[] }) {
  return (
    <div className="mt-3">
      <p className="ss-label text-ink-subtle">{label}</p>
      <ul role="list" className="mt-1 text-[15px] text-ink">
        {players.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

/** `standalone` is for a page whose h1 already names the example, so every heading moves up one level. */
export function ExampleGamePlan({ standalone = false }: { standalone?: boolean }) {
  const level = standalone ? "h2" : "h3";
  const TradeHeading = standalone ? "h3" : "h4";
  const Wrapper = standalone ? "div" : "section";
  return (
    <Wrapper aria-labelledby={standalone ? undefined : "example-title"} className={standalone ? "" : "ss-section mt-10"}>
      {!standalone && (
        <h2 id="example-title" tabIndex={-1} className="ss-display text-[32px] text-ink sm:text-[40px]">
          An example Game Plan
        </h2>
      )}
      <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
        This is a made-up team in a made-up 12-team dynasty league. Yours is written about your own roster.
      </p>
      <div className="mt-6 border border-dashed border-line px-4 py-2 sm:px-8">
        <p className="pt-4 text-[17px] text-ink">
          Gravel Road Kings, overall grade <span className="ss-display text-[44px]">6.1</span> out of 10, Contender.
        </p>

        <Part level={level} title="Example: the plan" first>
          <p className="mt-2 text-sm text-ink-muted">Three priorities, in order.</p>
          <ol className="mt-3 list-decimal space-y-2 pl-6 marker:font-mono">
            {PRIORITIES.map((line, i) => (
              <li key={line} className={i === 0 ? "text-lg font-bold text-ink" : "text-base text-ink-muted"}>
                {line}
              </li>
            ))}
          </ol>
        </Part>

        <Part level={level} title="Example: buy, sell, hold">
          <ul role="list" className="mt-3 divide-y divide-line-soft">
            {PLAYERS.map((p) => (
              <li key={p.name} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 basis-48 text-base font-medium text-ink">{p.name}</span>
                  <PositionChip position={p.position} />
                  <span className="ss-fig text-sm text-ink">
                    {p.value}
                    <span className="sr-only"> value</span>
                  </span>
                  {p.tag}
                </div>
                <p className="mt-1 text-sm text-ink-muted">{p.note}</p>
              </li>
            ))}
          </ul>
        </Part>

        <Part level={level} title="Example: trade strategy">
          <div className="mt-4 grid gap-8 lg:grid-cols-2">
            {TRADES.map((t) => (
              <article key={t.title} className="min-w-0">
                <TradeHeading className="text-lg font-bold text-ink">{t.title}</TradeHeading>
                <p className="mt-1 text-sm text-ink-muted">{t.with}</p>
                <Side label="You send" players={t.send} />
                <Side label="You get" players={t.get} />
                <dl className="mt-3 divide-y divide-line-soft border-t border-line-soft text-[15px]">
                  {[
                    ["Value change", t.value],
                    ["Projected wins change", t.wins],
                    ["Acceptance", t.acceptance],
                  ].map(([label, figure]) => (
                    <div key={label} className="flex justify-between gap-4 py-2">
                      <dt className="text-ink-muted">{label}</dt>
                      <dd className="ss-fig text-ink">{figure}</dd>
                    </div>
                  ))}
                  <div className="py-2">
                    <dt className="text-ink-muted">Why</dt>
                    <dd className="text-ink">{t.why}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </Part>

        <Part level={level} title="Example: who to call">
          <p className="mt-3 max-w-[65ch] text-[15px] leading-relaxed text-ink">
            <strong>Fourth and Casserole.</strong> They have wide receiver depth worth 4.4 points a week to you and
            need running back; you have the opposite.
          </p>
        </Part>

        <Part level={level} title="Example: starting lineup">
          <table className="ss-table mt-3">
            <caption className="sr-only">Example starting lineup: slot, player, value and call</caption>
            <thead>
              <tr>
                <th scope="col">Slot</th>
                <th scope="col">Player</th>
                <th scope="col">Value and call</th>
              </tr>
            </thead>
            <tbody>
              {LINEUP.map((row) => (
                <tr key={row.player}>
                  <th scope="row">{row.slot}</th>
                  <td>{row.player}</td>
                  <td>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="ss-fig">{row.value}</span>
                      {row.tag}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Part>

        <Part level={level} title="Example: grades by position">
          <ul role="list" className="mt-3">
            {GRADES.map(([group, grade]) => (
              <li key={group} className="flex items-center gap-3 py-1.5">
                <strong className="w-28 shrink-0 text-base text-ink">{group}</strong>
                <div className="ss-bar min-w-0 flex-1" aria-hidden="true">
                  <div className="ss-bar-fill" style={{ width: `${grade * 10}%` }} />
                </div>
                <span className="ss-display w-12 shrink-0 text-right text-4xl text-ink">
                  {grade}
                  <span className="sr-only"> of 10</span>
                </span>
              </li>
            ))}
          </ul>
        </Part>

        <p className="border-t border-line-soft py-4 text-sm text-ink-muted">End of the example.</p>
      </div>
    </Wrapper>
  );
}
