/**
 * Sleeper's league member object carries the "mascot message" lines managers
 * write at their opponents, one key per week inside its own metadata. None of
 * that text is ever stored. After league chat, this is the second exception to
 * keeping the full original object in metadata, and it applies to every write
 * of a member object. Only the written lines go: the on/off setting
 * (`mascot_message`), the pose names (`mascot_message_emotion_leg_N`) and the
 * item ids are not written text and stay.
 */
const MASCOT_LINE_PREFIX = "mascot_message_leg";

/** A copy of the member without the written lines. The input is not changed. */
export function withoutMascotLines<T extends { metadata?: unknown }>(user: T): T {
  const metadata = user.metadata;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return user;
  return {
    ...user,
    metadata: Object.fromEntries(
      Object.entries(metadata).filter(([key]) => !key.startsWith(MASCOT_LINE_PREFIX)),
    ),
  };
}
