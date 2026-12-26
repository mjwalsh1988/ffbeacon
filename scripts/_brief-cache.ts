/**
 * Ask the live site to drop its saved Brief data after a script changed
 * articles. Without it a removed article stays public until midnight UTC.
 */

/** Not NEXT_PUBLIC_SITE_URL: a local .env points that at localhost, and these
 *  scripts write to the live database. */
const SITE_ORIGIN = process.env.BRIEF_CACHE_SITE_URL ?? "https://ffbeacon.com";

export async function clearLiveBriefCache(): Promise<void> {
  let problem: string;
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new Error("CRON_SECRET is not set");
    const res = await fetch(`${SITE_ORIGIN}/api/admin/brief-cache`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      redirect: "error",
    });
    const body = (await res.json().catch(() => null)) as { cleared?: boolean } | null;
    if (res.ok && body?.cleared) {
      console.log("Cleared the live site's saved Brief data.");
      return;
    }
    problem = `the site answered ${res.status}`;
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err);
  }
  process.exitCode = 1;
  console.error(
    `\nWARNING: the live site's saved Brief data was NOT cleared (${problem}).\n` +
      "Changed or removed articles can stay public until midnight UTC.\n" +
      `To clear it now: sign in as admin, open ${SITE_ORIGIN}/admin/beacon-brief/categories and save any category without changing it.`,
  );
}
