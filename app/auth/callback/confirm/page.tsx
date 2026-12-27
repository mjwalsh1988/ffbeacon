import type { Metadata } from "next";
import { cookies } from "next/headers";
import { CenteredColumn } from "@/components/app-shell/centered-column";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import {
  EMAIL_LINK_COOKIE,
  EMAIL_LINK_DEFAULT_NEXT,
  EMAIL_LINK_NEXT_COOKIE,
  decodeEmailLink,
} from "@/lib/auth/email-link";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { ConfirmSignInForm } from "./confirm-sign-in-form";

export const metadata: Metadata = {
  title: "Finish signing in",
  description: "Finish signing in to FF Beacon from your emailed link.",
  robots: { index: false, follow: false },
};

/**
 * The page an emailed sign-in link leads to, by way of /auth/callback/email.
 * The flow is described in lib/auth/email-link.ts. Loading this page never
 * spends the token and never sends it to the browser.
 *
 * No referrer policy here, on purpose. The token is in a cookie, not in this
 * address, and under "no-referrer" a form sent before the script loads says
 * "Origin: null", which Next refuses for a server action.
 */
export default async function ConfirmSignInPage() {
  const cookieStore = await cookies();
  const canConfirm = decodeEmailLink(cookieStore.get(EMAIL_LINK_COOKIE)?.value) !== null;
  const next = safeRedirectPath(
    cookieStore.get(EMAIL_LINK_NEXT_COOKIE)?.value,
    EMAIL_LINK_DEFAULT_NEXT,
  );
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main id="main">
      <CenteredColumn>
        <PageMasthead eyebrow="Account" title="Finish signing in" />
        <div className="mt-8">
          {/* Always the form, also for a link that cannot be used: signing in
              clears the cookies read above and re-renders this page, and a
              form swapped out at that moment would lose its own result. */}
          <ConfirmSignInForm
            canConfirm={canConfirm}
            signedIn={user ? { email: user.email ?? null } : null}
            next={next}
          />
        </div>
      </CenteredColumn>
    </main>
  );
}
