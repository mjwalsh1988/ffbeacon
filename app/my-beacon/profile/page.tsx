import { suspendedPage } from "@/lib/account-tracking/reader-access";
import { isMockDraftEnabled } from "@/lib/mock-draft/settings-store";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { loadSavedSleeperHandle } from "@/lib/sleeper-handle/resolve";
import { loadSleeperSaveLimit } from "@/lib/sleeper-handle/limit";
import { AccountUnreadNote } from "@/components/sleeper-handle/account-unread-note";
import { SleeperAccountManager } from "@/components/sleeper-handle/account-manager";
import { ProfileForm } from "./profile-form";
import { AvatarUploader } from "./avatar-uploader";

export const metadata: Metadata = {
  title: "Edit Profile",
  description:
    "Update your name, display name, Sleeper username, bio, and avatar.",
};

const AVATAR_SIGNED_URL_TTL = 60 * 60; // 1 hour

export default async function ProfilePage() {
  const blocked = await suspendedPage();
  if (blocked) return blocked;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: prefs, error: prefsError } = await supabase
    .from("user_preferences")
    .select("first_name, last_name, bio, avatar_path")
    .eq("user_id", user!.id)
    .maybeSingle();

  // The saved handle comes through the one module allowed to read it (D1).
  let accountUnread = false;
  const [savedHandle, limit, mockDrafts] = await Promise.all([
    loadSavedSleeperHandle(supabase, { onReadFailed: () => void (accountUnread = true) }),
    loadSleeperSaveLimit(user!.id),
    isMockDraftEnabled().catch(() => false),
  ]);
  const displayName =
    typeof user!.user_metadata?.display_name === "string"
      ? (user!.user_metadata.display_name as string)
      : "";

  // The bucket is private, so render the current avatar through a short-lived
  // signed URL (the owner-scoped SELECT policy authorizes this).
  let avatarUrl: string | null = null;
  if (prefs?.avatar_path) {
    const { data } = await supabase.storage
      .from("user-avatars")
      .createSignedUrl(prefs.avatar_path, AVATAR_SIGNED_URL_TTL);
    avatarUrl = data?.signedUrl ?? null;
  }

  return (
    <div className="ss-stack">
      <section aria-labelledby="profile-intro-heading">
        <SectionEyebrow>Your profile</SectionEyebrow>
        <h2
          id="profile-intro-heading"
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          Make it yours.
        </h2>
        <p className="mt-4 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
          Your name, photo, and bio. The Sleeper account your leagues sync from
          is at the end of this page.
        </p>

        <div className="mt-6">
          {prefsError ? (
            <p className="text-base leading-relaxed text-ink">
              We could not load your photo right now.
            </p>
          ) : (
            <AvatarUploader initialAvatarUrl={avatarUrl} />
          )}
        </div>
      </section>

      <section aria-labelledby="profile-details-heading">
        <SectionEyebrow>Details</SectionEyebrow>
        <h2
          id="profile-details-heading"
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          Name and bio.
        </h2>

        <div className="mt-6">
          {/* Empty fields would read as nothing saved, and saving them would
              clear what is. */}
          {prefsError ? (
            <p role="alert" className="text-base leading-relaxed text-ink">
              We could not read your profile right now. Reload the page.
            </p>
          ) : (
            <ProfileForm
              initialFirstName={prefs?.first_name ?? ""}
              initialLastName={prefs?.last_name ?? ""}
              initialDisplayName={displayName}
              initialBio={prefs?.bio ?? ""}
              mockDrafts={mockDrafts}
            />
          )}
        </div>
      </section>

      <section aria-labelledby="profile-sleeper-heading">
        <SectionEyebrow>Sleeper</SectionEyebrow>
        <h2
          id="profile-sleeper-heading"
          className="ss-display mt-2 text-[28px] sm:text-[32px]"
        >
          My Sleeper account.
        </h2>
        {accountUnread ? (
          <AccountUnreadNote className="mt-4" />
        ) : (
          <>
            <p className="mt-4 max-w-[65ch] text-[15px] leading-relaxed text-ink-muted">
              {savedHandle
                ? `Your saved Sleeper account is @${savedHandle.username}.`
                : "You have not saved a Sleeper account yet."}
            </p>
            <div className="mt-6">
              <SleeperAccountManager
                username={savedHandle?.username ?? null}
                limit={limit}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
      {children}
    </p>
  );
}
