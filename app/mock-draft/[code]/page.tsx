/**
 * One mock draft room: the lobby, the draft and the finished board.
 *
 * The server never asks for the room here. Asking also joins it, and Next may
 * render this page for a link nobody pressed. The browser asks (room-client.tsx),
 * so this page cannot say whether a code is real either.
 *
 * Settings that cannot be read throw, so the error page offers another try. Not found
 * would say that the room is gone.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InviteNotice } from "@/components/mock-draft/invite-notice";
import { RoomClient } from "@/components/mock-draft/room/room-client";
import { SuspendedNotice } from "@/components/suspended-notice";
import { readerAccess } from "@/lib/account-tracking/reader-access";
import { INVITE_METADATA } from "@/lib/mock-draft/invite-links";
import { isRoomCode } from "@/lib/mock-draft/server/access";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { readMockDraftPageData } from "../page-data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata(): Promise<Metadata> {
  if ((await readerAccess()).state === "guest") return INVITE_METADATA;
  return { title: "Mock draft room", robots: { index: false } };
}

export default async function MockDraftRoomPage({ params }: Props) {
  const { code } = await params;
  if (!isRoomCode(code) || !(await requireMockDraftSettings()).feature.enabled) notFound();

  const reader = await readerAccess();
  if (reader.state === "guest") {
    return (
      <main id="main">
        <InviteNotice code={code} />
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
  const data = await readMockDraftPageData(reader.userId);
  return (
    <main id="main">
      <RoomClient code={code} {...data} />
    </main>
  );
}
