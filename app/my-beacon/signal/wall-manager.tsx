"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pin, PinOff, Pencil, Trash2, X, Check } from "lucide-react";
import {
  POST_BODY_MAX,
  POST_LINKS_MAX,
  codePointLength,
  countLinks,
  graphemeLength,
} from "@/lib/signal";
import { PostBody } from "@/components/signal/post-body";
import { PostImages } from "@/components/signal/post-images";
import { AnimatedGif } from "@/components/signal/animated-gif";
import type { WallPost } from "@/lib/signal-wall";
import { updatePost, deletePost, setPostPinned } from "./wall-actions";
import { SITE_TIME_ZONE } from "@/lib/datetime";

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: SITE_TIME_ZONE,
  timeZoneName: "short",
});

/**
 * Owner-facing list of the owner's own Wall posts, in the My Signal editor. Each
 * post can be pinned/unpinned, edited inline, or deleted. Posts hidden by a
 * moderator are shown with their reason and cannot be edited or pinned (the owner
 * can still delete them). All mutations call the owner-only server actions and
 * router.refresh() to repaint. A shared polite live region announces results; an
 * assertive region carries errors.
 */
export function WallManager({ posts }: { posts: WallPost[] }) {
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (posts.length === 0) {
    return (
      <>
        <p aria-live="polite" role="status" className="sr-only">
          {announcement}
        </p>
        <p className="border-t-[3px] border-line pt-4 text-sm text-ink-muted">
          You have not posted yet. Your posts appear here and on your public
          profile.
        </p>
      </>
    );
  }

  return (
    <div>
      <p aria-live="polite" role="status" className="sr-only">
        {announcement}
      </p>
      <div aria-live="assertive">
        {error && (
          <p role="alert" className="mb-3 text-sm text-signal-danger">
            {error}
          </p>
        )}
      </div>
      <ol role="list" className="flex flex-col gap-4">
        {posts.map((post) => (
          <PostRow
            key={post.id}
            post={post}
            onAnnounce={setAnnouncement}
            onError={setError}
          />
        ))}
      </ol>
    </div>
  );
}

function PostRow({
  post,
  onAnnounce,
  onError,
}: {
  post: WallPost;
  onAnnounce: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const editFieldId = useId();

  const codePoints = codePointLength(draft);
  const links = countLinks(draft);
  const overLength = codePoints > POST_BODY_MAX;
  const overLinks = links > POST_LINKS_MAX;
  const draftInvalid = draft.trim().length === 0 || overLength || overLinks;

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    successMessage: string,
    after?: () => void,
  ) => {
    onError(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        onAnnounce(successMessage);
        after?.();
        router.refresh();
      } else {
        onError(res.error);
      }
    });
  };

  const created = new Date(post.createdAt);

  return (
    <li className="border-b border-line py-4">
      <div className="ss-fig flex flex-wrap items-center gap-2 text-sm text-ink-subtle">
        {post.pinned && (
          <span className="ss-tag">
            <Pin aria-hidden="true" className="h-3 w-3" />
            Pinned
          </span>
        )}
        {post.hidden && (
          <span className="ss-tag">
            Hidden by a moderator
          </span>
        )}
        <time dateTime={created.toISOString()}>{dateFmt.format(created)}</time>
        {post.editedAt && <span>(edited)</span>}
      </div>

      {post.hidden && post.hiddenReason && (
        <p className="mt-2 text-sm text-ink-muted">Reason: {post.hiddenReason}</p>
      )}

      {editing ? (
        <div className="mt-3">
          <label htmlFor={editFieldId} className="ss-field-label">
            Edit post
          </label>
          <textarea
            id={editFieldId}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={overLength || overLinks}
            rows={4}
            className="ss-field resize-y"
          />
          <div className="ss-fig mt-1 flex flex-wrap items-center justify-between gap-x-4 text-sm">
            <span className={overLength ? "font-semibold text-signal-danger" : "text-ink-subtle"}>
              {graphemeLength(draft)} characters
              {overLength ? " (over the limit)" : ` of ${POST_BODY_MAX}`}
            </span>
            <span className={overLinks ? "font-semibold text-signal-danger" : "text-ink-subtle"}>
              {links} of {POST_LINKS_MAX} links
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || draftInvalid}
              onClick={() =>
                run(() => updatePost(post.id, draft.trim()), "Post updated.", () =>
                  setEditing(false),
                )
              }
              className="ss-btn ss-btn-sm"
            >
              <Check aria-hidden="true" className="h-4 w-4" />
              Save changes
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setDraft(post.body);
                setEditing(false);
              }}
              className="ss-btn ss-btn-outline ss-btn-sm"
            >
              <X aria-hidden="true" className="h-4 w-4" />
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <PostBody body={post.body} />
          <PostImages images={post.images} />
          {post.gif && <AnimatedGif gif={post.gif} />}
        </div>
      )}

      {!editing && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          {!post.hidden && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => setPostPinned(post.id, !post.pinned),
                    post.pinned ? "Post unpinned." : "Post pinned.",
                  )
                }
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                {post.pinned ? (
                  <PinOff aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Pin aria-hidden="true" className="h-4 w-4" />
                )}
                {post.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setDraft(post.body);
                  setEditing(true);
                }}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                <Pencil aria-hidden="true" className="h-4 w-4" />
                Edit
              </button>
            </>
          )}
          {confirmingDelete ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-muted">Delete this post?</span>
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(() => deletePost(post.id), "Post deleted.")
                }
                className="ss-btn ss-btn-flare ss-btn-sm disabled:opacity-40"
              >
                Yes, delete
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirmingDelete(false)}
                className="ss-btn ss-btn-outline ss-btn-sm"
              >
                Keep
              </button>
            </span>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirmingDelete(true)}
              className="ss-btn ss-btn-flare ss-btn-sm"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Delete
            </button>
          )}
        </div>
      )}
    </li>
  );
}
