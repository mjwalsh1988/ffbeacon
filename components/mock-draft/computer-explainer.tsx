import {
  dealLimitNote,
  offeredCpuModes,
  RANDOM_CPU_LABEL,
  type CpuMode,
  type CpuModeLook,
} from "@/lib/mock-draft/cpu-modes";
import type { DraftKindSlug } from "@/lib/mock-draft/types";

/**
 * "How the computer picks" on the mock draft landing page (design spec 16, and design
 * spec 3, F59): a panel for each mode, then what every mode does, then one made-up
 * example. Plan 9.3 in one sentence a point. Numbers an admin can change are left out so
 * this copy cannot go stale.
 */

/** Modes that take a player who falls only when he scores now are named. The rest reach for any. */
function fallPoint(modes: readonly CpuMode[]): string {
  const picky = modes.filter(({ profile }) => profile.fallBonus === 0 || profile.fallNeedsProduction > 0);
  if (picky.length === 0) return "Teams also reach for a good player who falls past his rank and ADP.";
  const names = picky.map(({ label }) => label).join(" or ");
  return `Most teams also reach for a good player who falls past his rank and ADP. A ${names} does so only if he scores now.`;
}

const groupsFor = (modes: readonly CpuMode[]): readonly { title: string; points: readonly string[] }[] => [
  {
    title: "How it ranks players",
    points: [
      "It looks at the best players still available, ranked by FF Beacon.",
      fallPoint(modes),
      "It rarely takes a player ranked far below others at the same position.",
      "It knows who is hurt. A player with a long injury such as a torn ACL falls furthest, and an older one more than a young one. Late in a season and after it, an injury that heals by the next one hardly counts.",
      "It picks from its top few choices, and usually takes the first.",
    ],
  },
  {
    title: "How it builds a team",
    points: [
      "Players who fill an open starting spot move up.",
      "In superflex rooms quarterbacks move up a little. In tight end premium rooms, where their catches score extra, tight ends do.",
      "A clearly more valuable player can be picked even when that position is full.",
      "It fills a bench that fits the lineup, so nobody ends up with four tight ends or two running backs.",
      "Each team likes some players and positions a little more than others do, so they do not all chase the same ones.",
      "A team takes only so many rookie picks, and very few before its starting spots are full.",
      "Kickers and team defenses wait until the final rounds.",
    ],
  },
];

const MISSED =
  "If your time runs out, it takes the first player left in your queue. With no queue, it follows the order you chose for your list, or picks the way it does for its own teams.";

const EXAMPLE: readonly { player: string; why: string; picked?: boolean }[] = [
  { player: "Receiver A", why: "Fills an open wide receiver spot.", picked: true },
  { player: "Quarterback B", why: "Worth about the same, but would sit on the bench." },
  { player: "Running back C", why: "Fills an open spot, but is worth much less." },
];

/** The top edge of a mode's panel, matching its tag in the room. */
const EDGE: Record<CpuModeLook, string> = {
  ink: "border-t-ink",
  plain: "border-t-line",
  violet: "border-t-violet",
  lamp: "border-t-lamp",
  dashed: "border-t-line [border-top-style:dashed]",
};

const H3 = "ss-display border-b border-line pb-2 text-2xl text-ink";

export function ComputerExplainer({ kind }: { kind: DraftKindSlug }) {
  const modes = offeredCpuModes(kind);
  return (
    <section aria-labelledby="computer-picks">
      <h2 id="computer-picks" className="ss-display text-[32px] text-ink sm:text-[40px]">
        How the computer picks
      </h2>
      <p className="ss-lede mt-3">Every computer team has a mode.</p>
      <ul role="list" className="mt-5 grid gap-4 md:grid-cols-3">
        {modes.map((mode) => (
          <li key={mode.slug} className={`border border-t-8 border-line-soft bg-wash p-5 ${EDGE[mode.look]}`}>
            <span className="ss-display block text-[28px] text-ink">
              {mode.label}
              <span className="sr-only">: </span>
            </span>
            <span className="mt-2 block text-ink-muted">{mode.meaning}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-[75ch] text-ink-muted">
        {[
          `Teams start on ${RANDOM_CPU_LABEL}, which spreads the modes evenly when the draft starts.`,
          dealLimitNote(modes),
          "The room owner can choose a mode for each one.",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
        {groupsFor(modes).map(({ title, points }) => (
          <div key={title} className="min-w-0">
            <h3 className={H3}>{title}</h3>
            <ul role="list">
              {points.map((point) => (
                <li key={point} className="border-b border-line-soft py-3 text-ink last:border-b-0">
                  {point}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="min-w-0">
          <h3 className={H3}>If you run out of time</h3>
          <p className="mt-3 text-ink">{MISSED}</p>
        </div>
        <div className="min-w-0">
          <h3 className={H3}>Example</h3>
          <p className="mt-3 text-sm text-ink-muted">These players are made up.</p>
          <ul role="list" className="mt-1">
            {EXAMPLE.map((choice) => (
              <li
                key={choice.player}
                className="flex items-center justify-between gap-4 border-b border-line-soft py-3 last:border-b-0"
              >
                <span className="min-w-0">
                  <span className="block font-bold text-ink">{choice.player}</span>{" "}
                  <span className="block text-ink-muted">{choice.why}</span>
                </span>{" "}
                {choice.picked && (
                  <span className="ss-stamp ss-stamp-sm ss-stamp-accent shrink-0">The pick</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="mt-6 max-w-[75ch] text-sm text-ink-muted">
        The points it weighs are projected for the current season. With no games left to project, it picks without them.
        Injuries are read once, when the draft starts.
      </p>
    </section>
  );
}
