/**
 * The finished draft: grades, lineups, board and teams (design spec section 14).
 *
 * Who may see it is the room's rule, decided inside readRoomResults. A room that
 * does not exist and one this member may not open get the same notice. Nothing is
 * graded here: the stored results are passed straight to ResultsView. Settings that
 * cannot be read throw, so the error page offers another try.
 */

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBody } from "@/components/app-shell/page-body";
import { ResultsChat } from "@/components/mock-draft/results/results-chat";
import { ResultsView } from "@/components/mock-draft/results/results-view";
import { RoomGone } from "@/components/mock-draft/room/room-notices";
import { SuspendedNotice } from "@/components/suspended-notice";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { isRoomCode } from "@/lib/mock-draft/server/access";
import { runAgainHref } from "@/lib/mock-draft/run-again";
import { loadResultPlayers } from "@/lib/mock-draft/server/load-players";
import { readRoomResults } from "@/lib/mock-draft/server/read-results";
import { readMyShare } from "@/lib/mock-draft/server/share-card";
import { getMockDraftSettings, requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { SITE } from "@/lib/site";
import { SignedOutResults } from "./signed-out-results";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { feature } = await getMockDraftSettings();
  return feature.enabled ? { title: "Mock draft results", robots: { index: false } } : {};
}

type Props = { params: Promise<{ code: string }> };

const NEW_DRAFT = "/mock-draft/new" as Route;

export default async function MockDraftResultsPage({ params }: Props) {
  const { code } = await params;
  if (!isRoomCode(code)) notFound();
  const settings = await requireMockDraftSettings();
  if (!settings.feature.enabled) notFound();

  const reader = await readerAccess();
  if (reader.state === "guest") {
    return (
      <main id="main">
        <SignedOutResults code={code} />
      </main>
    );
  }
  if (reader.state === "suspended") {
    return (
      <main id="main">
        <SuspendedNotice />
      </main>
    );
  }

  const caller = { userId: reader.userId, settings };
  const result = await readRoomResults(caller, code);
  if (!result.ok) {
    if (result.code === "feature_off") notFound();
    if (["room_closed", "drafters_only", "removed_by_owner"].includes(result.code)) {
      return (
        <main id="main">
          <RoomGone />
        </main>
      );
    }
    return (
      <main id="main">
        <PageBody>
          <h1 className="ss-display text-[clamp(36px,5vw,60px)] text-ink">These results did not load</h1>
          <p className="mt-4 text-[17px] text-ink-muted">
            {/* The usual sentence says that nothing changed, which a page that only reads never does. */}
            {result.code === "failed" ? "Check your connection and try again." : result.message}
          </p>
          <a href={`/mock-draft/${code}/results`} className="ss-btn ss-btn-lamp mt-6">
            Try again
          </a>
        </PageBody>
      </main>
    );
  }

  const data = result.data;
  const roomHref = `/mock-draft/${data.code}`;
  if (!data.finished) {
    return (
      <main id="main">
        <PageBody>
          <ResultsView finished={false} roomName={data.roomName} roomHref={roomHref} />
          <Link href={NEW_DRAFT} className="ss-btn ss-btn-outline mt-6">
            Start a new mock draft
          </Link>
        </PageBody>
      </main>
    );
  }

  const [{ playerSlugs, entries }, share] = await Promise.all([
    loadResultPlayers(data.picks),
    data.mySeat === null ? null : readMyShare(caller, code),
  ]);
  return (
    <main id="main">
      <PageBody>
        <ResultsView
          finished
          code={data.code}
          roomName={data.roomName}
          rounds={data.settings.rounds}
          order={data.settings.draftOrder}
          lineup={data.settings.lineup}
          formatName={data.formatName}
          sourceName={data.valueSourceName}
          finishedAt={data.finishedAt}
          seats={data.seats}
          picks={data.picks}
          entries={entries}
          mySeat={data.mySeat}
          grades={data.grades}
          lineups={data.lineups}
          awards={data.awards}
          steals={data.steals}
          gradesFailed={data.gradesFailed}
          gradesOff={data.gradesOff}
          share={share && (share.ok ? share.data : "failed")}
          playerSlugs={playerSlugs}
          runAgainHref={data.canRunAgain ? runAgainHref(data.code) : null}
          // The heading id in ResultsChat, which is a client file.
          chatId={data.settings.chat ? "draft-chat" : undefined}
          pageUrl={`${SITE.url}${roomHref}/results`}
        />
        {data.settings.chat && <ResultsChat code={data.code} />}
        <Link href={roomHref as Route} className="ss-btn ss-btn-outline mt-12">
          Back to the room
        </Link>
      </PageBody>
    </main>
  );
}
