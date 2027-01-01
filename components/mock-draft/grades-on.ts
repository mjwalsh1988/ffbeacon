/**
 * Whether a page may promise a draft grade. It follows the switch the results page
 * follows, and a failed read promises nothing.
 */

import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { createAdminClient } from "@/lib/supabase/server";

export async function gradesOn(): Promise<boolean> {
  const read = await readOnTheClockSettings(createAdminClient());
  return read.ok && read.settings.grades.enabled;
}
