import { ACCOUNT_UNREAD_MESSAGE } from "@/lib/sleeper-handle/types";

/**
 * Stands where "save your username" or "sign in" would, when the saved account
 * could not be read. An alert because it can arrive in a refresh or in a panel
 * the reader has just opened.
 */
export function AccountUnreadNote({ className = "" }: { className?: string }) {
  return (
    <p role="alert" className={`max-w-[65ch] text-base leading-relaxed text-ink ${className}`}>
      {ACCOUNT_UNREAD_MESSAGE}
    </p>
  );
}
