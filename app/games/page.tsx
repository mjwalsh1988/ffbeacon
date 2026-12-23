import type { Metadata } from "next";
import { pageShareMetadata } from "@/lib/page-og";
import Link from "next/link";
import {
  BarChart3,
  Crosshair,
  Gamepad2,
  Newspaper,
  Radar,
  Vote,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { LinkTile } from "@/components/link-tile";
import { Panel } from "@/components/dashboard-panel";
import { PageBody } from "@/components/app-shell/page-body";
import { PageColumns } from "@/components/app-shell/page-columns";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { GAME_CATALOG, type GameCatalogEntry } from "@/lib/games-catalog";

export const metadata: Metadata = {
  alternates: { canonical: "/games" },
  title: "Free Fantasy Football Games",
  description:
    "Games built on live NFL data, so what you pick up playing is worth something on Sunday. Name a hidden player, or call the winner of a real trade.",
  ...pageShareMetadata({
    key: "games",
    title: "Free Fantasy Football Games",
    description:
      "Games built on live NFL data, so what you pick up playing is worth something on Sunday. Name a hidden player, or call the winner of a real trade.",
    path: "/games",
  }),
};

/** The catalog entry plus the presentation this page adds. Icons and the status
 *  badge are resolved here, so lib/games-catalog.ts stays presentation-free and
 *  the llms.txt routes can read the same descriptions without pulling in lucide.
 *
 *  Keyed by TITLE, not href: a game still in development has no href yet and
 *  still has to render a card, so keying on href would leave its icon undefined
 *  and throw where the placeholder branch below is meant to catch it. The
 *  fallback exists for the same reason, so a catalog entry added without a
 *  presentation row degrades to a placeholder rather than crashing the page. */
type Game = GameCatalogEntry & { icon: LucideIcon; status: string };

const GAME_PRESENTATION: Record<string, { icon: LucideIcon; status: string }> = {
  "Signal Scout": { icon: Radar, status: "New" },
  "Would You Rather?": { icon: Vote, status: "New" },
  "Long Shot": { icon: Crosshair, status: "New" },
};

const UNBUILT_GAME = { icon: Gamepad2, status: "In development" };

const GAMES: Game[] = GAME_CATALOG.map((game) => ({
  ...game,
  ...(GAME_PRESENTATION[game.title] ?? UNBUILT_GAME),
}));

export default function GamesPage() {
  const playable = GAMES.filter((game) => game.href).length;

  return (
    <main id="main">
      <PageBody flush>
        <PageMasthead
          eyebrow="Games"
          title="Play the data you already trust."
          description="Free games built on the same real player data that powers our rankings and tools. Every round works the same by eye or by ear, and every game is free."
          stats={[
            {
              label: "Playable now",
              value: String(playable),
              detail: playable === 1 ? "Free to play" : "All free to play",
              accent: "cyan",
            },
            { label: "Cost", value: "$0", detail: "Accounts are free too", accent: "purple" },
          ]}
        />
      </PageBody>

      <PageColumns
        railLabel="About the games and where to go next"
        rail={
          <>
            <Panel eyebrow="Before you play" title="How these work" headingLevel={2}>
              <ul role="list" className="space-y-3 text-sm leading-relaxed text-ink-muted">
                <li>
                  Every round is built from the same player data behind the rankings
                  board, so what you learn playing carries straight into a draft.
                </li>
                <li>
                  Signal Scout needs no account at all. Would You Rather gives you
                  a few rounds first, then asks for one, so a vote can be counted
                  once per person. Long Shot needs one for every round, because
                  everyone plays the same five prompts each day.
                </li>
                <li>
                  Each game is playable by keyboard, and every clue is text, so a round
                  reads the same by ear as by eye.
                </li>
              </ul>
            </Panel>

            <Panel eyebrow="Elsewhere" title="Where to go next" headingLevel={2}>
              <div className="grid gap-3">
                <LinkTile
                  href="/rankings"
                  icon={BarChart3}
                  title="Rankings board"
                  body="The data the games are built on, for every format we carry."
                />
                <LinkTile
                  href="/brief"
                  icon={Newspaper}
                  title="The Beacon Brief"
                  body="What broke today, and what it does to your roster."
                  accent="purple"
                />
                <LinkTile
                  href="/tools"
                  icon={Wrench}
                  title="Every free tool"
                  body="League Pulse, On The Clock, the Signal Check trade calculator, and the rest."
                />
              </div>
            </Panel>
          </>
        }
      >
        <Panel
          eyebrow="The lineup"
          title="Choose a game to play"
          helper="Both are free, both run on the same data behind the rankings board."
        >
          <ul className="grid gap-6" role="list">
            {GAMES.map((game, index) => (
              // Keyed by title, not href: an unbuilt game has no href yet.
              <li key={game.title}>
                <GameCard game={game} number={index + 1} />
              </li>
            ))}
          </ul>
        </Panel>
      </PageColumns>
    </main>
  );
}

/* ---------- Game tickets ---------- */

function GameCard({ game, number }: { game: Game; number: number }) {
  const { href, title, tagline, description, cta, status } = game;
  const stubNumber = String(number).padStart(2, "0");

  // A game still in development is a ticket with a dashed outline and no play
  // control. Rendering it as a link would put a dead destination in the tab
  // order and promise a page that does not exist.
  //
  // The whole ticket is the link, and its text runs status, title, tagline,
  // description, call to action, as it always has. The stub numeral is drawn
  // by CSS from a data attribute, so it adds no text to the link, and flex
  // order shows the tagline above the title.
  const ticket = (
    <>
      <div className="flex flex-[0_0_120px] flex-col justify-between gap-6 border-r border-dashed border-line p-6">
        <span
          aria-hidden="true"
          data-numeral={stubNumber}
          className="ss-display text-[72px] text-accent before:content-[attr(data-numeral)]"
        />
        <span className="ss-label">{status}</span>
      </div>
      <div className="flex min-w-0 flex-[999_1_420px] flex-col p-6">
        <h3
          id={`game-${number}`}
          className={`ss-display order-2 mt-2 text-[clamp(56px,7vw,104px)] ${href ? "text-ink" : "text-ink-muted"}`}
        >
          {title}
        </h3>
        <p className="ss-kicker order-1">{tagline}</p>
        <p className="order-3 mt-4 text-[19px] leading-relaxed text-ink">{description}</p>
      </div>
      <div className="flex flex-[1_1_220px] flex-col justify-center gap-3 border-l border-dashed border-line p-6">
        {href ? (
          <span className="ss-btn ss-btn-lamp w-full">{cta}</span>
        ) : (
          <span className="ss-btn ss-btn-outline w-full border-dashed text-ink-muted">
            In development
          </span>
        )}
      </div>
    </>
  );

  return (
    <article
      aria-labelledby={`game-${number}`}
      className={`relative border ${href ? "border-line" : "border-dashed border-line"}`}
    >
      {href ? (
        <Link href={href} className="flex flex-wrap no-underline">
          {ticket}
        </Link>
      ) : (
        <div className="flex flex-wrap">{ticket}</div>
      )}
    </article>
  );
}
