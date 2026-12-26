"use client";

import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { confirmEmailLink, type EmailLinkResult } from "@/app/login/email-link-actions";
import {
  EMAIL_LINK_MISSING_MESSAGE,
  EMAIL_LINK_UNREACHABLE_MESSAGE,
} from "@/lib/auth/email-link";

const HEADING_CLASS =
  "break-words text-base font-semibold text-ink focus:outline-none focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The button on /auth/callback/confirm. It sends nothing: which account it
 * signs in to is decided on the server from the emailed token
 * (app/login/email-link-actions.ts). That account is named afterward, in the
 * heading focus moves to, because an emailed link works in any browser and
 * could have been sent by someone else.
 *
 * THE PRESS
 *   The form's action is the server action itself, so a press before the script
 *   loads, or with none, still works. With script, onSubmit makes the call
 *   instead, so a dropped connection is a sentence here and not the site's
 *   error page.
 *
 * `canConfirm`, `signedIn` and `next` are read once, when the form first
 * appears. Signing in clears the cookies and changes the session the page
 * derives them from, and the later values must not replace what the reader is
 * looking at. A dead or missing link is the exception for the account: the
 * answer to a press carries the one in the browser at that moment.
 */
export function ConfirmSignInForm({
  canConfirm,
  signedIn,
  next,
}: {
  canConfirm: boolean;
  /** The account already in this browser, or null when there is none. */
  signedIn: { email: string | null } | null;
  next: string;
}) {
  const [initial] = useState(() => ({ canConfirm, signedIn, next }));
  // The answer to a form the browser sent itself.
  const [posted, formAction] = useActionState<EmailLinkResult>(
    confirmEmailLink,
    initial.canConfirm
      ? { kind: "idle" }
      : { kind: "missing", message: EMAIL_LINK_MISSING_MESSAGE, signedIn: initial.signedIn },
  );
  // The answer to a call made from here.
  const [called, setCalled] = useState<EmailLinkResult | null>(null);
  const [pending, startTransition] = useTransition();
  const result = called ?? posted;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    // Cleared so that the same message a second time is announced again.
    setCalled({ kind: "idle" });
    startTransition(async () => {
      try {
        setCalled(await confirmEmailLink());
      } catch {
        setCalled({ kind: "retry", message: EMAIL_LINK_UNREACHABLE_MESSAGE });
      }
    });
  };

  // When the button is replaced by its result, focus goes to the result's
  // heading, whose description says the rest. Not on first load. That is the
  // one announcement: no alert or live region repeats it.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadedRef = useRef(result);
  const messageId = useId();
  useEffect(() => {
    if (result === loadedRef.current) return;
    if (result.kind !== "idle" && result.kind !== "retry") headingRef.current?.focus();
  }, [result]);

  const heading = (text: React.ReactNode) => (
    <h2 ref={headingRef} tabIndex={-1} aria-describedby={messageId} className={HEADING_CLASS}>
      {text}
    </h2>
  );
  const signInLink = `/login?next=${encodeURIComponent(initial.next)}`;

  if (result.kind === "expired" || result.kind === "missing") {
    const account = result.signedIn;
    return (
      <div>
        {heading(result.kind === "missing" ? "No sign-in link here" : "This link cannot be used")}
        <div id={messageId} className="mt-2 space-y-2 break-words text-sm text-ink">
          <p>{result.message}</p>
          {account && (
            <p>
              {account.email ? (
                <>
                  You are still signed in as{" "}
                  <span className="font-semibold">{account.email}</span>.
                </>
              ) : (
                "You are still signed in."
              )}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {account && <SignedInActions next={initial.next} />}
          <a href={signInLink} className={account ? "ss-btn ss-btn-outline" : "ss-btn"}>
            Go to the sign-in page
          </a>
        </div>
      </div>
    );
  }

  if (result.kind === "done") {
    return (
      <div>
        {heading(result.email ? `You are signed in as ${result.email}` : "You are signed in")}
        <p id={messageId} className="mt-2 text-sm text-ink-muted">
          If that is not your account, sign out now and do not use it.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <SignedInActions next={result.next} />
        </div>
      </div>
    );
  }

  const account = initial.signedIn;
  return (
    <form action={formAction} onSubmit={submit} className="space-y-4">
      {account ? (
        <p className="break-words text-sm text-ink">
          {account.email ? (
            <>
              You are already signed in as{" "}
              <span className="font-semibold">{account.email}</span>.
            </>
          ) : (
            "You are already signed in."
          )}{" "}
          This link may be for a different account. Signing in with it replaces the account in this
          browser.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">
          Use the button to sign in with your emailed link. The next screen names the account.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          // aria-disabled keeps focus on the button while the request runs.
          aria-disabled={pending ? true : undefined}
          className="ss-btn aria-disabled:opacity-50"
        >
          {pending ? "Signing in..." : "Sign in with this link"}
        </button>
        {account && (
          <a href={initial.next} className="ss-btn ss-btn-outline">
            Stay signed in
          </a>
        )}
      </div>
      <div aria-live="polite" className="min-h-[1.25rem]">
        {result.kind === "retry" && (
          <p className="border-l-2 border-flare-ink py-1 pl-3 text-sm font-semibold text-flare-ink">
            {result.message}
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * Go on, or leave the account. Both are full page loads, not client
 * transitions: the site header and the sign-in analytics need one.
 */
function SignedInActions({ next }: { next: string }) {
  return (
    <>
      <a href={next} className="ss-btn">
        Continue
      </a>
      <form action="/auth/signout" method="post">
        <button type="submit" className="ss-btn ss-btn-outline">
          Sign out
        </button>
      </form>
    </>
  );
}
