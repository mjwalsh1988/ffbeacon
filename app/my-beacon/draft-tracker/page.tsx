import { suspendedPage } from "@/lib/account-tracking/reader-access";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardList, ListChecks, Plus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatEastern } from "@/lib/datetime";
import { Panel } from "@/components/dashboard-panel";
import { MockDraftBar } from "@/components/mock-draft/mock-draft-bar";
import { listTrackers } from "@/lib/draft-tracker/store";
import { teamLabel } from "@/lib/draft-tracker/order";
import { SavedDraftsList, type SavedDraftRow } from "./saved-drafts-list";

export const metadata: Metadata = {
  title: "Draft Tracker",
  description:
    "Track a draft we cannot see. Cross players off as they go, in person or on any other platform, and keep every roster in front of you.",
};

/**
 * /my-beacon/draft-tracker
 *
 * The front door: what this is, one button to start, and the drafts already
 * saved. The setup questions used to be expanded right here, which meant the
 * page opened with a dozen controls and no clear first move. They live at
 * /my-beacon/draft-tracker/new now, one at a time.
 *
 * The name is deliberately plain. Somebody arriving from the dashboard has to
 * understand what it does without a glossary: it tracks a draft. On The Clock is
 * the room for a Sleeper draft we can read live; this is the pad of paper for
 * one we cannot.
 */
export default async function DraftTrackerPage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/my-beacon/draft-tracker");

  const trackers = await listTrackers(supabase, user.id);

  const drafts: SavedDraftRow[] = trackers.map((tracker) => ({
    id: tracker.id,
    name: tracker.name,
    formatLabel: tracker.formatLabel,
    teamsLine:
      tracker.trackingMode === "all"
        ? `${tracker.teamCount} teams, you are ${teamLabel(tracker.teamNames, tracker.myTeamSlot)}`
        : `${tracker.teamCount} teams, tracking your own`,
    countsLine:
      tracker.pickCount === null || tracker.myPickCount === null
        ? "The pick counts could not be loaded."
        : `${tracker.pickCount} off the board, ${tracker.myPickCount} on your team.`,
    lastTouched: formatEastern(tracker.updatedAt),
    isComplete: tracker.status === "complete",
  }));

  return (
    <div className="space-y-6">
      <Panel
        eyebrow="Draft Tracker"
        title="Track a draft we cannot see."
        helper="For a draft in a room, or on a site we do not connect to yet."
        headingLevel={2}
      >
        <p className="text-sm leading-relaxed text-ink-muted">
          You get one long list of players in whatever order you want them. Tap a
          player to take him for your team, or mark him gone when somebody else
          does. Nothing here talks to Sleeper, so it works at a kitchen table
          just as well as on another site.
        </p>

        <Link
          href="/my-beacon/draft-tracker/new"
          className="ss-btn ss-btn-violet mt-4"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Set up a draft
        </Link>
        <p className="mt-2 text-xs text-ink-subtle">
          Four short questions, one at a time. It saves as you answer, so you can
          come back to it.
        </p>

        <ul className="mt-6 grid gap-x-6 gap-y-0 sm:grid-cols-3">
          <HowItWorks
            icon={ListChecks}
            title="One list, your order"
            body="Our value, the market's ADP, or plain A to Z."
          />
          <HowItWorks
            icon={Users}
            title="One team or all of them"
            body="Track just your roster, or every manager in the room."
          />
          <HowItWorks
            icon={ClipboardList}
            title="Undo any tap"
            body="A wrong player comes straight back to the board."
          />
        </ul>
      </Panel>

      <SavedDraftsList drafts={drafts} />

      <MockDraftBar placement="draft-tracker" />
    </div>
  );
}

function HowItWorks({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof ListChecks;
  title: string;
  body: string;
}) {
  return (
    <li className="border-b border-line-soft py-3 last:border-b-0 sm:border-b-0">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
        {title}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-ink-muted">{body}</p>
    </li>
  );
}
