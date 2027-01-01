import type { Route } from "next";
import Link from "next/link";
import { Check, Pause, Users } from "lucide-react";
import { GradeLetter } from "@/components/draft-grading/grade-letter";
import { formatEastern } from "@/lib/datetime";
import { placeOf } from "@/lib/mock-draft/grade-words";
import { pickLabel } from "@/lib/mock-draft/order";
import type { TeamGrade } from "@/lib/mock-draft/server/finish-room";
import type { MyRoom } from "@/lib/mock-draft/server/my-rooms";

/**
 * One room in "Your mock drafts" (design spec 3, P19). The square at the left differs by
 * state in its fill, its border and its mark, and the state is a word in the link's name.
 */

const STATE: Record<MyRoom["status"], { word: string; tag: string; square: string }> = {
  live: { word: "Live", tag: "ss-tag ss-tag-lamp", square: "border-lamp bg-lamp text-on-lamp" },
  paused: { word: "Paused", tag: "ss-tag ss-tag-dashed", square: "border-dashed border-ink text-ink" },
  lobby: { word: "Lobby", tag: "ss-tag", square: "border-ink text-ink" },
  complete: { word: "Finished", tag: "ss-tag ss-tag-wash", square: "border-line-soft bg-wash text-ink" },
};

function details(room: MyRoom): string {
  const size = `${room.formatName ? `${room.formatName}, ` : ""}${room.teams} teams.`;
  if (room.status === "complete") return `${size} Finished ${formatEastern(room.at)}.`;
  const last = `Last active ${formatEastern(room.at)}.`;
  if (room.status === "lobby") return `${size} Not started. ${last}`;
  if (room.currentPickNo === null) return `${size} ${last}`;
  const { round, pickInRound } = pickLabel(room.currentPickNo, room.teams);
  return `${size} Round ${round}, pick ${pickInRound}. ${last}`;
}

function Mark({ status }: { status: MyRoom["status"] }) {
  // Blinks three times and stops.
  if (status === "live") return <span className="md-blink h-5 w-5 bg-on-lamp" />;
  const Icon = status === "paused" ? Pause : status === "lobby" ? Users : Check;
  return <Icon className="h-6 w-6" />;
}

function Grade({ mark }: Pick<TeamGrade, "mark">) {
  return (
    <p className="ss-display col-start-1 row-start-1 flex h-16 w-16 items-center justify-center bg-violet text-[48px] text-on-violet">
      <span className="sr-only">Grade </span>
      <GradeLetter {...mark} />
    </p>
  );
}

export function RoomRow({ room }: { room: MyRoom }) {
  const { word, tag, square } = STATE[room.status];
  const finished = room.status === "complete";
  const grade = finished ? room.grade : undefined;
  const path = `/mock-draft/${room.code}${finished ? "/results" : ""}`;
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] items-start gap-4 border-b border-line-soft py-4">
      {/* The words come first in the code, so the room is heard before its grade. */}
      <div className="col-start-2 row-start-1 min-w-0">
        <Link
          href={path as Route}
          prefetch={false}
          className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-ink hover:underline"
        >
          <span className="ss-display min-w-0 text-[28px] [overflow-wrap:anywhere]">{room.name}</span>
          <span className="sr-only">, </span>
          <span className={tag}>{word}</span>
          {room.myTurn && (
            <>
              <span className="sr-only">, </span>
              <span className="ss-tag ss-tag-violet">Your turn</span>
            </>
          )}
        </Link>
        {grade && <p className="font-bold text-ink">{`${placeOf(grade.rank, room.teams, grade.tied)} teams.`}</p>}
        {grade === null && <p className="text-ink">This draft was not graded.</p>}
        <p className="text-ink-muted">{details(room)}</p>
      </div>
      {grade ? (
        <Grade mark={grade.mark} />
      ) : (
        <span aria-hidden="true" className={`col-start-1 row-start-1 flex h-16 w-16 items-center justify-center border-2 ${square}`}>
          <Mark status={room.status} />
        </span>
      )}
    </li>
  );
}
