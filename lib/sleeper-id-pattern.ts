/**
 * The shape of a Sleeper league, user or roster id as it arrives in a URL or a
 * request. Kept in a module of its own, with no imports, so a client component
 * can use it without pulling a server-only loader into the browser bundle.
 */
export const SLEEPER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
