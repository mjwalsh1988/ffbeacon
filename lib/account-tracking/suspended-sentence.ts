/**
 * For a client that fetches a route handler: the server's own sentence when the
 * answer is the suspension refusal (lib/account-tracking/reader-access.ts
 * suspendedJson), else null so the caller keeps its usual wording.
 */
export async function suspendedSentence(res: Response): Promise<string | null> {
  if (res.status !== 403) return null;
  try {
    const body = (await res.json()) as { error?: unknown; code?: unknown };
    return body.code === "suspended" && typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}
