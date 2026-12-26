/**
 * Which form sent a row of guide_question_submissions. The About, contact and
 * author pages carry both the contact form and the guide's question form, so the
 * page cannot say which it was. Null means it was not recorded: such a row is
 * kept private (never published) and is never deleted automatically.
 */
export type FormKind = "question" | "message";

export function toFormKind(value: unknown): FormKind | null {
  return value === "question" || value === "message" ? value : null;
}
