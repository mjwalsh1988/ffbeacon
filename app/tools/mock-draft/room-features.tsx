import type { ReactNode } from "react";
import { GoneMark } from "@/components/mock-draft/visuals/gone-mark";

/**
 * What the room shows a drafter, in the order it comes up: while they wait, on a player's
 * card, and after a pick. Each item has a small picture of the mark it is about, drawn
 * with the room's own parts. The words say all of it, so the pictures are decoration.
 */

interface Feature {
  title: string;
  words: string;
  picture: ReactNode;
}

const cell = "ss-fig flex h-7 w-8 items-center justify-center border text-[11px] font-semibold";

const WAITING: readonly Feature[] = [
  {
    title: "Likely gone",
    words:
      "Players who will probably be drafted before your next pick are marked Likely gone. It is an estimate from each player's rank and average draft position (ADP), and from the positions the teams in between still need.",
    picture: <GoneMark level="likely" />,
  },
  {
    title: "Thin positions",
    words:
      "The room counts the good starters left at quarterback, running back, wide receiver and tight end. A position that is running thin gets a warning mark.",
    picture: <span className="ss-tag ss-tag-lamp">TE thin</span>,
  },
  {
    title: "Queue alerts",
    words:
      "Queue the players you want. When one is drafted, the room tells you and shows the next best player at his position. On your turn it names queued players who may not last.",
    picture: (
      <span className="flex flex-col gap-1.5">
        <span className="text-sm font-bold text-ink-subtle line-through">RB4</span>
        <span className="ss-tag ss-tag-ink">Next: RB5</span>
      </span>
    ),
  },
];

const ON_THE_CARD: readonly Feature[] = [
  {
    title: "Compare players",
    words:
      "Put two or three available players side by side in one table. It has their value, ADP, age and injuries.",
    picture: (
      <span className="grid w-full grid-cols-2 gap-px border border-line bg-line text-center">
        {["WR1", "WR2"].map((name) => (
          <span key={name} className="ss-fig bg-ground py-1 text-[11px] font-semibold text-ink">
            {name}
          </span>
        ))}
        <span className="bg-lamp py-1 text-[11px] font-semibold text-on-lamp">Best</span>
        <span className="bg-ground" />
      </span>
    ),
  },
  {
    title: "Try him in your lineup",
    words: "See where he would start for you and which of your starting spots are still open.",
    picture: (
      <span className="flex gap-1">
        <span className={`${cell} border-ink bg-ink text-ground`}>QB</span>
        <span className={`${cell} border-lamp bg-lamp text-on-lamp`}>TE</span>
        <span className={`${cell} border-dashed border-line text-ink-subtle`}>WR</span>
      </span>
    ),
  },
  {
    title: "Where real drafts take him",
    words:
      "See the range of picks where he went in real dynasty startup drafts. It shows when at least 10 drafts in your format took him.",
    picture: (
      <span className="relative block h-3 w-full border border-line">
        <span className="absolute inset-y-0 left-1/4 right-1/4 bg-violet" />
        <span className="absolute -inset-y-1 left-[45%] w-1 bg-lamp" />
      </span>
    ),
  },
  {
    title: "30 day value change",
    words: "See how far his FF Beacon value has moved in the last 30 days.",
    picture: <span className="ss-up text-sm font-bold text-ink">30 days</span>,
  },
  {
    title: "Stacks",
    words:
      "The room tells you when a receiver or tight end plays on the same NFL team as your quarterback. It works the other way around for a quarterback too.",
    picture: (
      <span className="flex items-center">
        <span className={`${cell} border-ink bg-ink text-ground`}>QB</span>
        <span className="h-0.5 w-3 bg-ink" />
        <span className={`${cell} border-ink bg-wash text-ink`}>WR</span>
      </span>
    ),
  },
];

const GRADES: Feature = {
  title: "Grades",
  words: "Every team gets a grade when the draft ends, with the reasons behind it.",
  picture: <span className="ss-display text-[44px] text-accent">B+</span>,
};

const AFTER: readonly Feature[] = [
  {
    title: "Nice pick",
    words:
      "Draft a player well after his rank and ADP, and the room calls it a Nice pick. An even bigger one is called a Robbery. You can turn the celebrations off.",
    picture: <span className="ss-stamp ss-stamp-r ss-stamp-sm border-violet bg-lamp text-on-lamp">Nice</span>,
  },
  {
    title: "Win now or later",
    words:
      "A meter compares the age of your team with the rest of the room, so you can see which way you are leaning. It starts once you have five players.",
    picture: (
      <span className="relative block h-5 w-full border-b-2 border-line">
        <span className="absolute bottom-0 left-1/2 h-2 w-px bg-line" />
        <span className="absolute bottom-0 left-1/4 h-5 w-1.5 bg-violet-ink" />
      </span>
    ),
  },
];

const SHARE: Feature = {
  title: "Share card",
  words: "Copy a picture of your draft, or turn on a public card that anyone with the link can open.",
  picture: (
    <span className="grid w-16 grid-cols-3 gap-0.5 border border-line bg-ground p-1">
      <span className="col-span-3 h-4 bg-violet" />
      <span className="h-3 bg-wash" />
      <span className="h-3 bg-lamp" />
      <span className="h-3 bg-wash" />
    </span>
  ),
};

function Group({ title, note, features }: { title: string; note: string; features: readonly Feature[] }) {
  return (
    <div className="grid gap-x-10 gap-y-2 border-t border-line pt-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div>
        <h3 className="ss-display text-[28px] text-ink">{title}</h3>
        <p className="mt-1 text-sm text-ink-muted">{note}</p>
      </div>
      <ul role="list" className="grid gap-x-10 md:grid-cols-2">
        {features.map(({ title: name, words, picture }) => (
          <li
            key={name}
            className="grid grid-cols-[8rem_minmax(0,1fr)] items-start gap-4 border-b border-line-soft py-5"
          >
            <span
              aria-hidden="true"
              className="flex h-20 items-center justify-center border border-line-soft bg-wash px-2"
            >
              {picture}
            </span>
            <span className="min-w-0">
              <span className="block text-lg font-bold text-ink">{name}</span>{" "}
              <span className="mt-1 block text-ink-muted">{words}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RoomFeatures({ graded }: { graded: boolean }) {
  return (
    <section aria-labelledby="mock-features">
      <h2 id="mock-features" className="ss-display text-[32px] text-ink sm:text-[40px]">
        What the room shows you
      </h2>
      <p className="ss-lede mt-3">All of it is free with an account.</p>
      <div className="mt-6 space-y-8">
        <Group title="While you wait" note="On the player list" features={WAITING} />
        <Group title="Before you pick" note="On each player's card" features={ON_THE_CARD} />
        <Group
          title="After you pick"
          note="In the room and on the results page"
          features={graded ? [...AFTER, GRADES, SHARE] : [...AFTER, SHARE]}
        />
      </div>
    </section>
  );
}
