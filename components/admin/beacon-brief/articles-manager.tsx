"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Archive, Trash2 } from "lucide-react";
import {
  archiveBriefArticle,
  deleteArticle,
  getArticleDetail,
  searchPlayers,
  updateArticleAssignments,
  updateArticleContent,
  type ArticleDetail,
  type PlayerOption,
} from "@/app/admin/beacon-brief/actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { formatEastern } from "@/lib/datetime";
import { answerOr, LOST_CHECK, LOST_SAVE } from "@/lib/lost-connection";

export interface ArticleRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  /** A weekly Brief: its words and approval belong to the Brief desk. */
  isBrief: boolean;
  /** The Brief's review page on the desk, when it has an edition. */
  editionId: string | null;
  category_id: string | null;
  tags: string[];
  tl_dr: string | null;
  meta_description: string | null;
  content_md: string | null;
  /** Teams currently linked to the article, shown at a glance on the row. */
  assignedTeams: { id: string; abbreviation: string }[];
  /** Players currently linked to the article, shown at a glance on the row. */
  assignedPlayers: { id: string; full_name: string }[];
  /** True when the article's source post has a live Discord message that can be
   *  deleted alongside it. */
  hasDiscordPost: boolean;
}

export interface CategoryOption {
  id: string;
  name: string;
}
export interface TeamOption {
  id: string;
  abbreviation: string;
  name: string;
}

const inputClass =
  "ss-field w-full";
const btnClass =
  "ss-btn ss-btn-outline ss-btn-sm";

function ArticleEditor({
  article,
  categories,
  teams,
  onDeleted,
  onArchived,
  onUnsaved,
}: {
  article: ArticleRow;
  categories: CategoryOption[];
  teams: TeamOption[];
  onDeleted: (warning?: string) => void;
  onArchived: () => void;
  /** Told whether anything in the editor differs from what is saved. */
  onUnsaved: (unsaved: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [deleteDiscord, setDeleteDiscord] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [status, setStatus] = useState<{ msg: string; error: boolean } | null>(
    null,
  );

  const willDeleteDiscord = article.hasDiscordPost && deleteDiscord;
  const performDelete = () =>
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(
        () => deleteArticle(article.id, { deleteDiscordPost: willDeleteDiscord }),
        LOST_CHECK,
      );
      if (res.ok) {
        onDeleted(res.warning);
      } else {
        setStatus({ msg: `Failed: ${res.error}`, error: true });
      }
    });

  const performArchive = () =>
    startTransition(async () => {
      setStatus(null);
      const res = await answerOr(() => archiveBriefArticle(article.id), LOST_CHECK);
      if (res.ok) {
        onArchived();
      } else {
        setStatus({ msg: `Failed: ${res.error}`, error: true });
      }
    });

  // Content state
  const [title, setTitle] = useState(article.title);
  const [tlDr, setTlDr] = useState(article.tl_dr ?? "");
  const [meta, setMeta] = useState(article.meta_description ?? "");
  const [body, setBody] = useState(article.content_md ?? "");
  const [pubStatus, setPubStatus] = useState(article.status);

  // Assignment state
  const [categoryId, setCategoryId] = useState(article.category_id ?? "");
  const [tags, setTags] = useState(article.tags.join(", "));
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [players, setPlayers] = useState<{ id: string; full_name: string }[]>(
    [],
  );
  const [revisions, setRevisions] = useState<ArticleDetail["revisions"]>([]);
  const [detailLoaded, setDetailLoaded] = useState(false);
  const [detailFailed, setDetailFailed] = useState(false);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const statusRef = useRef<HTMLParagraphElement>(null);

  // What the two Save buttons last stored, to tell whether closing loses work.
  const contentNow = JSON.stringify([title, tlDr, meta, body, pubStatus]);
  const assignmentsNow = JSON.stringify([
    categoryId,
    tags,
    players.map((p) => p.id),
    [...teamIds].sort(),
  ]);
  const [savedContent, setSavedContent] = useState(contentNow);
  const [savedAssignments, setSavedAssignments] = useState(assignmentsNow);
  // Teams and players are unknown until the detail loads, so category and tags
  // alone are compared until then.
  const unsaved =
    contentNow !== savedContent ||
    (detailLoaded
      ? assignmentsNow !== savedAssignments
      : categoryId !== (article.category_id ?? "") || tags !== article.tags.join(", "));
  useEffect(() => {
    onUnsaved(unsaved);
    return () => onUnsaved(false);
  }, [unsaved, onUnsaved]);

  // Player search
  const [pQuery, setPQuery] = useState("");
  const [pResults, setPResults] = useState<PlayerOption[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchLost, setSearchLost] = useState(false);

  useEffect(() => {
    let active = true;
    answerOr(() => getArticleDetail(article.id), null).then((d) => {
      if (!active) return;
      if (!d) {
        setDetailFailed(true);
        return;
      }
      // The retry button leaves with the failure, so focus moves to the news.
      if (detailAttempt > 0) {
        setStatus({ msg: "Teams, players and history loaded.", error: false });
        statusRef.current?.focus();
      }
      setDetailFailed(false);
      setTeamIds(d.teams.map((t) => t.id));
      setPlayers(d.players);
      setRevisions(d.revisions);
      // Category and tags keep their saved values from the row, so typing done
      // before this answer still counts as unsaved.
      setSavedAssignments(
        JSON.stringify([
          article.category_id ?? "",
          article.tags.join(", "),
          d.players.map((p) => p.id),
          d.teams.map((t) => t.id).sort(),
        ]),
      );
      setDetailLoaded(true);
    });
    return () => {
      active = false;
    };
    // The row's category and tags are read once, when the detail answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id, detailAttempt]);

  const run = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    okMsg: string,
    onSaved: () => void,
  ) =>
    startTransition(async () => {
      setStatus(null);
      // Both saves hold typed text and are safe to repeat.
      const res = await answerOr(fn, LOST_SAVE);
      if (res.ok) onSaved();
      setStatus(
        res.ok
          ? { msg: okMsg, error: false }
          : { msg: `Failed: ${res.error}`, error: true },
      );
    });

  const doSearch = () =>
    startTransition(async () => {
      setSearchLost(false);
      // Null is no answer, which is not the same as no players found.
      const results = await answerOr(() => searchPlayers(pQuery), null);
      setPResults(results ?? []);
      setSearched(results !== null);
      setSearchLost(results === null);
    });

  const addPlayer = (p: PlayerOption) => {
    if (!players.some((x) => x.id === p.id))
      setPlayers([...players, { id: p.id, full_name: p.full_name }]);
    setPResults([]);
    setPQuery("");
  };

  const toggleTeam = (id: string) =>
    setTeamIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );

  return (
    <div className="mt-3 space-y-6 border-t border-line-soft pt-4">
      {/* Success announces politely; failures announce assertively (role=alert).
          Both regions stay mounted so the screen reader picks up the change. */}
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="min-h-[1.25rem] text-sm text-ink-muted focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
      >
        {status && !status.error ? status.msg : ""}
      </p>
      <p
        role="alert"
        aria-live="assertive"
        className="text-sm text-signal-danger"
      >
        {status && status.error
          ? status.msg
          : detailFailed
            ? "The teams, players and history did not load."
            : ""}
      </p>
      {(detailFailed || (detailAttempt > 0 && !detailLoaded)) && (
        <button
          type="button"
          // Not disabled while it loads: it keeps focus until the answer.
          aria-disabled={!detailFailed}
          className={`${btnClass} min-h-[44px]`}
          onClick={() => {
            if (!detailFailed) return;
            setDetailFailed(false);
            setDetailAttempt((n) => n + 1);
          }}
        >
          Load details again
        </button>
      )}

      {article.isBrief ? (
        <section aria-labelledby={`brief-${article.id}`} className="space-y-3">
          <h2
            id={`brief-${article.id}`}
            className="text-sm font-semibold text-ink"
          >
            Brief
          </h2>
          <p className="text-sm text-ink-muted">
            This is a weekly Brief. Its words and its approval are handled on
            the Brief desk. You can still change its assignments or delete it
            here.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={
                article.editionId
                  ? `/admin/brief-desk/editions/${article.editionId}`
                  : "/admin/brief-desk/editions"
              }
              className={`${btnClass} inline-flex min-h-[44px] items-center`}
            >
              {article.editionId
                ? "Open this Brief on the Brief desk"
                : "Open the Brief desk"}
            </Link>
            {article.status === "published" && (
              <button
                type="button"
                // Not disabled: the dialog hands focus back here as the
                // archive starts, and a disabled button cannot take it.
                aria-disabled={pending}
                className={`${btnClass} inline-flex items-center gap-2`}
                onClick={() => {
                  if (pending) return;
                  setArchiveOpen(true);
                }}
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
                Archive this Brief
              </button>
            )}
          </div>
          {archiveOpen && (
            <ConfirmDialog
              icon={Archive}
              tone="danger"
              title="Archive this Brief?"
              description={`"${article.title}" comes off the public site, and no admin page can put it back. If its week is the latest one, a new draft can be written for review.`}
              confirmLabel="Archive Brief"
              onConfirm={() => {
                setArchiveOpen(false);
                performArchive();
              }}
              onCancel={() => setArchiveOpen(false)}
            />
          )}
        </section>
      ) : (
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-ink">Content</legend>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Title</span>
          <input
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">TL;DR</span>
          <input
            className={inputClass}
            value={tlDr}
            onChange={(e) => setTlDr(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">
            Meta description
          </span>
          <input
            className={inputClass}
            value={meta}
            onChange={(e) => setMeta(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">
            Body (markdown)
          </span>
          <textarea
            rows={10}
            className="ss-field w-full font-mono leading-relaxed"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Status</span>
          <select
            className={inputClass}
            value={pubStatus}
            onChange={(e) => setPubStatus(e.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button
          type="button"
          disabled={pending}
          className={btnClass}
          onClick={() =>
            run(
              () =>
                updateArticleContent(article.id, {
                  title,
                  meta_description: meta,
                  tl_dr: tlDr,
                  content_md: body,
                  status: pubStatus,
                }),
              "Content saved.",
              () => setSavedContent(contentNow),
            )
          }
        >
          Save content
        </button>
      </fieldset>
      )}

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-ink">Assignments</legend>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">Category</span>
          <select
            className={inputClass}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-ink">
            Tags (comma separated)
          </span>
          <input
            className={inputClass}
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>

        <fieldset className="text-sm">
          <legend className="mb-1 block font-medium text-ink">Teams</legend>
          <div className="grid max-h-44 grid-cols-2 gap-1 overflow-auto sm:grid-cols-4">
            {teams.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={teamIds.includes(t.id)}
                  onChange={() => toggleTeam(t.id)}
                  className="h-4 w-4"
                />
                <span>{t.abbreviation}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="text-sm">
          <legend className="mb-1 block font-medium text-ink">Players</legend>
          {!detailLoaded ? (
            <p className="text-xs text-ink-subtle">
              {detailFailed ? "Not loaded." : "Loading..."}
            </p>
          ) : (
            <ul className="mb-2 flex flex-wrap gap-2">
              {players.map((p) => (
                <li
                  key={p.id}
                  className="ss-tag inline-flex min-h-[44px] items-center gap-1 pl-3"
                >
                  {p.full_name}
                  <button
                    type="button"
                    aria-label={`Remove ${p.full_name}`}
                    className="inline-flex h-11 w-11 items-center justify-center text-ink-subtle hover:text-signal-danger focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
                    onClick={() =>
                      setPlayers(players.filter((x) => x.id !== p.id))
                    }
                  >
                    x
                  </button>
                </li>
              ))}
              {players.length === 0 && (
                <li className="text-xs text-ink-subtle">No players linked.</li>
              )}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              className={`${inputClass} sm:w-64`}
              value={pQuery}
              onChange={(e) => setPQuery(e.target.value)}
              placeholder="Search player by name"
              aria-label="Search player by name"
            />
            <button
              type="button"
              disabled={pending}
              className={btnClass}
              onClick={doSearch}
            >
              Search
            </button>
          </div>
          <div aria-live="polite">
            {searchLost && (
              <p className="mt-2 text-xs text-signal-danger">
                The search did not go through. Try again.
              </p>
            )}
            {searched && pResults.length === 0 && (
              <p className="mt-2 text-xs text-ink-subtle">No players found.</p>
            )}
            {pResults.length > 0 && (
              <p className="sr-only">{pResults.length} players found.</p>
            )}
          </div>
          {pResults.length > 0 && (
            <ul className="mt-2 space-y-1">
              {pResults.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="text-sm text-accent underline"
                    onClick={() => addPlayer(p)}
                  >
                    Add {p.full_name}{" "}
                    {p.position
                      ? `(${p.position}${p.team ? ` - ${p.team}` : ""})`
                      : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <button
          type="button"
          disabled={pending || !detailLoaded}
          className={btnClass}
          onClick={() =>
            run(
              () =>
                updateArticleAssignments(
                  article.id,
                  categoryId || null,
                  tags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                  players.map((p) => p.id),
                  teamIds,
                ),
              "Assignments saved.",
              () => setSavedAssignments(assignmentsNow),
            )
          }
        >
          Save assignments
        </button>
      </fieldset>

      <section aria-label="Revision history">
        <h2 className="text-sm font-semibold text-ink">Revision history</h2>
        {revisions.length === 0 ? (
          <p className="mt-1 text-xs text-ink-subtle">
            {detailLoaded ? "No revisions recorded." : "Not loaded."}
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-xs text-ink-muted">
            {revisions.map((r) => (
              <li key={r.revision_number}>
                <span className="font-mono text-ink-subtle">
                  #{r.revision_number}
                </span>{" "}
                {formatEastern(r.created_at)}
                {r.change_summary ? ` - ${r.change_summary}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby={`danger-${article.id}`}
        className="ss-tag ss-tag-flare"
      >
        <h2
          id={`danger-${article.id}`}
          className="text-sm font-semibold text-signal-danger"
        >
          Danger zone
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Permanently delete this article along with its player and team links
          and its revision history. This cannot be undone.
        </p>
        {article.hasDiscordPost ? (
          <label className="mt-3 flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={deleteDiscord}
              onChange={(e) => setDeleteDiscord(e.target.checked)}
              className="h-4 w-4"
            />
            <span>Also delete the linked Discord post</span>
          </label>
        ) : (
          <p className="mt-3 text-xs text-ink-subtle">
            No Discord post is linked to this article.
          </p>
        )}
        <button
          type="button"
          aria-disabled={pending}
          className={`${btnClass} mt-3 inline-flex items-center gap-2 hover:border-signal-danger`}
          onClick={() => {
            if (pending) return;
            setConfirmOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete article permanently
        </button>
      </section>

      {confirmOpen && (
        <ConfirmDialog
          icon={Trash2}
          tone="danger"
          title="Delete this article?"
          description={
            <>
              This permanently deletes{" "}
              <span className="font-semibold text-ink">{article.title}</span>{" "}
              along with its player and team links and its revision history.
              This cannot be undone.
              {article.hasDiscordPost ? (
                <span className="mt-3 block">
                  {willDeleteDiscord
                    ? "The linked Discord post will also be deleted."
                    : "The linked Discord post will be left in place."}
                </span>
              ) : null}
            </>
          }
          confirmLabel="Delete article"
          cancelLabel="Cancel"
          onConfirm={() => {
            setConfirmOpen(false);
            performDelete();
          }}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}

export function ArticlesManager({
  articles,
  categories,
  teams,
}: {
  articles: ArticleRow[];
  categories: CategoryOption[];
  teams: TeamOption[];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const [unsaved, setUnsaved] = useState(false);
  // The row asked for (or null to close) while the open editor has unsaved work.
  const [switchTo, setSwitchTo] = useState<{ id: string | null } | null>(null);
  const openArticle = (id: string | null) =>
    unsaved ? setSwitchTo({ id }) : setOpenId(id);
  const openTitle = articles.find((a) => a.id === openId)?.title;
  // A save that answers while the question is open leaves nothing to ask about.
  useEffect(() => {
    if (!switchTo || unsaved) return;
    setOpenId(switchTo.id);
    setSwitchTo(null);
  }, [switchTo, unsaved]);
  const categoryName = (id: string | null) =>
    categories.find((c) => c.id === id)?.name ?? "Uncategorized";

  const handleDeleted = (id: string, warning?: string) => {
    setDeletedIds((prev) => new Set(prev).add(id));
    setOpenId((cur) => (cur === id ? null : cur));
    setNotice(warning ? `Article deleted. ${warning}` : "Article deleted.");
  };

  // The Archive button leaves the page with the refreshed row, so focus moves
  // to the message that says what happened.
  const handleArchived = () => {
    setNotice("Brief archived.");
    noticeRef.current?.focus();
  };

  const visible = articles.filter((a) => !deletedIds.has(a.id));

  return (
    <div className="space-y-3">
      <p
        ref={noticeRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="min-h-[1.25rem] text-sm text-ink-muted focus-visible:outline focus-visible:outline-3 focus-visible:outline-focus"
      >
        {notice ?? ""}
      </p>
      {visible.length === 0 ? (
        <p className="text-sm text-ink-muted">
          No articles match the current filters.
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map((a) => {
            const open = openId === a.id;
            return (
              <li
                key={a.id}
                className="border-t border-line-soft pt-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink">{a.title}</p>
                    <p className="mt-1 text-xs text-ink-subtle">
                      <span>
                        {a.status}
                      </span>{" "}
                      <span className="ml-1">
                        <span className="font-medium text-ink-muted">
                          Category:
                        </span>{" "}
                        {categoryName(a.category_id)}
                      </span>
                      {a.tags.length > 0 ? (
                        <span className="ml-2">
                          <span className="font-medium text-ink-muted">
                            Tags:
                          </span>{" "}
                          {a.tags.join(", ")}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      <span className="font-medium text-ink-subtle">
                        Teams:
                      </span>{" "}
                      {a.assignedTeams.length > 0
                        ? a.assignedTeams.map((t) => t.abbreviation).join(", ")
                        : "none"}
                      <span className="ml-3 font-medium text-ink-subtle">
                        Players:
                      </span>{" "}
                      {a.assignedPlayers.length > 0
                        ? a.assignedPlayers.map((p) => p.full_name).join(", ")
                        : "none"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={btnClass}
                    aria-expanded={open}
                    aria-controls={`editor-${a.id}`}
                    onClick={() => openArticle(open ? null : a.id)}
                  >
                    {open ? "Close" : "Edit"}
                  </button>
                </div>
                {open && (
                  <div id={`editor-${a.id}`}>
                    <ArticleEditor
                      article={a}
                      categories={categories}
                      teams={teams}
                      onDeleted={(warning) => handleDeleted(a.id, warning)}
                      onArchived={handleArchived}
                      onUnsaved={setUnsaved}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {switchTo && unsaved && (
        <ConfirmDialog
          focusCancel
          tone="danger"
          title="Discard unsaved changes?"
          description={`What you changed in "${openTitle}" is not saved.`}
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => {
            setOpenId(switchTo.id);
            setSwitchTo(null);
          }}
          onCancel={() => setSwitchTo(null)}
        />
      )}
    </div>
  );
}
