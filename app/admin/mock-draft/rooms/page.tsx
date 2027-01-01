import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/admin/pager";
import { requireAdmin } from "@/lib/admin-auth";
import { formatEastern } from "@/lib/datetime";
import { listRooms, type AdminRoomPage } from "@/lib/mock-draft/server/admin-rooms";
import { createAdminClient } from "@/lib/supabase/server";
import { RoomsTable } from "./rooms-table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mock Draft Rooms" };

const PAGE = "/admin/mock-draft/rooms";

export default async function MockDraftRoomsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin(PAGE);
  const sp = await searchParams;
  let result: AdminRoomPage | null = null;
  try {
    result = await listRooms(createAdminClient(), Number(typeof sp.page === "string" ? sp.page : "1"));
  } catch (error) {
    console.error("[admin/mock-draft/rooms] read failed", error);
  }

  return (
    <div>
      <h1 id="mock-draft-rooms-heading" tabIndex={-1} className="ss-display text-[clamp(40px,5vw,64px)]">
        Mock Draft Rooms
      </h1>
      <p className="mt-4 max-w-2xl text-sm text-ink-muted">
        Every mock draft room on the site. Deleting one removes it for everyone, even while people are
        drafting in it. It cannot be undone.
      </p>
      <p className="mt-2 text-sm">
        <Link href="/admin/mock-draft" className="inline-flex min-h-11 items-center underline underline-offset-4">
          Mock draft settings
        </Link>
      </p>

      <h2 className="ss-display mt-6 text-[28px] sm:text-[32px]">All rooms</h2>
      {result === null ? (
        <p role="alert" className="mt-4 text-sm text-signal-danger">
          The rooms could not be read. Reload the page to try again.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-ink-muted">
            {result.total === 1 ? "1 room" : `${result.total} rooms`}, newest first.
          </p>
          <RoomsTable
            caption={`All rooms, newest first, page ${result.page} of ${result.totalPages}.`}
            rooms={result.rooms.map((room) => ({ ...room, createdLabel: formatEastern(room.createdAt) }))}
          />
          <Pager
            basePath={PAGE}
            paramName="page"
            currentPage={result.page}
            totalPages={result.totalPages}
            label="Room pages"
          />
        </>
      )}
    </div>
  );
}
