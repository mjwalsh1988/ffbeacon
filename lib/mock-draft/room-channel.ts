/**
 * The live channel of one mock draft room (plan 7.2, research/realtime-and-limits.md).
 *
 * Owns joining, joining again and leaving. The channel is always private, joins
 * with the member's own token, and never uses presence: who is here comes from
 * the server. It says what happened and reads nothing itself. Framework free.
 */

import type { RealtimeChannel } from "@supabase/supabase-js";
import { ROOM_EVENT_NAMES, readEvent } from "./room-store";
import type { RoomEvent } from "./types";

type Supabase = ReturnType<typeof import("@/lib/supabase/client").createClient>;

export interface ChannelHandlers {
  onEvent(event: RoomEvent): void;
  /** Joined, or joined again: read the room, because events may have been missed. */
  onJoined(): void;
  /** Not joined for now. Can be called many times. */
  onDown(): void;
  /** Signed out, or signed in as someone else. The channel has been left. */
  onSignedOut(): void;
}

export interface RoomChannel {
  /** Joins again at once if the channel is down, for a tab that comes back. */
  wake(): void;
  close(): void;
}

const JOIN_WAIT_MS = 10_000;
const MAX_RETRY_MS = 30_000;

/**
 * The removal still running for each topic. Asking for a topic while its old
 * channel is leaving gives back the old one, which never answers.
 */
const removals = new Map<string, Promise<unknown>>();

export function openRoomChannel(topic: string, handlers: ChannelHandlers): RoomChannel {
  let closed = false;
  let attempt = 0;
  let joining = false;
  let supabase: Supabase | null = null;
  let channel: RealtimeChannel | null = null;
  let userId: string | null = null;
  let stopAuth: (() => void) | null = null;
  let joinTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const drop = () => {
    clearTimeout(joinTimer);
    if (!supabase || !channel) return;
    const old = channel;
    // Set first, so the late CLOSED of the old channel is ignored.
    channel = null;
    const removal: Promise<unknown> = supabase
      .removeChannel(old)
      .catch(() => undefined)
      .then(() => {
        if (removals.get(topic) === removal) removals.delete(topic);
      });
    removals.set(topic, removal);
  };

  const close = () => {
    closed = true;
    clearTimeout(retryTimer);
    stopAuth?.();
    stopAuth = null;
    drop();
  };

  const retryLater = () => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void join(), Math.min(MAX_RETRY_MS, 1000 * 2 ** attempt));
    attempt += 1;
  };

  const connect = async () => {
    if (!supabase) {
      const { createClient } = await import("@/lib/supabase/client");
      if (closed) return;
      supabase = createClient();
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        const now = session?.user.id ?? null;
        if (event !== "SIGNED_OUT" && (now === null || userId === null || now === userId)) {
          userId ??= now;
          return;
        }
        if (closed) return;
        close();
        handlers.onSignedOut();
      });
      stopAuth = () => data.subscription.unsubscribe();
    }
    await removals.get(topic);
    if (closed) return;
    // Without this the join goes out as a visitor and is refused.
    await supabase.realtime.setAuth();
    if (closed || channel) return;

    const next = supabase.channel(topic, { config: { private: true } });
    channel = next;
    for (const name of ROOM_EVENT_NAMES) {
      next.on("broadcast", { event: name }, ({ payload }: { payload?: unknown }) => {
        if (closed || channel !== next) return;
        const event = readEvent(name, payload);
        if (event) handlers.onEvent(event);
      });
    }
    joinTimer = setTimeout(handlers.onDown, JOIN_WAIT_MS);
    next.subscribe((status) => {
      if (closed || channel !== next) return;
      clearTimeout(joinTimer);
      if (status === "SUBSCRIBED") {
        attempt = 0;
        handlers.onJoined();
        return;
      }
      handlers.onDown();
      // After an error or a time out the client tries again itself. After CLOSED it does not.
      if (status !== "CLOSED") return;
      drop();
      retryLater();
    });
  };

  const join = async () => {
    if (closed || channel || joining) return;
    joining = true;
    clearTimeout(retryTimer);
    try {
      await connect();
    } catch {
      if (!closed) {
        handlers.onDown();
        retryLater();
      }
    } finally {
      joining = false;
    }
  };

  void join();
  return { wake: () => void join(), close };
}
