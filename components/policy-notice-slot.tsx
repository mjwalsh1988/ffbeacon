import { cookies } from "next/headers";
import { PolicyNotice } from "@/components/policy-notice";
import { POLICY_NOTICE_COOKIE, policyNoticeDue } from "@/lib/legal/policy-notice";

/** Decides on the server, so a dismissed notice never flashes or shifts the page. */
export async function PolicyNoticeSlot() {
  const dismissed = (await cookies()).get(POLICY_NOTICE_COOKIE)?.value;
  return policyNoticeDue(dismissed, new Date()) ? <PolicyNotice /> : null;
}
