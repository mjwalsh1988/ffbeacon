/**
 * The path and query the save notice's sign-in link comes back to.
 *
 * A caller names its own path and the query values the page was opened with.
 * Empty and missing values are left out, so a page opened with no query gives
 * back the bare path. The values are encoded here; the notice then runs the
 * whole string through safeRedirectPath before it reaches the link.
 */
export function noticeNextPath(
  path: string,
  query: Record<string, string | null | undefined> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const trimmed = value?.trim();
    if (trimmed) params.set(key, trimmed);
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
