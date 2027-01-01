/**
 * How the browser asks the mock draft routes for something (plan section 14).
 *
 * Owns the header, the time limit and the reading of an answer. A refusal keeps
 * the server's own sentence. No answer at all, or one that is not ours, comes
 * back as code "no_answer", so a caller never mistakes a lost connection for a
 * decision by the server. Never throws. Safe in the browser.
 */

import type { RoomFigures } from "./server/results";

export interface ApiRefusal {
  ok: false;
  /** The server's code, or "no_answer". */
  code: string;
  /** Plain words, safe to show as they are. */
  message: string;
  status: number;
  room: RoomFigures | null;
  errors?: { field?: string; message: string }[];
  openRooms?: { code: string; name: string }[];
}

export type ApiResult<T> = { ok: true; data: T } | ApiRefusal;

export const NO_ANSWER_LINE = "That did not work. Check your connection and try again.";
const TIME_LIMIT_MS = 15_000;
/** A start builds the whole player list, and its route may run for two minutes. */
const START_TIME_LIMIT_MS = 60_000;

const noAnswer = (status = 0): ApiRefusal => ({
  ok: false,
  code: "no_answer",
  message: NO_ANSWER_LINE,
  status,
  room: null,
});

/** Leave `body` out to read, or pass one (`{}` for none) to change something. */
export async function callRoomApi<T>(path: string, body?: object): Promise<ApiResult<T>> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), path.endsWith("/start") ? START_TIME_LIMIT_MS : TIME_LIMIT_MS);
  try {
    const response = await fetch(`/api/mock-draft${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "x-requested-with": "ff-beacon",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: stop.signal,
    });
    const json: unknown = await response.json();
    if (typeof json !== "object" || json === null) return noAnswer(response.status);
    const answer = json as Record<string, unknown>;
    if (response.ok && answer.ok === true) return { ok: true, data: answer.data as T };
    if (typeof answer.error !== "string" || typeof answer.code !== "string") return noAnswer(response.status);
    return {
      ok: false,
      code: answer.code,
      message: answer.error,
      status: response.status,
      room: (answer.room as RoomFigures | undefined) ?? null,
      ...(Array.isArray(answer.errors) ? { errors: answer.errors as ApiRefusal["errors"] } : {}),
      ...(Array.isArray(answer.openRooms) ? { openRooms: answer.openRooms as ApiRefusal["openRooms"] } : {}),
    };
  } catch {
    return noAnswer();
  } finally {
    clearTimeout(timer);
  }
}

/** One room's routes. An empty path reads the room, which also joins it. */
export function roomApi(code: string) {
  const base = `/${encodeURIComponent(code)}`;
  return {
    get: <T>(path = "") => callRoomApi<T>(`${base}${path}`),
    post: <T>(path: string, body: object = {}) => callRoomApi<T>(`${base}${path}`, body),
  };
}

export type RoomApi = ReturnType<typeof roomApi>;
