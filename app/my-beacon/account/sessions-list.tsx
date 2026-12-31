"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Monitor, Smartphone, Globe } from "lucide-react";
import { revokeOtherSessions } from "./actions";
import { answerOr, LOST } from "@/lib/lost-connection";
import { formatEastern } from "@/lib/datetime";

export type SessionRow = {
  id: string;
  created_at: string | null;
  updated_at: string | null;
  refreshed_at: string | null;
  not_after: string | null;
  user_agent: string | null;
  /** True for the row that matches the current request's session. */
  is_current: boolean;
};

type Status =
  | { kind: "idle" }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

export function SessionsList({ sessions }: { sessions: SessionRow[] }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, startTransition] = useTransition();
  const statusId = useId();

  // With no row marked as this device, which rows are "other" is unknown, so no
  // count of them is given.
  const currentKnown = sessions.some((s) => s.is_current);
  const otherCount = sessions.filter((s) => !s.is_current).length;
  const offerSignOut = currentKnown ? otherCount > 0 : sessions.length > 1;

  const signOutOthers = () => {
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const res = await answerOr(() => revokeOtherSessions(), LOST);
      if (res.ok) {
        setStatus({
          kind: "success",
          // A device keeps the pass it already holds until that runs out.
          message:
            "Other devices are signed out. It can take a while to reach every page.",
        });
        router.refresh();
      } else {
        setStatus({ kind: "error", message: res.error });
      }
    });
  };

  return (
    <div className="space-y-6">
      {sessions.some((s) => parseUserAgent(s.user_agent).label === UNKNOWN_DEVICE) && (
        <p className="text-sm text-ink-muted">
          Unknown device means we did not record which browser it was.
        </p>
      )}

      <ul role="list">
        {sessions.map((session) => {
          const parsed = parseUserAgent(session.user_agent);
          const lastActive = session.refreshed_at ?? session.updated_at ?? session.created_at;
          return (
            <li
              key={session.id}
              className="flex flex-col gap-3 border-b border-line-soft py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center text-ink"
                >
                  <parsed.Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                    {parsed.label}
                    {session.is_current && (
                      <span className="ss-tag ss-tag-lamp">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Last active {formatRelative(lastActive)}
                  </p>
                  {session.created_at && (
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      Started {formatAbsolute(session.created_at)}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {offerSignOut && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink">
              {!currentKnown
                ? "We could not tell which session is this device."
                : otherCount === 1
                  ? "1 other session"
                  : `${otherCount} other sessions`}
            </p>
            <p className="text-xs text-ink-muted">
              Do not recognize one? Sign out other sessions.
            </p>
          </div>
          <button
            type="button"
            onClick={signOutOthers}
            disabled={pending}
            aria-describedby={statusId}
            className="ss-btn ss-btn-sm ss-btn-flare"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {pending ? "Signing out..." : "Sign out other sessions"}
          </button>
        </div>
      )}

      <div
        id={statusId}
        aria-live="polite"
        role="status"
        className="min-h-[1.25rem] text-sm"
      >
        {status.kind === "error" && (
          <p
            role="alert"
            className="border-l-2 border-flare-ink pl-3 font-semibold text-signal-danger"
          >
            {status.message}
          </p>
        )}
        {status.kind === "success" && (
          <p className="border-l-2 border-line pl-3 font-semibold text-ink">
            {status.message}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- User agent parsing ---------- */

const UNKNOWN_DEVICE = "Unknown device";

type ParsedUA = {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
};

function parseUserAgent(ua: string | null): ParsedUA {
  if (!ua) return { label: UNKNOWN_DEVICE, Icon: Globe };

  // Order matters, match the most specific patterns first. Mobile UA
  // strings often also contain Safari/Chrome, so device detection runs
  // before browser detection.
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const Icon = isMobile ? Smartphone : Monitor;

  let device = "Unknown";
  // An iPhone's string also says "like Mac OS X", so it is matched first.
  if (/Windows NT/i.test(ua)) device = "Windows";
  else if (/iPhone|iPad|iPod/i.test(ua)) device = "iOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) device = "macOS";
  else if (/Android/i.test(ua)) device = "Android";
  else if (/Linux/i.test(ua)) device = "Linux";

  let browser = "browser";
  if (/Edg\/|EdgiOS\/|EdgA\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/CriOS\/|Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  // "node" or "Vercel Edge Functions": our own server, not the member's device.
  if (device === "Unknown" && browser === "browser") {
    return { label: UNKNOWN_DEVICE, Icon: Globe };
  }

  return { label: `${browser} on ${device}`, Icon };
}

/* ---------- Date formatting ---------- */

// Through lib/datetime.ts so the time carries its zone label ("7:30 AM EDT").
// dateStyle/timeStyle cannot be combined with timeZoneName, which is why the
// old inline formatter showed an Eastern time with no zone on it.
function formatAbsolute(iso: string | null): string {
  if (!iso) return "-";
  return formatEastern(iso);
}

function formatRelative(iso: string | null): string {
  if (!iso) return "an unknown time ago";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "an unknown time ago";
  const diffMs = Date.now() - then;
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"} ago`;
  const years = Math.round(months / 12);
  return `${years} ${years === 1 ? "year" : "years"} ago`;
}
