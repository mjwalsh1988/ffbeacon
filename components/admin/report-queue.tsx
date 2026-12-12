"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, Eye } from "lucide-react";
import { PostBody } from "@/components/signal/post-body";
import { hidePost, unhidePost, setReportStatus } from "@/app/admin/signal/actions";
import { moderateComment } from "@/app/u/[handle]/comment-actions";
import { SITE_TIME_ZONE } from "@/lib/datetime";

/**
 * Interactive moderation queue. Renders one card per reported target (post or
 * comment) with its reports and the hide/restore + per-report resolve actions.
 * All actions call server actions that re-validate authorization server-side
 * (requireAdmin for posts; owner-or-admin for comments, where admin satisfies the
 * check) and router.refresh() to repaint. A shared polite live region announces
 * outcomes; an assertive region carries errors.
 */

export type ReportItem = {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
};

export type PostReportGroup = {
  kind: "post";
  postId: string;
  body: string;
  hidden: boolean;
  hiddenReason: string | null;
  handle: string;
  displayName: string;
  reports: ReportItem[];
};

export type CommentReportGroup = {
  kind: "comment";
  commentId: string;
  body: string;
  hidden: boolean;
  hiddenReason: string | null;
  authorName: string;
  authorHandle: string | null;
  postBody: string;
  reports: ReportItem[];
};

export type ReportGroup = PostReportGroup | CommentReportGroup;

const REASON_LABEL: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment or bullying",
  hate: "Hate speech",
  sexual: "Sexual content",
  violence: "Violence or threats",
  other: "Something else",
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: SITE_TIME_ZONE,
  timeZoneName: "short",
});

function groupKey(group: ReportGroup): string {
  return group.kind === "post" ? group.postId : group.commentId;
}

export function ReportQueue({ groups }: { groups: ReportGroup[] }) {
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <p aria-live="polite" role="status" className="sr-only">
        {announcement}
      </p>
      {/* Single assertive live region for errors: the wrapper IS the live
          region, so the inner paragraph must not also carry role="alert" (that
          nests two live regions and double-announces on NVDA). */}
      <div aria-live="assertive">
        {error && (
          <p className="mb-4 text-sm text-signal-danger">{error}</p>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="border-dashed text-sm text-ink-muted border-t-3 border-line pt-4">
          No open reports. New reports appear here for review.
        </p>
      ) : (
        <ul role="list" className="flex flex-col gap-5">
          {groups.map((group) => (
            <GroupCard
              key={`${group.kind}:${groupKey(group)}`}
              group={group}
              onAnnounce={setAnnouncement}
              onError={setError}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function GroupCard({
  group,
  onAnnounce,
  onError,
}: {
  group: ReportGroup;
  onAnnounce: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    successMessage: string,
  ) => {
    onError(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        onAnnounce(successMessage);
        router.refresh();
      } else {
        onError(res.error);
      }
    });
  };

  const hide = () =>
    group.kind === "post"
      ? run(() => hidePost(group.postId, reason), "Post hidden.")
      : run(() => moderateComment(group.commentId, true, reason), "Comment hidden.");

  const restore = () =>
    group.kind === "post"
      ? run(() => unhidePost(group.postId), "Post restored.")
      : run(() => moderateComment(group.commentId, false), "Comment restored.");

  const kindLabel = group.kind === "post" ? "post" : "comment";

  return (
    <li className="border-t-3 border-line pt-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span className="ss-kicker">
          {kindLabel}
        </span>
        {group.kind === "post" ? (
          <>
            <span className="font-semibold text-ink">{group.displayName}</span>
            <span className="font-mono">@{group.handle}</span>
          </>
        ) : (
          <>
            <span className="font-semibold text-ink">{group.authorName}</span>
            {group.authorHandle && (
              <span className="font-mono">@{group.authorHandle}</span>
            )}
          </>
        )}
        <span>
          {group.reports.length} open report
          {group.reports.length === 1 ? "" : "s"}
        </span>
        {group.hidden && (
          <span className="ss-btn ss-btn-flare ss-btn-sm">
            Hidden
          </span>
        )}
      </div>

      {group.kind === "comment" && (
        <div className="mt-3 border-dashed border-t-3 border-line pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">
            On post
          </p>
          <div className="mt-1 text-sm text-ink-muted">
            <PostBody body={group.postBody} />
          </div>
        </div>
      )}

      <div className="mt-3 border-t-3 border-line pt-4">
        <PostBody body={group.body} />
      </div>

      <ul role="list" className="mt-3 flex flex-col gap-2">
        {group.reports.map((report) => (
          <li
            key={report.id}
            className="text-sm border-t-3 border-line pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-ink">
                {REASON_LABEL[report.reason] ?? report.reason}
              </span>
              <time
                dateTime={report.createdAt}
                className="text-xs text-ink-muted"
              >
                {dateFmt.format(new Date(report.createdAt))}
              </time>
            </div>
            {report.details && (
              <p className="mt-1 text-ink-muted">{report.details}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => setReportStatus(report.id, "reviewed"),
                    "Report marked reviewed.",
                  )
                }
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Mark reviewed
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => setReportStatus(report.id, "dismissed"),
                    "Report dismissed.",
                  )
                }
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-4 border-t border-line pt-4">
        {group.hidden ? (
          <button
            type="button"
            disabled={pending}
            onClick={restore}
            className="ss-btn ss-btn-outline ss-btn-sm"
          >
            <Eye aria-hidden="true" className="h-4 w-4" />
            Restore {kindLabel}
          </button>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-ink">
              Reason (optional, shown to the author)
              <input
                type="text"
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
                className="ss-field mt-1 block w-full min-w-[16rem]"
              />
            </label>
            <button
              type="button"
              disabled={pending}
              onClick={hide}
              className="ss-btn ss-btn-flare ss-btn-sm"
            >
              <EyeOff aria-hidden="true" className="h-4 w-4" />
              Hide {kindLabel}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
