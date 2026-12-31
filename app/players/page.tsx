import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { loadPlayerDirectory, type DirectoryGroup } from "@/lib/player-directory";
import { pageShareMetadata } from "@/lib/page-og";

const TITLE = "NFL players by position";
const DESCRIPTION =
  "Every ranked quarterback, running back, wide receiver, tight end, kicker and team defense, each linked to a fantasy football profile.";

export const metadata: Metadata = {
  alternates: { canonical: "/players" },
  title: TITLE,
  description: DESCRIPTION,
  ...pageShareMetadata({ key: "players", title: TITLE, description: DESCRIPTION, path: "/players" }),
};

export const dynamic = "force-dynamic";

/** /players: a plain link to every ranked player's profile. */
export default async function PlayersPage() {
  let groups: DirectoryGroup[] | null = null;
  try {
    groups = await loadPlayerDirectory();
  } catch (err) {
    console.error("[players] directory read failed", err);
  }

  return (
    <main id="main">
      <PageBody>
        <PageMasthead eyebrow="Players" title={TITLE} description={DESCRIPTION} />
        {groups === null ? (
          <p className="mt-8 text-ink">We could not load the players. Try again in a minute.</p>
        ) : groups.length === 0 ? (
          <p className="mt-8 text-ink">No players are ranked right now.</p>
        ) : (
          <>
            <nav aria-label="Positions" className="mt-6">
              <ul className="flex flex-wrap gap-x-5">
                {groups.map((group) => (
                  <li key={group.position}>
                    <a
                      href={`#${group.position.toLowerCase()}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-2"
                    >
                      {group.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            {groups.map((group) => (
              <section key={group.position} aria-labelledby={group.position.toLowerCase()} className="mt-10 border-t border-line pt-4">
                <h2 id={group.position.toLowerCase()} className="ss-display text-[28px] text-ink">
                  {group.heading}
                </h2>
                <ul className="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
                  {group.players.map((player) => (
                    <li key={player.slug} className="border-b border-line-soft">
                      {/* No prefetch: there are hundreds of links here. */}
                      <Link
                        href={`/players/${player.slug}` as Route}
                        prefetch={false}
                        className="flex min-h-11 items-center gap-2 text-ink hover:underline"
                      >
                        <span>{player.name}</span>
                        {player.team && <span className="text-sm text-ink-muted">{player.team}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </PageBody>
    </main>
  );
}
