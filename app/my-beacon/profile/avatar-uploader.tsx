"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload, Trash2 } from "lucide-react";
import type { createClient } from "@/lib/supabase/client";
import { ImageWithFallback } from "@/components/image-with-fallback";
import { redrawAvatar } from "@/lib/avatar-image";

const BUCKET = "user-avatars";
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * Avatar uploader for a private Supabase Storage bucket.
 *
 * One avatar per user: an upload writes the new file, saves its path, and only
 * then removes the other files in the user's own folder ("<uid>/..."), so a
 * failed upload leaves the old picture in place. A failed cleanup is logged and
 * the next upload clears what was left. The picture is redrawn in the browser
 * first (lib/avatar-image.ts). All storage operations
 * are scoped to the caller's own folder by the bucket RLS policies; the path is
 * always prefixed with the user's id.
 *
 * The browser Supabase client is loaded with a dynamic import on first
 * interaction (upload or remove) rather than at module load, because it
 * streams the file directly to Storage and there is no server-action
 * equivalent for that. Every other /my-beacon form moved off this client
 * entirely (PERF-T032); this one keeps it, deferred, for exactly that reason.
 */
export function AvatarUploader({
  initialAvatarUrl,
}: {
  initialAvatarUrl: string | null;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const publicHintId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialAvatarUrl);
  const [status, setStatus] = useState<
    { kind: "idle" | "working" } | { kind: "error" | "success"; message: string }
  >({ kind: "idle" });
  const [pending, startTransition] = useTransition();
  // A removal cleared the profile but the file is still stored.
  const [fileLeft, setFileLeft] = useState(false);

  // Runs after the new state is saved, so it never undoes the change. Says
  // whether it worked.
  const removeOtherFiles = async (
    supabase: ReturnType<typeof createClient>,
    userId: string,
    keep: string | null,
  ) => {
    try {
      const { data: listed, error } = await supabase.storage
        .from(BUCKET)
        .list(userId, { limit: 100 });
      if (error) throw error;
      const paths = (listed ?? [])
        .filter((item) => item.name && item.name !== ".emptyFolderPlaceholder")
        .map((item) => `${userId}/${item.name}`)
        .filter((path) => path !== keep);
      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage
          .from(BUCKET)
          .remove(paths);
        if (removeError) throw removeError;
      }
      return true;
    } catch (error) {
      console.error("[profile] old avatar files were not removed", error);
      return false;
    }
  };

  const onFile = (file: File) => {
    if (!ACCEPTED.has(file.type)) {
      setStatus({
        kind: "error",
        message: "Use a JPG, PNG, WebP, or GIF image.",
      });
      return;
    }
    if (file.size > MAX_BYTES) {
      setStatus({ kind: "error", message: "Image must be 5 MB or smaller." });
      return;
    }

    startTransition(async () => {
      setStatus({ kind: "working" });
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setStatus({ kind: "error", message: "You need to be signed in." });
        return;
      }

      let picture: Blob;
      try {
        picture = await redrawAvatar(file);
      } catch (error) {
        console.error("[profile] avatar could not be redrawn", error);
        setStatus({
          kind: "error",
          message: "We could not read that image. Try a different one, or a newer browser.",
        });
        return;
      }

      try {
        const ext = picture.type === "image/png" ? "png" : "webp";
        const path = `${user.id}/avatar-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(path, picture, { contentType: picture.type, upsert: true });
        if (uploadError) throw uploadError;

        const { error: prefsError } = await supabase
          .from("user_preferences")
          .upsert(
            {
              user_id: user.id,
              avatar_path: path,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" },
          );
        if (prefsError) throw prefsError;
        await removeOtherFiles(supabase, user.id, path);

        const { data: signed } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(path, 60 * 60);
        setPreviewUrl(signed?.signedUrl ?? null);
        setFileLeft(false);
        setStatus({ kind: "success", message: "Avatar updated." });
        router.refresh();
      } catch (error) {
        console.error("[profile] avatar upload failed", error);
        setStatus({
          kind: "error",
          message: "We could not upload your avatar. Try again.",
        });
      }
    });
  };

  const onRemove = () => {
    startTransition(async () => {
      setStatus({ kind: "working" });
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setStatus({ kind: "error", message: "You need to be signed in." });
        return;
      }
      try {
        const { error: prefsError } = await supabase
          .from("user_preferences")
          .upsert(
            {
              user_id: user.id,
              avatar_path: null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" },
          );
        if (prefsError) throw prefsError;
        const deleted = await removeOtherFiles(supabase, user.id, null);
        setPreviewUrl(null);
        setFileLeft(!deleted);
        setStatus(
          deleted
            ? { kind: "success", message: "Avatar removed." }
            : {
                kind: "error",
                message:
                  "Your photo is no longer shown, but the file could not be deleted. Try deleting it again.",
              },
        );
        router.refresh();
      } catch (error) {
        console.error("[profile] avatar removal failed", error);
        setStatus({
          kind: "error",
          message: "We could not remove your avatar. Try again.",
        });
      }
    });
  };

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
      <div className="flex items-center gap-4">
        <ImageWithFallback
          src={previewUrl}
          alt="Your current avatar"
          size={80}
        />
        <div className="sm:hidden">
          <p className="text-sm font-medium text-ink">Profile photo</p>
          <p className="text-xs text-ink-subtle">JPG, PNG, WebP, or GIF. Max 5 MB.</p>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <p className="hidden text-sm font-medium text-ink sm:block">Profile photo</p>
        <p className="hidden text-xs text-ink-subtle sm:block">
          JPG, PNG, WebP, or GIF. Max 5 MB. Replacing removes your old one.
        </p>
        <p id={publicHintId} className="text-xs text-ink-subtle">
          Shown next to your name on game leaderboards. An animated GIF is saved
          as a still picture.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            aria-label="Choose an avatar image to upload"
            aria-describedby={publicHintId}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Reset so selecting the same file again still fires onChange.
              event.target.value = "";
              if (file) onFile(file);
            }}
          />
          <button
            type="button"
            disabled={pending}
            onClick={() => inputRef.current?.click()}
            aria-describedby={publicHintId}
            className="ss-btn ss-btn-sm"
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            {previewUrl ? "Replace avatar" : "Upload avatar"}
          </button>
          {(previewUrl || fileLeft) && (
            <button
              type="button"
              disabled={pending}
              onClick={onRemove}
              className="ss-btn ss-btn-sm ss-btn-flare"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              {fileLeft && !previewUrl ? "Delete the file" : "Remove"}
            </button>
          )}
        </div>

        <div aria-live="polite" role="status" className="min-h-[1.25rem]">
          {status.kind === "working" && (
            <p className="mt-2 text-sm text-ink-muted">Working...</p>
          )}
          {status.kind === "success" && (
            <p className="mt-2 text-sm text-signal-success">{status.message}</p>
          )}
          {status.kind === "error" && (
            <p role="alert" className="mt-2 text-sm text-signal-danger">
              {status.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
