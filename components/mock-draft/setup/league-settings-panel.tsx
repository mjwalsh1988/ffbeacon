"use client";

import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LeagueSetupField, LeagueSetupNote, LeagueSetupNoteKind } from "@/lib/mock-draft/league-setup";
import type { LineupSlots } from "@/lib/mock-draft/types";
import { LineupSpots } from "./lineup-spots";

/**
 * What a league filled in, above the questions that are left (design spec 5,
 * 2.3 and 2.4). The list shows the values in use now. The form owns the values
 * and the controls, which are the children. Ids are made from `id`, so the form
 * can put focus on the button and on the heading inside.
 */

export interface LeagueFact {
  label: string;
  value: string;
  /** Changed by hand since the league filled it in. */
  changed: boolean;
}

export interface LeagueSettingsPanelProps {
  id: string;
  leagueName: string;
  /** The Sleeper id, for the link back. */
  leagueId?: string;
  format: LeagueFact;
  teams: LeagueFact;
  rounds: LeagueFact;
  lineupFact: LeagueFact;
  lineup: LineupSlots;
  /** What a new format did to the spots, or null. */
  lineupMoved: string | null;
  notes: readonly LeagueSetupNote[];
  open: boolean;
  onToggle: () => void;
  onDone: () => void;
  /** The controls for the filled in settings. Drawn only while open. */
  children: ReactNode;
}

function Fact({ fact, className, about }: { fact: LeagueFact; className: string; about?: string }) {
  return (
    <>
      <dt className="ss-label text-ink-subtle">{fact.label}</dt>
      <dd className="mt-1">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={`${className} text-ink`}>{fact.value}</span>{" "}
          {fact.changed && <span className="ss-tag">Changed</span>}
        </span>
      </dd>
      {about && <dd className="mt-1.5 max-w-prose text-sm leading-snug text-ink-muted">{about}</dd>}
    </>
  );
}

function NoteList({ title, notes }: { title: string; notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="mt-4 border-t border-line-soft pt-3 sm:mt-5 sm:pt-4">
      <h3 className="text-[15px] font-bold text-ink">{title}</h3>
      <ul role="list" className="mt-2 space-y-2 text-sm leading-snug text-ink-muted sm:leading-relaxed">
        {notes.map((note) => (
          <li key={note} className="border-l-2 border-line pl-3">
            {note}
          </li>
        ))}
      </ul>
    </div>
  );
}

const FIGURE = "ss-display text-[26px] sm:text-[40px]";

export function LeagueSettingsPanel(props: LeagueSettingsPanelProps) {
  const { id, notes, open } = props;
  const texts = (kind: LeagueSetupNoteKind) => notes.filter((note) => note.kind === kind).map((note) => note.text);
  const about = (field: LeagueSetupField) =>
    notes
      .filter((note) => note.kind === "about" && note.field === field)
      .map((note) => note.text)
      .join(" ") || undefined;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mb-6 border-t-4 border-accent bg-wash p-4 sm:mb-8 sm:p-6"
    >
      <h2 id={`${id}-title`} className="ss-display break-words text-[24px] text-ink sm:text-[32px]">
        {`Filled in from ${props.leagueName}`}
      </h2>
      {/* The format is a figure like the two beside it: it moves values the most. */}
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:mt-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-10 sm:gap-y-5">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <Fact fact={props.format} className={FIGURE} about={about("formatSlug")} />
        </div>
        <div>
          <Fact fact={props.teams} className={FIGURE} />
        </div>
        <div>
          <Fact fact={props.rounds} className={FIGURE} />
        </div>
        <div className="col-span-2 min-w-0 border-t border-line-soft pt-3 sm:col-span-3 sm:pt-4">
          <Fact fact={props.lineupFact} className="text-base font-bold" about={props.lineupMoved ?? undefined} />
        </div>
      </dl>
      <div className="mt-2 sm:mt-3">
        <LineupSpots lineup={props.lineup} compact />
      </div>
      {about("rounds") && <p className="mt-3 text-sm leading-snug text-ink-muted">{about("rounds")}</p>}
      <NoteList title="What is different from your league" notes={texts("different")} />
      <NoteList title="What to check" notes={texts("check")} />
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 sm:mt-5">
        <button
          type="button"
          id={`${id}-toggle`}
          aria-expanded={open}
          aria-controls={`${id}-fields`}
          className="ss-btn ss-btn-outline w-full sm:w-auto"
          onClick={props.onToggle}
        >
          <span aria-hidden="true" className="ss-fig">
            {open ? "-" : "+"}
          </span>
          Change these settings
        </button>
        {props.leagueId && (
          <Link
            href={`/leagues/${props.leagueId}` as Route}
            className="inline-flex min-h-11 min-w-0 items-center font-bold text-ink underline underline-offset-4 [overflow-wrap:anywhere]"
          >
            {`Back to ${props.leagueName}`}
          </Link>
        )}
      </div>
      <div id={`${id}-fields`} hidden={!open}>
        {open && (
          <div className="mt-6 space-y-5 border-t border-line pt-6">
            <div>
              <h3 id={`${id}-heading`} tabIndex={-1} className="ss-display text-2xl text-ink">
                Settings from your league
              </h3>
              <p className="mt-2 text-sm text-ink-muted">Changes here are for this mock draft only.</p>
            </div>
            {props.children}
            <button type="button" className="ss-btn w-full sm:w-auto" onClick={props.onDone}>
              Done changing
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
