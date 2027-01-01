/**
 * The checks and answers every mock draft route shares (plan section 14).
 *
 * Owns the order, the same on every route: the feature switch, the session, the
 * suspension, the x-requested-with header, the body. The room service then checks
 * the member's right to the room and claims the rate limit itself, so a route
 * claims none.
 *
 * Each route passes its own suspendedJson() call in, so that
 * lib/account-tracking/suspension-coverage.test.ts can see it made there.
 *
 * ANSWERS
 *   ok       { ok: true, data }
 *   refused  { ok: false, error, code, room?, errors?, openRooms? }
 * 404 means one thing: there is no room here for this member. The feature being off,
 * a wrong code, a closed room, a room for drafters only and a room whose owner removed
 * this member all get the same bytes. Settings that cannot be read are a 503, because a
 * browser in a live draft takes a 404 to mean that its room is gone.
 * Every answer is private and no-store.
 */

import { after, NextResponse } from "next/server";
import { z } from "zod";
import { checkSession, SESSION_UNCHECKED_MESSAGE } from "@/lib/auth/session-check";
import type { RoomCaller } from "@/lib/mock-draft/server/access";
import { tickRoom } from "@/lib/mock-draft/server/advance";
import { refuse, type RefusalCode, type RoomRefusal, type RoomResult } from "@/lib/mock-draft/server/results";
import { requireMockDraftSettings } from "@/lib/mock-draft/settings-store";
import { privateJson, requireFfBeaconHeader } from "@/lib/signal-scout/route-helpers";
import { createClient } from "@/lib/supabase/server";

export type RoomRoute<Extra extends string = never> = {
  params: Promise<Record<"code" | Extra, string>>;
};

/** Passed as () => suspendedJson(). */
type SuspensionCheck = () => Promise<NextResponse | null>;

/** A full queue of 500 is about 21 kB. */
const MAX_BODY_BYTES = 32_768;

const NOT_FOUND: ReadonlySet<RefusalCode> = new Set(["feature_off", "room_closed", "drafters_only", "removed_by_owner"]);

const STATUS: Partial<Record<RefusalCode, number>> = {
  invalid_input: 400,
  name_needed: 400,
  name_not_allowed: 400,
  filtered: 400,
  bad_order: 400,
  not_owner: 403,
  not_your_seat: 403,
  boards_members_only: 403,
  rate_limited: 429,
  create_limit: 429,
  failed: 503,
};

/** Everything not listed is a clash with the room as it is now. */
const CONFLICT = 409;

export function refusalJson(refusal: RoomRefusal): NextResponse {
  if (NOT_FOUND.has(refusal.code)) {
    const { code, message } = refuse("room_closed");
    return privateJson({ ok: false, error: message, code }, 404);
  }
  const { code, message, room, errors, openRooms } = refusal;
  return privateJson(
    {
      ok: false,
      error: message,
      code,
      ...(room ? { room } : {}),
      ...(errors ? { errors } : {}),
      ...(openRooms ? { openRooms } : {}),
    },
    STATUS[code] ?? CONFLICT,
  );
}

function resultJson<T>(result: RoomResult<T>): NextResponse {
  return result.ok ? privateJson({ ok: true, data: result.data }) : refusalJson(result);
}

/** Who is asking, or the response that turns them away. */
async function admit(
  req: Request,
  suspended: SuspensionCheck,
  needsHeader: boolean,
): Promise<{ caller: RoomCaller } | { response: NextResponse }> {
  const settings = await requireMockDraftSettings();
  if (!settings.feature.enabled) return { response: refusalJson(refuse("feature_off")) };

  const session = await checkSession(await createClient());
  if (session.state === "unchecked") {
    const body = { ok: false, error: SESSION_UNCHECKED_MESSAGE, code: "session_unchecked" };
    return { response: privateJson(body, 503) };
  }
  if (session.state === "guest") {
    const body = { ok: false, error: "Sign in to use mock drafts.", code: "signed_out" };
    return { response: privateJson(body, 401) };
  }

  const blocked = await suspended();
  if (blocked) return { response: blocked };

  // A page on another site cannot send this header without our permission.
  if (needsHeader && !requireFfBeaconHeader(req)) {
    const body = { ok: false, error: refuse("invalid_input").message, code: "bad_origin" };
    return { response: privateJson(body, 403) };
  }
  return { caller: { userId: session.userId, settings } };
}

/** Nothing thrown reaches the browser. */
async function safely(req: Request, run: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await run();
  } catch (error) {
    console.error(`[mock draft] ${req.method} route failed`, error);
    return refusalJson(refuse("failed"));
  }
}

/** The body, or null when it is too big, not JSON, or not what the schema allows. */
async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<{ body: T } | null> {
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return null;
  const text = await req.text();
  // The header can be missing or wrong.
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return null;
  let json: unknown;
  try {
    json = text === "" ? {} : JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { body: parsed.data } : null;
}

export function handleRead<T>(
  req: Request,
  suspended: SuspensionCheck,
  run: (caller: RoomCaller) => Promise<RoomResult<T>>,
): Promise<NextResponse> {
  return safely(req, async () => {
    const entry = await admit(req, suspended, true);
    return "response" in entry ? entry.response : resultJson(await run(entry.caller));
  });
}

export interface WriteOptions {
  /** The room's code, to move the draft on after an ok answer: a computer team may be next. */
  tick?: string;
}

export function handleWrite<Body, T>(
  req: Request,
  suspended: SuspensionCheck,
  schema: z.ZodType<Body>,
  run: (caller: RoomCaller, body: Body) => Promise<RoomResult<T>>,
  { tick }: WriteOptions = {},
): Promise<NextResponse> {
  return safely(req, async () => {
    const entry = await admit(req, suspended, true);
    if ("response" in entry) return entry.response;
    const { caller } = entry;
    const read = await readBody(req, schema);
    if (!read) return refusalJson(refuse("invalid_input"));
    const result = await run(caller, read.body);
    if (result.ok && tick !== undefined) {
      after(async () => {
        // The change may have cost the caller their place, as leaving a team does.
        const ticked = await tickRoom(caller, tick, { waitForDue: true, ownChange: true });
        if (!ticked.ok && ticked.code === "failed") console.error("[mock draft] draft not moved on");
      });
    }
    return resultJson(result);
  });
}

export interface Picture {
  bytes: ArrayBuffer;
  /** Worked out from the bytes, never from what the uploader said. */
  type: string;
}

/**
 * For an <img>, which cannot send the header. It changes nothing, and the headers
 * below stop another site from drawing it or a browser from reading it as a page.
 */
export function handlePicture(
  req: Request,
  suspended: SuspensionCheck,
  run: (caller: RoomCaller) => Promise<RoomResult<Picture>>,
): Promise<NextResponse> {
  return safely(req, async () => {
    const entry = await admit(req, suspended, false);
    if ("response" in entry) return entry.response;
    const result = await run(entry.caller);
    if (!result.ok) return refusalJson(result);
    return new NextResponse(result.data.bytes, {
      headers: {
        "Content-Type": result.data.type,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
      },
    });
  });
}
