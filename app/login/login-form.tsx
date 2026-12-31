"use client";

import { use, useEffect, useId, useRef, useState, useTransition } from "react";
import { PasswordRules } from "@/components/password-rules";
import { trackEvent } from "@/lib/analytics";
import Link from "next/link";
import {
  isExistingAccountError,
  isLoginNoticeCode,
  isRefusedEmailError,
  loginErrorMessage,
  loginFormErrorMessage,
  type LoginMethod,
} from "@/lib/auth/login-errors";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULES,
  passwordStrengthError,
} from "@/lib/password-rules";
import { safeRedirectPath } from "@/lib/safe-redirect";
import {
  recordPasswordSignInAction,
  recordPasswordSignUpAction,
} from "./actions";
import { requestPasswordResetAction } from "./password-reset-actions";
import {
  SIGNUP_SIGNALS_COOKIE,
  SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS,
  SIGNUP_SIGNALS_COOKIE_PATH,
  emailKeyOf,
  encodeSignupSignals,
  secondsSince,
  trapWasFilled,
} from "./signup-signals";

type Mode = "signin" | "signup";

type BrowserClient = ReturnType<typeof import("@/lib/supabase/client").createClient>;

const LEGAL_LINK =
  "inline-flex min-h-11 items-center font-medium text-violet-ink underline underline-offset-2";

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "notice"; message: string }
  | { kind: "sent_magic"; email: string }
  | { kind: "sent_confirm"; email: string }
  | { kind: "sent_reset"; email: string }
  | { kind: "signed_in" };

/** The longest a password sign-in waits for its record before leaving. */
const SIGN_IN_RECORD_WAIT_MS = 500;

/** How long after load a notice is added, so the live region is already heard. */
const NOTICE_DELAY_MS = 500;

export function LoginForm({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    error?: string;
    sent?: string;
    next?: string;
  }>;
}) {
  const initial = use(searchParamsPromise);
  const [mode, setMode] = useState<Mode>("signin");
  const [usePassword, setUsePassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<Status>(
    // Only a fixed message for a known code; nothing from the URL is shown.
    initial.error
      ? isLoginNoticeCode(initial.error)
        ? // Added after load (below), or it would not be announced.
          { kind: "idle" }
        : { kind: "error", message: loginErrorMessage(initial.error) }
      : // Nothing in the app sets ?sent= today, so it is shown only when it is
        // shaped like an email address, never as free text from a link.
        typeof initial.sent === "string" &&
          initial.sent.length <= 254 &&
          /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(initial.sent)
        ? { kind: "sent_magic", email: initial.sent }
        : { kind: "idle" },
  );
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!isLoginNoticeCode(initial.error)) return;
    const message = loginErrorMessage(initial.error);
    const timer = setTimeout(
      () => setStatus({ kind: "notice", message }),
      NOTICE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [initial.error]);

  const emailId = useId();
  const passwordId = useId();
  const trapId = useId();
  const errorId = useId();
  const passwordRulesId = useId();

  // A new account's password has to meet the same rules as a changed one
  // (lib/password-rules.ts), and Supabase enforces them again. Signing in
  // checks nothing here: an older account may hold a password from before the
  // rules, and it still has to be able to get in.
  const passwordRuleResults = PASSWORD_RULES.map((rule) => ({
    ...rule,
    passed: rule.test(password),
  }));
  // The checklist belongs to making an account only. Named, so it is not
  // mistaken for the sign-up-only rendering the trap field must never have.
  const showPasswordRules = mode === "signup";
  // True from a refused sign-up until the password is next edited. It marks
  // the field invalid, and editing clears the message, so a second refusal
  // puts a fresh alert on the page and is announced again.
  const [passwordRefused, setPasswordRefused] = useState(false);
  const headingId = "login-form-heading";

  // Two quiet signals for the admin accounts page (app/login/actions.ts):
  // when this form appeared, and a field no person fills in. Neither is ever
  // checked here, and neither can stop or slow a sign-up.
  const mountedAtRef = useRef<number | null>(null);
  const trapRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    mountedAtRef.current = Date.now();
  }, []);

  // Switching between the email link and a password removes the button that
  // was pressed, which would drop keyboard focus to the top of the page. Focus
  // goes to the field the switch is about instead: the password field when it
  // appears, the email field when it goes. Only after a press, never on load.
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const focusAfterSwitchRef = useRef(false);
  const switchEntry = (toPassword: boolean) => {
    focusAfterSwitchRef.current = true;
    setUsePassword(toPassword);
  };
  useEffect(() => {
    if (!focusAfterSwitchRef.current) return;
    focusAfterSwitchRef.current = false;
    (usePassword ? passwordRef.current : emailRef.current)?.focus();
  }, [usePassword]);

  // Always use the live browser origin so OAuth round-trips land back on
  // the same environment the user started in. `NEXT_PUBLIC_SITE_URL` is
  // canonical (production) and would route dev sessions to the live site.
  const siteUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL ?? "");

  // Sanitize the post-login destination. Must be a same-origin path;
  // anything else is rejected as an open-redirect attempt. /my-beacon is the
  // default landing for logged-in users. lib/safe-redirect.ts says why a
  // prefix check is not enough (browsers strip tabs and newlines before they
  // parse, so "/", a tab and "/" is protocol-relative by the time it is used).
  const safeNext = safeRedirectPath(initial.next, "/my-beacon");
  // The OAuth/email flows redirect through /auth/callback which only
  // honors `?next=` for same-origin paths, so we forward the validated
  // path along for the round-trip back here from Supabase.
  const callbackUrl = `${siteUrl}/auth/callback?next=${encodeURIComponent(safeNext)}`;

  // True from a reset asked for with no address, or an address the service
  // refused, until the address is edited.
  const [emailRefused, setEmailRefused] = useState(false);

  const showFailure = (
    error: Parameters<typeof loginFormErrorMessage>[0],
    method: LoginMethod,
  ) => {
    setStatus({ kind: "error", message: loginFormErrorMessage(error, method) });
    if (method !== "provider" && isRefusedEmailError(error)) {
      setEmailRefused(true);
      emailRef.current?.focus();
    }
  };

  // The browser Supabase client (242 kB of GoTrue + WebSocket code) is loaded
  // only on the press that needs it, not in /login's own bundle. With the
  // connection gone that load rejects, which inside a transition would swap the
  // whole form for the error page. Null means it failed and the form says so.
  const askSupabase = async <T,>(
    method: LoginMethod,
    call: (supabase: BrowserClient) => Promise<T>,
  ): Promise<T | null> => {
    try {
      const { createClient } = await import("@/lib/supabase/client");
      return await call(createClient());
    } catch {
      showFailure({ name: "AuthRetryableFetchError" }, method);
      return null;
    }
  };

  const signInWith = (provider: "google" | "discord") => {
    setStatus({ kind: "idle" });
    // The finished sign-in is reported by /auth/callback; this counts the
    // attempts, so the two together show how many get lost on the way.
    trackEvent("login_start", { method: provider });
    startTransition(async () => {
      const answer = await askSupabase("provider", (supabase) =>
        supabase.auth.signInWithOAuth({
          provider,
          options: { redirectTo: callbackUrl },
        }),
      );
      if (answer?.error) showFailure(answer.error, "provider");
    });
  };

  // The two signals, read in this one place for both ways of signing up.
  const readFormSignals = () => {
    const trapFilled = trapWasFilled(trapRef.current?.value);
    const secondsToSubmit = secondsSince(mountedAtRef.current, Date.now());
    return { trapFilled, secondsToSubmit };
  };

  // Left for /auth/callback, which reads it when the emailed link is followed
  // (app/login/signup-signals.ts). A browser that refuses the cookie still
  // signs up.
  const leaveSignalsCookie = (reported: string | null) => {
    try {
      if (reported) {
        document.cookie = `${SIGNUP_SIGNALS_COOKIE}=${reported}; Path=${SIGNUP_SIGNALS_COOKIE_PATH}; Max-Age=${SIGNUP_SIGNALS_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax; Secure`;
      }
    } catch {
      // Report only. Nothing waits on it.
    }
  };

  const sendMagicLink = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email) return;
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const answer = await askSupabase("link", (supabase) =>
        supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callbackUrl },
        }),
      );
      if (!answer) return;
      const { error } = answer;
      if (!error) {
        // An email link is how most accounts are made, and the answer above
        // names no account, so the signals are left under a key made from the
        // address. The form cannot tell a new address from a returning one;
        // the database keeps the values only for a brand new account.
        const { trapFilled, secondsToSubmit } = readFormSignals();
        leaveSignalsCookie(
          encodeSignupSignals({
            userId: null,
            emailKey: await emailKeyOf(email),
            trapFilled,
            secondsToSubmit,
          }),
        );
      }
      if (error) {
        showFailure(error, "link");
      } else {
        // "email", the same word /auth/callback reports when the link is
        // followed, so the start and the finish line up in one funnel.
        trackEvent("login_start", { method: "email" });
        setStatus({ kind: "sent_magic", email });
      }
    });
  };

  // Forgot password. The request goes through the server, which answers the
  // same way whether or not the address has an account, so the message below
  // never confirms one exists (app/login/password-reset-actions.ts).
  const requestPasswordReset = () => {
    // aria-disabled, not disabled, keeps focus on the button while a request
    // is in flight; this is what actually stops a second one.
    if (pending) return;
    const address = email.trim();
    if (!address) {
      setEmailRefused(true);
      setStatus({
        kind: "error",
        message:
          "Enter your email address above, then choose Forgot your password again.",
      });
      emailRef.current?.focus();
      return;
    }
    setStatus({ kind: "idle" });
    startTransition(async () => {
      try {
        const result = await requestPasswordResetAction(address);
        if (result.ok) {
          setStatus({ kind: "sent_reset", email: address });
        } else {
          setStatus({ kind: "error", message: result.error });
        }
      } catch {
        setStatus({
          kind: "error",
          message: "We could not send the reset email. Please try again.",
        });
      }
    });
  };

  const submitPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email || !password) return;
    const refusal = mode === "signup" ? passwordStrengthError(password) : null;
    if (refusal) {
      // Names the first rule not met, so the message changes as rules are met.
      setStatus({ kind: "error", message: refusal });
      setPasswordRefused(true);
      passwordRef.current?.focus();
      return;
    }
    setStatus({ kind: "idle" });
    startTransition(async () => {
      if (mode === "signin") {
        const answer = await askSupabase("signin", (supabase) =>
          supabase.auth.signInWithPassword({ email, password }),
        );
        if (!answer) return;
        const { error } = answer;
        if (error) {
          showFailure(error, "signin");
        } else {
          // Password sign-in never passes through /auth/callback, so it is
          // reported here.
          trackEvent("login", { method: "password" });
          setStatus({ kind: "signed_in" });
          // Written down on the server for the admin accounts page. Leaving
          // the page can drop the report, so wait for it, but only briefly. A
          // slow or failed record never holds up the sign-in.
          await Promise.race([
            recordPasswordSignInAction().catch(() => {}),
            new Promise<void>((resolve) => setTimeout(resolve, SIGN_IN_RECORD_WAIT_MS)),
          ]);
          // Hard-navigate so the server-rendered shell picks up the new
          // session cookie immediately instead of a stale auth state.
          window.location.assign(safeNext);
        }
      } else {
        const answer = await askSupabase("signup", (supabase) =>
          supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: callbackUrl },
          }),
        );
        if (!answer) return;
        const { data, error } = answer;
        if (!error && data.user) {
          // The trap field and the timing are only recorded. A filled trap
          // does not stop the sign-up, and nothing waits on either report.
          const { trapFilled, secondsToSubmit } = readFormSignals();
          // Left in a cookie for /auth/callback as well as sent below, so one
          // lost report does not lose the values.
          leaveSignalsCookie(
            encodeSignupSignals({
              userId: data.user.id,
              trapFilled,
              secondsToSubmit,
            }),
          );
          void recordPasswordSignUpAction({
            userId: data.user.id,
            trapFilled,
            secondsToSubmit,
          }).catch(() => {});
        }
        if (error && isExistingAccountError(error)) {
          setStatus({ kind: "sent_confirm", email });
        } else if (error) {
          showFailure(error, "signup");
        } else if (data.user && !data.session) {
          // Email confirmation required, Supabase will send the
          // confirmation link, no session yet.
          setStatus({ kind: "sent_confirm", email });
        } else {
          // Auto-confirm path (rare in production): respect the next
          // round-trip just like password sign-in. The confirm-by-email path
          // is reported by /auth/callback instead, when the link is followed.
          trackEvent("sign_up", { method: "password" });
          setStatus({ kind: "signed_in" });
          window.location.assign(safeNext);
        }
      }
    });
  };

  return (
    <div className="ss-form-box">
      <p className="ss-kicker">
        {mode === "signin" ? "Welcome back" : "Get started"}
      </p>
      <h2
        id={headingId}
        className="ss-display mt-2 text-[clamp(32px,4vw,44px)]"
      >
        {mode === "signin"
          ? "Sign in to your account."
          : "Create a free account."}
      </h2>

      {/* Above every way in, so it is read before an account is made. The
          email link makes accounts from the sign-in view too. */}
      <p className="mt-4 text-sm text-ink-muted">
        By signing in or creating an account you agree to the{" "}
        <Link href="/terms" className={LEGAL_LINK}>
          Terms of Service
        </Link>
        . What we collect is in the{" "}
        <Link href="/privacy" className={LEGAL_LINK}>
          Privacy Policy
        </Link>
        .
      </p>

      {/* OAuth row, horizontal on desktop, stacked on mobile per design. */}
      <div
        role="group"
        aria-label="Sign in with a provider"
        className="mt-6 flex flex-col gap-3 sm:flex-row"
      >
        <ProviderButton
          provider="google"
          onClick={() => signInWith("google")}
          disabled={pending}
        />
        <ProviderButton
          provider="discord"
          onClick={() => signInWith("discord")}
          disabled={pending}
        />
      </div>

      <Divider>or use your email</Divider>

      {/* Magic-link form. Same flow for sign-in and sign-up because
          Supabase's signInWithOtp auto-creates the user on first link
          click, works as both registration and login. */}
      {/* Enter in a field submits the form. With the password field showing
          that must use the password, not send an email link in its place. */}
      <form
        onSubmit={usePassword ? submitPassword : sendMagicLink}
        className="space-y-6"
        noValidate
      >
        <div className="space-y-2">
        <label htmlFor={emailId} className="ss-field-label">
          Email address
        </label>
        <input
          ref={emailRef}
          id={emailId}
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={emailRefused ? true : undefined}
          aria-describedby={emailRefused && status.kind === "error" ? errorId : undefined}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (emailRefused) {
              setEmailRefused(false);
              setStatus({ kind: "idle" });
            }
          }}
          placeholder="you@example.com"
          className="ss-field"
        />
        </div>

        {usePassword && (
          <div className="space-y-2">
            <label htmlFor={passwordId} className="ss-field-label">
              Password
            </label>
            <input
              ref={passwordRef}
              id={passwordId}
              name="password"
              type="password"
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              required
              minLength={mode === "signup" ? PASSWORD_MIN_LENGTH : undefined}
              aria-describedby={mode === "signup" ? passwordRulesId : undefined}
              aria-invalid={
                passwordRefused && mode === "signup" ? true : undefined
              }
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordRefused) {
                  setPasswordRefused(false);
                  setStatus({ kind: "idle" });
                }
              }}
              placeholder={
                mode === "signup" ? "Create a password" : "Your password"
              }
              className="ss-field"
            />
            {showPasswordRules && (
              <PasswordRules id={passwordRulesId} rules={passwordRuleResults} />
            )}
          </div>
        )}

        {!usePassword ? (
          <>
            <button
              type="submit"
              disabled={pending || !email}
              className="ss-btn w-full"
            >
              {pending ? "Sending..." : "Email me a sign-in link"}
            </button>
            <p className="text-xs text-ink-subtle">
              No password required. We email you a one-time link.
            </p>
            <button
              type="button"
              onClick={() => switchEntry(true)}
              className="inline-flex min-h-11 items-center text-sm font-medium text-violet-ink underline underline-offset-2"
            >
              Use a password instead
            </button>
          </>
        ) : (
          <>
            {/* A real submit button, so Enter in either field works too. The
                form's onSubmit picks the password handler while this shows. */}
            <button
              type="submit"
              disabled={pending || !email || !password}
              className="ss-btn w-full"
            >
              {pending
                ? mode === "signin"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "signin"
                  ? "Sign in with password"
                  : "Create account"}
            </button>
            {/* Side by side, wrapping to two lines on a narrow screen. */}
            <div className="flex flex-wrap gap-x-6">
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={requestPasswordReset}
                  aria-disabled={pending ? true : undefined}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-violet-ink underline underline-offset-2 aria-disabled:opacity-50"
                >
                  Forgot your password?
                </button>
              )}
              <button
                type="button"
                onClick={() => switchEntry(false)}
                className="inline-flex min-h-11 items-center text-sm font-medium text-violet-ink underline underline-offset-2"
              >
                Use an email link instead
              </button>
            </div>
          </>
        )}

        {
          /* A trap for scripts. Always present, because the email link above
             makes accounts in either mode. No person can reach it:
             it is moved far off screen and clipped to one pixel for sighted
             readers, aria-hidden takes it out of the accessibility tree for
             screen readers, and tabIndex -1 keeps it out of the tab order.
             It is NOT display:none or type="hidden", because the scripts
             this is for skip fields hidden that way and fill in everything
             else. The name and the ignore attributes keep password managers
             and browser autofill away from it, so a real person's value is
             always empty. It is the LAST field of the form on purpose: a
             password manager takes the text field just before a password
             field for the username, and that must be the email address.
             Filling it changes nothing here. It is only reported to the
             server (app/login/actions.ts). */
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: "-10000px",
              top: "auto",
              width: "1px",
              height: "1px",
              overflow: "hidden",
            }}
          >
            <label htmlFor={trapId}>Leave this field empty</label>
            <input
              ref={trapRef}
              id={trapId}
              name="ffb_confirm_ref"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              defaultValue=""
              data-1p-ignore="true"
              data-lpignore="true"
              data-bwignore="true"
              data-form-type="other"
            />
          </div>
        }
      </form>

      {/* Status row (errors, magic-link sent, confirmation pending). */}
      <div aria-live="polite" className="mt-4 min-h-[1.25rem] text-sm">
        {status.kind === "error" && (
          <p
            id={errorId}
            role="alert"
            className="border-l-2 border-flare-ink py-1 pl-3 font-semibold text-flare-ink"
          >
            {status.message}
          </p>
        )}
        {status.kind === "notice" && (
          <p className="border-l-2 border-line py-1 pl-3">{status.message}</p>
        )}
        {status.kind === "sent_magic" && (
          <p className="border-l-2 border-line py-1 pl-3">
            Check{" "}
            <span className="font-semibold">{status.email}</span> for a
            sign-in link.
          </p>
        )}
        {status.kind === "sent_reset" && (
          <p className="border-l-2 border-line py-1 pl-3">
            If an account exists for{" "}
            <span className="font-semibold">{status.email}</span>, a link to
            reset your password is on its way. It works once and expires in one
            hour.
          </p>
        )}
        {status.kind === "sent_confirm" && (
          <p className="border-l-2 border-line py-1 pl-3">
            Almost there. We sent a confirmation link to{" "}
            <span className="font-semibold">{status.email}</span>. Click it to
            activate your account. If you already have an account, sign in or
            reset your password.
          </p>
        )}
      </div>

      {/* Mode toggle. Switches what "Use a password" submits as. */}
      <p className="mt-6 border-t border-line pt-6 text-sm text-ink-muted">
        {/* Rule above the mode toggle. */}
        {mode === "signin" ? (
          <>
            Don&apos;t have an account?{" "}
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setStatus({ kind: "idle" });
              }}
              className="inline-flex min-h-11 items-center font-semibold text-violet-ink underline underline-offset-2"
            >
              Create one
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setStatus({ kind: "idle" });
              }}
              className="inline-flex min-h-11 items-center font-semibold text-violet-ink underline underline-offset-2"
            >
              Sign in
            </button>
          </>
        )}
      </p>
    </div>
  );
}

/* ---------- OAuth provider button ---------- */

function ProviderButton({
  provider,
  onClick,
  disabled,
}: {
  provider: "google" | "discord";
  onClick: () => void;
  disabled: boolean;
}) {
  const label =
    provider === "google" ? "Continue with Google" : "Continue with Discord";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="ss-btn ss-btn-outline flex-1"
    >
      <span aria-hidden="true" className="text-ink-muted">
        {provider === "google" ? <GoogleIcon /> : <DiscordIcon />}
      </span>
      <span>{label}</span>
    </button>
  );
}

/* ---------- Visual helpers ---------- */

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      className="ss-label my-6 flex items-center gap-3 font-semibold text-ink-subtle"
    >
      <span className="h-px flex-1 bg-ink" aria-hidden="true" />
      <span>{children}</span>
      <span className="h-px flex-1 bg-ink" aria-hidden="true" />
    </div>
  );
}

/* Flat, single-color brand glyphs. fill="currentColor" so the icon picks
   up the button's text color and stays neutral against the dark UI. */
function GoogleIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      focusable="false"
      aria-hidden="true"
    >
      <path d="M12 11v3.2h5.35c-.23 1.32-.91 2.45-1.93 3.2v2.66h3.12c1.83-1.69 2.88-4.18 2.88-7.1 0-.65-.06-1.27-.17-1.96H12Zm0 11c2.43 0 4.47-.8 5.96-2.18l-3.12-2.66c-.86.58-1.97.92-2.84.92-2.18 0-4.03-1.47-4.69-3.44H4.13v2.16C5.66 19.78 8.59 22 12 22ZM7.31 14.64c-.17-.5-.27-1.05-.27-1.64s.1-1.14.27-1.64V9.2H4.13c-.66 1.31-1.04 2.78-1.04 4.4 0 1.62.38 3.09 1.04 4.4l3.18-3.36ZM12 5.83c1.32 0 2.5.45 3.43 1.34l2.57-2.57C16.46 3.05 14.42 2 12 2 8.59 2 5.66 4.22 4.13 7.4l3.18 2.16C7.97 7.3 9.82 5.83 12 5.83Z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="currentColor"
      focusable="false"
      aria-hidden="true"
    >
      <path d="M19.27 5.33A18.85 18.85 0 0 0 15 4a.09.09 0 0 0-.07.03c-.18.33-.39.76-.53 1.09a16.09 16.09 0 0 0-4.8 0 11.39 11.39 0 0 0-.54-1.09.1.1 0 0 0-.07-.03 18.85 18.85 0 0 0-4.27 1.33.07.07 0 0 0-.03.02C1.97 9.4 1.22 13.36 1.6 17.28a.08.08 0 0 0 .05.05 19.4 19.4 0 0 0 5.24 2.65.08.08 0 0 0 .09-.03c.4-.55.76-1.13 1.07-1.74a.07.07 0 0 0-.04-.09 12.36 12.36 0 0 1-1.64-.78.07.07 0 0 1-.01-.13c.11-.08.22-.17.33-.25a.08.08 0 0 1 .08-.01c3.44 1.57 7.15 1.57 10.55 0a.08.08 0 0 1 .08.01c.11.09.22.17.33.26a.07.07 0 0 1-.01.13 12.36 12.36 0 0 1-1.64.78.07.07 0 0 0-.04.09c.32.61.68 1.19 1.07 1.74a.08.08 0 0 0 .09.03 19.34 19.34 0 0 0 5.25-2.65.08.08 0 0 0 .05-.05c.44-4.53-.73-8.46-3.1-11.95a.06.06 0 0 0-.04-.02ZM8.52 14.91c-1.03 0-1.89-.95-1.89-2.12 0-1.17.84-2.12 1.89-2.12 1.06 0 1.91.96 1.89 2.12 0 1.17-.84 2.12-1.89 2.12Zm6.97 0c-1.03 0-1.89-.95-1.89-2.12 0-1.17.84-2.12 1.89-2.12 1.06 0 1.91.96 1.89 2.12 0 1.17-.83 2.12-1.89 2.12Z" />
    </svg>
  );
}
