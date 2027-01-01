import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { NflLine } from "@/components/mock-draft/player-parts";
import { HeadlinePanel } from "@/components/mock-draft/results/headline-panel";
import { StealTag } from "@/components/mock-draft/visuals/steal-tag";
import { ValueColumns } from "@/components/mock-draft/visuals/value-columns";
import { PositionChip } from "@/components/position-chip";
import { PlayerAvatar } from "@/components/season-pulse/bits";
import { ShareStrip } from "@/components/share-strip";
import { formatEasternLongDate } from "@/lib/datetime";
import { ordinal } from "@/lib/league-team-status";
import {
  cardBestPicks,
  draftCardDescription,
  figureWords,
  rosterById,
  stealFacts,
  type CardPlayer,
  type DraftCardData,
} from "@/lib/mock-draft/draft-card";
import { STEAL_ORDER_WORDS, STEAL_RULE_WORDS } from "@/lib/mock-draft/pick-value";
import type { SlotLabel } from "@/lib/on-the-clock/recommend";
import type { DraftPosition } from "@/lib/on-the-clock/board-types";

/**
 * The public page of one draft card (design spec 2, part A6). Everything the picture
 * shows is here as text, with the whole roster under it. It gets DraftCardData and the
 * card's own token, and nothing else about the draft.
 */

const SPOTS: Record<SlotLabel, string> = {
  QB: "QB",
  RB: "RB",
  WR: "WR",
  TE: "TE",
  FLEX: "Flex",
  SUPER_FLEX: "Superflex",
  K: "K",
  DEF: "DEF",
};

const HEADING = "ss-display text-[32px] text-ink";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="ss-section">
      <h2 id={id} className={HEADING}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PlayerLink({ slug, name }: { slug: string | null; name: string }) {
  if (!slug) return <span className="font-bold text-ink">{name}</span>;
  return (
    <Link
      href={`/players/${slug}` as Route}
      className="inline-flex min-h-11 min-w-11 items-center font-bold text-ink underline decoration-1 underline-offset-4 hover:no-underline"
    >
      {name}
    </Link>
  );
}

/** One roster table. On a phone each row is two lines, and nothing is dropped. */
function RosterTable({
  caption,
  rows,
  spots,
}: {
  caption: string;
  rows: { slot: SlotLabel | null; player: CardPlayer | null }[];
  spots: boolean;
}) {
  const columns = [...(spots ? ["Spot"] : []), "Player", "Position", "NFL team", "Pick", "Value"];
  const cell = "max-sm:!border-b-0 max-sm:!p-0";
  // Phone lines: spot, player and value, then position, NFL team and pick.
  const rowGrid = spots
    ? "max-sm:grid-cols-[4.75rem_auto_minmax(0,1fr)_auto]"
    : "max-sm:grid-cols-[0_auto_minmax(0,1fr)_auto]";
  const second = "max-sm:row-start-2";
  return (
    <table role="table" className="ss-table mt-4 max-sm:block">
      <caption className="sr-only">{caption}</caption>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- stated so the stacked phone layout keeps its table semantics */}
      <thead role="rowgroup" className="max-sm:sr-only">
        <tr role="row">
          {columns.map((column) => (
            <th key={column} role="columnheader" scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- stated so the stacked phone layout keeps its table semantics */}
      <tbody role="rowgroup" className="max-sm:block">
        {rows.map(({ slot, player }, index) => (
          <tr
            key={player?.playerId ?? `open-${index}`}
            role="row"
            className={`max-sm:grid max-sm:items-center max-sm:gap-x-2 max-sm:border-b max-sm:border-line-soft max-sm:py-3 ${rowGrid}`}
          >
            {slot && (
              <Cell className={`ss-label text-ink-muted max-sm:col-start-1 max-sm:row-start-1 ${cell}`}>
                {SPOTS[slot]}
              </Cell>
            )}
            <th
              role="rowheader"
              scope="row"
              className={`font-normal max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-1 ${cell}`}
            >
              {player ? (
                <span className="flex items-center gap-3">
                  <PlayerAvatar
                    position={player.position as DraftPosition}
                    sleeperId={player.sleeperId}
                    team={player.nflTeam}
                    size={36}
                  />
                  <PlayerLink slug={player.slug} name={player.name} />
                </span>
              ) : (
                <span className="text-ink-muted">Empty</span>
              )}
            </th>
            <Cell className={`max-sm:col-start-2 ${second} ${cell}`}>
              {player ? <PositionChip position={player.position} /> : <None />}
            </Cell>
            <Cell className={`max-sm:col-start-3 ${second} ${cell}`}>
              {player ? <NflLine code={player.nflTeam} position={player.position as DraftPosition} /> : <None />}
            </Cell>
            <Cell className={`ss-fig max-sm:col-start-4 max-sm:text-right ${second} ${cell}`}>
              {player ? (
                <>
                  <span className="sm:hidden">Pick </span>
                  {player.pick}
                </>
              ) : (
                <None />
              )}
            </Cell>
            <Cell className={`max-sm:col-start-4 max-sm:row-start-1 max-sm:!text-right ${cell}`}>
              {player === null ? (
                <None />
              ) : player.value === null ? (
                <span className="text-ink-muted">No market value</span>
              ) : (
                <span className="ss-fig">{figureWords(player.value)}</span>
              )}
            </Cell>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Cell({ className, children }: { className: string; children: ReactNode }) {
  return (
    // The rule reads td as an interactive grid cell. This is a plain data cell, and it needs the explicit role because it is not displayed as a table cell on a phone.
    // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
    <td role="cell" className={className}>
      {children}
    </td>
  );
}

/** An empty spot has no figures. The row says Empty; a phone does not repeat it. */
function None() {
  return <span className="text-ink-subtle max-sm:sr-only">None</span>;
}

export function DraftCardPage({ card, token }: { card: DraftCardData; token: string }) {
  const { name } = card;
  const description = draftCardDescription(card);
  const picture = `/api/og/draft-card/${token}`;
  const players = rosterById(card);
  const scale = Math.max(1, ...card.valueByPick.map((one) => Math.abs(one.gap ?? 0)));

  return (
    <div className="space-y-12">
      <PageMasthead
        eyebrow="Mock draft"
        title={name}
        description={`Dynasty startup, ${card.teams} teams, ${card.rounds} rounds, ${card.formatName}. Finished ${formatEasternLongDate(card.finishedAt)}.`}
      />

      <HeadlinePanel
        headingId="draft-card-headline"
        title="The draft"
        letter={card.grade?.letter ?? null}
        score={card.grade?.score ?? null}
        rank={card.grade?.rank ?? null}
        tied={card.grade?.tied}
        teams={card.teams}
        noGrade="No grade for this draft."
        best={cardBestPicks(card).map(({ player, rank, place, steal }) => ({
          playerId: player.playerId,
          name: player.name,
          position: player.position,
          nflTeam: player.nflTeam,
          sleeperId: player.sleeperId,
          href: player.slug === null ? null : `/players/${player.slug}`,
          pick: player.pick,
          facts: `Ranked ${ordinal(rank)}, taken ${ordinal(place)}`,
          steal: steal && { places: steal.places, times: steal.times, big: steal.big },
        }))}
        // Never the token: a card's address is not written down in the browser.
        stampKey="md-card-grade-seen"
      >
        <p className="mt-6 border-t border-line pt-4 text-ink">
          Projected points a week:{" "}
          {card.pointsPerWeek === null ? (
            "No projections"
          ) : (
            <span className="ss-fig font-bold">{card.pointsPerWeek.toFixed(1)}</span>
          )}
        </p>
      </HeadlinePanel>

      <Section id="draft-card-picture" title="The card">
        {/* The picture is drawn for each request and never kept, so next/image cannot serve it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picture} width={1200} height={630} alt={description} className="mt-4 h-auto w-full" />
      </Section>
      <ShareStrip
        id="draft-card-share"
        heading="Share this card"
        helper="Copy the picture, or the link to this page."
        imageHref={picture}
        imagePrewarm={false}
        imageDescription={description}
        imageAriaLabel="Copy image: this draft card, as a picture on the clipboard"
        pageHref={`/draft-card/${token}`}
        pageNoun="Card link"
        pageAriaLabel="Copy page link: a web address for this draft card"
      />

      <Section id="draft-card-awards" title="Awards">
        {card.awards && card.awards.length > 0 ? (
          <ul role="list" className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {card.awards.map((award) => (
              <li key={award.title} className="border-b border-line-soft py-4">
                <h3 className="ss-display text-2xl text-ink">{award.title}</h3>
                <p className="mt-2 text-ink-muted">{award.category}</p>
                {award.metric && <p className="mt-1 text-ink">{award.metric}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-ink-muted">
            {card.awards
              ? "This team did not win an award in this draft."
              : "Awards were not worked out for this draft."}
          </p>
        )}
      </Section>

      <Section id="draft-card-steals" title="Steals">
        <p className="mt-3 text-ink-muted">{STEAL_RULE_WORDS}</p>
        <p className="mt-1 text-ink-muted">{STEAL_ORDER_WORDS}</p>
        {card.steals && card.steals.length > 0 ? (
          <ul role="list" className="mt-4">
            {card.steals.map((steal) => {
              const player = players.get(steal.playerId);
              return (
                <li
                  key={steal.playerId}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-soft py-3"
                >
                  {player && (
                    <PlayerAvatar
                      position={player.position as DraftPosition}
                      sleeperId={player.sleeperId}
                      team={player.nflTeam}
                      size={48}
                    />
                  )}
                  <PlayerLink slug={player?.slug ?? null} name={steal.name} />
                  <PositionChip position={steal.position} />
                  <span className="text-ink-muted">{`Pick ${steal.pick}, ${stealFacts(steal)}`}</span>
                  <StealTag places={steal.places} times={steal.times} big={steal.big} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-ink">
            {card.steals
              ? "This team had no steals in this draft."
              : "Steals were not worked out for this draft."}
          </p>
        )}
      </Section>

      <Section id="draft-card-value" title="Value by pick">
        <p className="mt-3 max-w-3xl text-ink-muted">
          {`Places between when each player was taken and his ${card.valueSourceName} rank when the draft started. Up means he lasted past his rank. Down means he was taken before it.`}
        </p>
        <ValueColumns
          columns={card.valueByPick.map((one) => ({
            ...one,
            note:
              one.playerId === null ? "Not measured for rookie picks" : "Not measured for kickers and defenses",
          }))}
          steals={card.steals}
          scale={scale}
          whose="The team's"
          caption={`Picks by ${name} against their ${card.valueSourceName} rank`}
        />
      </Section>

      <Section id="draft-card-lineup" title="Starting lineup">
        <RosterTable caption={`Starting lineup of ${name}`} rows={card.starters} spots />
      </Section>

      {card.bench.length > 0 && (
        <Section id="draft-card-bench" title="Bench">
          <RosterTable
            caption={`Bench of ${name}`}
            rows={card.bench.map((player) => ({ slot: null, player }))}
            spots={false}
          />
        </Section>
      )}

      {card.rookiePicks.length > 0 && (
        <Section id="draft-card-rookie-picks" title="Rookie picks">
          <ul role="list" className="mt-4">
            {card.rookiePicks.map((rookie) => (
              <li key={rookie.pick} className="flex flex-wrap gap-x-4 border-b border-line-soft py-3">
                <span className="font-bold text-ink">{rookie.label}</span>
                <span className="ss-fig text-ink-muted">{`Pick ${rookie.pick}`}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="text-ink-muted">{`Values are from ${card.valueSourceName} on the day of the draft.`}</p>

      <Section id="draft-card-start" title="Run your own mock draft">
        <p className="mt-3 text-ink-muted">
          Free with an account. The computer drafts for any team nobody takes.
        </p>
        <Link href={"/tools/mock-draft" as Route} className="ss-btn ss-btn-violet mt-4">
          Start a mock draft
        </Link>
      </Section>
    </div>
  );
}
