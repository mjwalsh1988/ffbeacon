"use client";

import { useEffect, useState } from "react";
import { createClockWarnings } from "@/lib/mock-draft/announce-lines";
import type { AnnounceSettings } from "@/lib/mock-draft/announce-settings";
import type { PickTimerSeconds, RoomStatus } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";
import { useCountdown, type CountdownInput } from "./use-countdown";

/**
 * Says the time warnings on the reader's own turn. It draws nothing and is a
 * part of its own so the seconds do not draw the whole room again.
 */
export function ClockVoice({
  pickNo,
  myTurn,
  status,
  pickTimerSeconds,
  settings,
  ...clock
}: CountdownInput & {
  pickNo: number;
  myTurn: boolean;
  status: RoomStatus;
  pickTimerSeconds: PickTimerSeconds;
  settings: AnnounceSettings;
}) {
  const announcer = useRoomAnnouncer();
  const [warn] = useState(createClockWarnings);
  const msLeft = useCountdown(clock);
  useEffect(() => {
    const line = warn({ pickNo, msLeft, pickTimerSeconds, myTurn, status, settings });
    if (line) announcer.say([line]);
  }, [warn, pickNo, msLeft, pickTimerSeconds, myTurn, status, settings, announcer]);
  return null;
}
