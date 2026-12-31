import { Suspense, type ComponentProps } from "react";
import { DiscordCtaSection } from "@/components/discord-cta-section";
import { isDiscordMember } from "@/lib/discord-membership";

type Props = Omit<ComponentProps<typeof DiscordCtaSection>, "isMember">;

async function Resolved(props: Props) {
  return <DiscordCtaSection {...props} isMember={await isDiscordMember()} />;
}

/**
 * The bottom invitation, in its own boundary so no page waits on Discord.
 * Until the answer is in, an invisible copy holds the room: it cannot take
 * focus or be read, so nothing a reader is on gets swapped out from under them.
 */
export function DiscordCtaSlot(props: Props) {
  return (
    <Suspense
      fallback={
        <div className="invisible">
          <DiscordCtaSection {...props} />
        </div>
      }
    >
      <Resolved {...props} />
    </Suspense>
  );
}
