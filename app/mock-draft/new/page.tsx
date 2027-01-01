/** Setting up a new mock draft room (design spec section 3). */

import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import { SuspendedNotice } from "@/components/suspended-notice";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { getKind } from "@/lib/mock-draft/kinds";
import { runAgainPrefill, runAgainReturnPath, type RunAgainSettings } from "@/lib/mock-draft/run-again";
import { readRunAgainRoom } from "@/lib/mock-draft/server/run-again";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { resolveFormatSlug } from "@/lib/preferences";
import { createClient } from "@/lib/supabase/server";
import { KIND_SLUG, readMockDraftPageData } from "../page-data";
import { NewRoomForm } from "./new-room-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Start a mock draft",
  description: "Set up a dynasty startup mock draft and invite your league with one link.",
  robots: { index: false },
};

const TITLE_ID = "new-mock-draft-title";

type Props = {
  /** "from" is the code of the finished room "Run it again" was pressed on. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewMockDraftPage({ searchParams }: Props) {
  const settings = await requireMockDraftSettings();
  if (!settings.feature.enabled) notFound();
  const reader = await readerAccess();
  const query = await searchParams;
  if (reader.state === "guest") {
    redirect(`/login?next=${encodeURIComponent(runAgainReturnPath(query))}` as Route);
  }
  if (reader.state === "suspended") {
    return (
      <main id="main">
        <SuspendedNotice />
      </main>
    );
  }
  const [data, saved, source] = await Promise.all([
    readMockDraftPageData(reader.userId),
    createClient().then((supabase) => resolveFormatSlug(supabase, undefined)),
    query.from === undefined ? null : readRunAgainRoom({ userId: reader.userId, settings }, query.from),
  ]);
  // With no access, and no such room, this is the plain form and says nothing.
  let prefill: RunAgainSettings | null = null;
  if (source?.ok) {
    prefill = runAgainPrefill(source.data.settings, source.data.cpuPlans, {
      kind: { ...getKind(KIND_SLUG)!, cpuProfile: data.cpuProfile },
      formats: data.formats,
      savedFormatSlug: saved.slug,
    });
  } else if (source && (source.code === "failed" || source.code === "rate_limited")) {
    prefill = { unread: true };
  }
  return (
    <main id="main">
      <PageBody>
        <PageMasthead
          eyebrow="Mock draft"
          title="Start a mock draft"
          titleId={TITLE_ID}
          description="Every choice is already filled in. Change what you like, then create the room."
        />
        <NewRoomForm
          kindSlug={KIND_SLUG}
          formats={data.formats}
          cpuProfile={data.cpuProfile}
          sourceName={data.sourceName}
          memberName={data.memberName}
          rookieClassYear={data.rookieClassYear}
          savedFormatSlug={saved.slug}
          prefill={prefill}
          labelledBy={TITLE_ID}
        />
      </PageBody>
    </main>
  );
}
