/** Setting up a new mock draft room (design spec section 3). */

import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { SuspendedNotice } from "@/components/suspended-notice";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { getKind } from "@/lib/mock-draft/kinds";
import { leagueSetup, setupReturnPath, type LeagueProblem } from "@/lib/mock-draft/league-setup";
import { runAgainPrefill } from "@/lib/mock-draft/run-again";
import { readLeagueForSetup } from "@/lib/mock-draft/server/league-setup";
import { hasBlockedWord } from "@/lib/mock-draft/server/names";
import { readRunAgainRoom } from "@/lib/mock-draft/server/run-again";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { resolveFormatSlug } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/server";
import { KIND_SLUG, readMockDraftPageData } from "../page-data";
import type { SetupPrefill } from "@/components/mock-draft/setup/setup-form";
import { NewRoomForm } from "./new-room-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Start a mock draft",
  description: "Set up a dynasty startup mock draft and invite your league with one link.",
  robots: { index: false },
};

const TITLE_ID = "new-mock-draft-title";

type Props = {
  /**
   * "from" is the code of the finished room "Run it again" was pressed on.
   * "league" is the Sleeper id of the league "Mock This League" was pressed on.
   */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewMockDraftPage({ searchParams }: Props) {
  const settings = await requireMockDraftSettings();
  if (!settings.feature.enabled) notFound();
  const reader = await readerAccess();
  const query = await searchParams;
  if (reader.state === "guest") {
    redirect(`/login?next=${encodeURIComponent(setupReturnPath(query))}` as Route);
  }
  if (reader.state === "suspended") {
    return (
      <main id="main">
        <SuspendedNotice />
      </main>
    );
  }
  const wantsLeague = query.from === undefined && query.league !== undefined;
  const [data, saved, source, league] = await Promise.all([
    readMockDraftPageData(reader.userId),
    createClient().then((supabase) => resolveFormatSlug(supabase, undefined)),
    query.from === undefined ? null : readRunAgainRoom({ userId: reader.userId, settings }, query.from),
    wantsLeague ? readLeagueForSetup(reader.userId, query.league) : null,
  ]);
  // With no access, and no such room, this is the plain form and says nothing.
  let prefill: SetupPrefill | null = null;
  let leagueProblem: LeagueProblem | null = null;
  const kind = { ...getKind(KIND_SLUG)!, cpuProfile: data.cpuProfile };
  if (source?.ok) {
    prefill = runAgainPrefill(source.data.settings, source.data.cpuPlans, {
      kind,
      formats: data.formats,
      savedFormatSlug: saved.slug,
    });
  } else if (source && (source.code === "failed" || source.code === "rate_limited")) {
    prefill = { unread: true };
  } else if (league?.ok) {
    const { resolvedFormatSlug } = league;
    const setup = leagueSetup(league.league, { kind, formats: data.formats, resolvedFormatSlug });
    if (setup && typeof query.league === "string") {
      const filled: SetupPrefill = { ...setup, leagueId: query.league };
      // The server would refuse this name on the room, so the usual one is offered.
      const nameBlocked = hasBlockedWord(setup.roomName ?? "", settings.blockedWords);
      prefill = nameBlocked ? { ...filled, roomName: undefined } : filled;
    } else if (typeof query.league === "string") {
      // No formats is a failed read, so nothing could be filled in.
      leagueProblem = { code: "failed", leagueId: query.league };
    }
  } else if (league) {
    leagueProblem = league.problem;
  }
  return (
    <main id="main">
      <PageBody>
        <PageMasthead
          eyebrow="Mock draft"
          title="Start a mock draft"
          titleId={TITLE_ID}
          description={
            prefill?.leagueName === undefined
              ? "Every choice is already filled in. Change what you like, then create the room."
              : "Check what came from your league, answer what is left, then create the room."
          }
        />
        <NewRoomForm
          // Another league is another form, so nothing typed for the last one stays.
          key={wantsLeague ? String(query.league) : ""}
          kindSlug={KIND_SLUG}
          formats={data.formats}
          cpuProfile={data.cpuProfile}
          sourceName={data.sourceName}
          memberName={data.memberName}
          rookieClassYear={data.rookieClassYear}
          savedFormatSlug={saved.slug}
          prefill={prefill}
          leagueProblem={leagueProblem}
          labelledBy={TITLE_ID}
        />
      </PageBody>
    </main>
  );
}
