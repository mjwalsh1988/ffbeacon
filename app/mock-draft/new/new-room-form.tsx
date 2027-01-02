"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useArrivalFocus } from "@/components/mock-draft/arrival-focus";
import { BOARDS_UNREAD } from "@/components/mock-draft/room/use-own-view";
import { RoomAnnouncerProvider } from "@/components/mock-draft/room-announcer";
import {
  beginCreation,
  endCreation,
  failCreation,
  hasFreshCreationNote,
  noteCreationStarted,
  putBackCreationNote,
  reachStep,
} from "@/components/mock-draft/setup/room-creation";
import { LeagueProblemNotice } from "@/components/mock-draft/setup/league-problem-notice";
import {
  SetupForm,
  type SetupCreateResult,
  type SetupFormProps,
  type SetupRoomSettings,
} from "@/components/mock-draft/setup/setup-form";
import { MOCK_DRAFT_HREF } from "@/lib/listed-tools";
import type { LeagueProblem } from "@/lib/mock-draft/league-setup";
import { callRoomApi, roomApi } from "@/lib/mock-draft/room-api";
import type { BoardChoices } from "@/lib/mock-draft/server/board-choices";
import type { RoomSettingsError } from "@/lib/mock-draft/settings";
import type { OrderingSelection } from "@/lib/mock-draft/types";

/** The setup form with its requests (design spec 3.6). The form goes to the room itself. */

const LOADING: BoardChoices = { ...BOARDS_UNREAD, boardsProblem: null };

/** A create is refused as room_closed only when the switch is off: there is no room yet. */
const SWITCHED_OFF = "Mock drafts are switched off right now. Check back soon.";

/** What the form is answered, with the server's code kept for the loading page. */
type CreateAnswer =
  | Extract<SetupCreateResult, { ok: true }>
  | (Extract<SetupCreateResult, { ok: false }> & { reason?: string });

/** The usual order needs no saving. */
const savesOrder = (ordering: OrderingSelection) => ordering.id !== "values" || ordering.formatSlug !== null;

export async function createRoomFromSetup(
  settings: SetupRoomSettings,
  ordering: OrderingSelection,
  onMade?: (code: string) => void,
): Promise<CreateAnswer> {
  const made = await callRoomApi<{ code: string }>("", settings);
  if (!made.ok) {
    // The room may exist all the same, and the form has words for that.
    if (made.code === "no_answer") throw new Error("no answer");
    return {
      ok: false,
      reason: made.code,
      message: made.code === "room_closed" ? SWITCHED_OFF : made.message,
      errors: made.errors as RoomSettingsError[] | undefined,
      openRooms: made.openRooms,
    };
  }
  const { code } = made.data;
  if (!savesOrder(ordering)) return { ok: true, code };
  onMade?.(code);
  const saved = await roomApi(code).post("/order", ordering);
  return { ok: true, code, ...(saved.ok ? {} : { orderingFailed: true }) };
}

/** The same requests, with the loading page told how far they are. */
export async function createRoomWithProgress(
  settings: SetupRoomSettings,
  ordering: OrderingSelection,
): Promise<SetupCreateResult> {
  const run = beginCreation(savesOrder(ordering));
  const noteBefore = noteCreationStarted();
  let result: CreateAnswer;
  try {
    result = await createRoomFromSetup(settings, ordering, (code) => reachStep(run, "order", code));
  } catch (error) {
    // The form has words and a link for a lost answer. The note stays.
    endCreation(run);
    throw error;
  }
  if (result.ok) {
    reachStep(run, "open", result.code, result.orderingFailed === true);
    return result;
  }
  putBackCreationNote(noteBefore);
  // The form links each of these to what fixes it, so it takes them.
  if (result.errors?.length || result.openRooms?.length) endCreation(run);
  else {
    const message = result.reason === "failed" ? "Something went wrong on our side." : result.message;
    failCreation(run, { kind: "refused", code: result.reason, message });
  }
  return result;
}

export function NewRoomForm({
  leagueProblem,
  ...props
}: Omit<
    SetupFormProps,
    "mode" | "boardOffer" | "myBoards" | "staffBoards" | "boardsProblem" | "adpDates" | "onCreate"
  > & {
  /** Why the league in the address was not used. The form is then the normal one. */
  leagueProblem?: LeagueProblem | null;
}) {
  const [boards, setBoards] = useState<BoardChoices>(LOADING);
  useArrivalFocus();
  const router = useRouter();
  /** False once the reader has left the form. */
  const here = useRef(true);
  const [mayHaveRoom, setMayHaveRoom] = useState(false);
  useEffect(() => {
    here.current = true;
    setMayHaveRoom(hasFreshCreationNote());
    return () => {
      here.current = false;
    };
  }, []);

  /** Someone who left mid-way is never pulled into the room: the form hears nothing more. */
  const create: SetupFormProps["onCreate"] = async (settings, ordering) => {
    try {
      const result = await createRoomWithProgress(settings, ordering);
      if (here.current) return result;
    } catch (error) {
      if (here.current) throw error;
    }
    // A rooms list now on screen shows the new room.
    router.refresh();
    return new Promise<never>(() => {});
  };

  useEffect(() => {
    let gone = false;
    void callRoomApi<BoardChoices>("/boards").then((answer) => {
      if (!gone) setBoards(answer.ok ? answer.data : { ...BOARDS_UNREAD, adpDates: null });
    });
    return () => {
      gone = true;
    };
  }, []);
  return (
    <RoomAnnouncerProvider>
      {mayHaveRoom && (
        <div className="mb-6 border-l-4 border-accent pl-4">
          <p className="font-bold text-ink">
            You may already have a new room. Check your rooms before you make another one.
          </p>
          <Link
            href={MOCK_DRAFT_HREF as Route}
            className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4"
          >
            Check your rooms
          </Link>
        </div>
      )}
      {leagueProblem && <LeagueProblemNotice problem={leagueProblem} />}
      <SetupForm {...props} {...boards} onCreate={create} />
    </RoomAnnouncerProvider>
  );
}
