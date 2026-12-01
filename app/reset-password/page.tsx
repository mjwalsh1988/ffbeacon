import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PageBody } from "@/components/app-shell/page-body";
import { PageMasthead } from "@/components/app-shell/page-masthead";
import {
  RESET_TOKEN_COOKIE,
  RESET_VERIFIED_COOKIE,
} from "@/lib/password-reset";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Choose a new password for your FF Beacon account.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * The page the reset password email leads to, by way of /auth/reset. The flow
 * is described in lib/password-reset.ts. The token itself is never read here
 * or sent to the browser: this only looks at whether one is waiting.
 */
export default async function ResetPasswordPage() {
  const cookieStore = await cookies();
  const canReset =
    Boolean(cookieStore.get(RESET_TOKEN_COOKIE)?.value) ||
    Boolean(cookieStore.get(RESET_VERIFIED_COOKIE)?.value);

  return (
    <main id="main">
      <PageBody width="reading">
        <PageMasthead eyebrow="Account" title="Reset your password" />
        <div className="mx-auto mt-8 max-w-xl rounded-modal border border-line bg-surface p-6 sm:p-8">
          {/* Always the form, also for a link that cannot be used: saving
              clears the cookies read above and re-renders this page, and a
              form swapped out at that moment would lose its own result. */}
          <ResetPasswordForm canReset={canReset} />
        </div>
      </PageBody>
    </main>
  );
}
