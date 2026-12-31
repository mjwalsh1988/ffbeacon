import { Suspense, type ComponentProps } from "react";
import { MemberHeroCta } from "@/components/member-hero-cta";
import { isDiscordMember } from "@/lib/discord-membership";

type Props = Omit<ComponentProps<typeof MemberHeroCta>, "isMember">;

async function Resolved(props: Props) {
  return <MemberHeroCta {...props} isMember={await isDiscordMember()} />;
}

/**
 * The hero button, in its own boundary so no page waits on Discord. Until the
 * answer is in, an invisible copy holds the room and cannot take focus, so a
 * focused button is never replaced.
 */
export function MemberHeroCtaSlot(props: Props) {
  return (
    <Suspense
      fallback={
        <span className="invisible inline-flex">
          <MemberHeroCta {...props} isMember={false} />
        </span>
      }
    >
      <Resolved {...props} />
    </Suspense>
  );
}
