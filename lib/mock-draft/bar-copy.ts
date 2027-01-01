/**
 * Owns the words of every mock draft bar (design spec 2, B3), one entry per
 * placement. Pure. The page a bar sits on is chosen by the page itself.
 */

/** The startup season the home bar names. A person changes it each year. */
export const STARTUP_SEASON = 2027;

export type MockDraftBarCopy = {
  kicker: string;
  heading: string;
  line: string;
  /** Said in place of `line` while grades are switched off, where `line` promises one. */
  lineWithoutGrades?: string;
  button: string;
};

export type MockDraftBarPlacement =
  | "home"
  | "my-signal"
  | "on-the-clock"
  | "custom-rankings"
  | "manager-pulse"
  | "trade-calculator"
  | "draft-tracker"
  | "rankings"
  | "guide-dynasty"
  | "guide-superflex"
  | "guide-draft"
  | "guide-rookie";

const KICKER = "Mock drafts";
const START = "Start a mock draft";

const copy = (heading: string, line: string, button: string = START): MockDraftBarCopy => ({
  kicker: KICKER,
  heading,
  line,
  button,
});

const graded = (heading: string, line: string, lineWithoutGrades: string): MockDraftBarCopy => ({
  ...copy(heading, line),
  lineWithoutGrades,
});

export const MOCK_DRAFT_BAR_COPY: Record<MockDraftBarPlacement, MockDraftBarCopy> = {
  home: copy(
    `Get ready for your ${STARTUP_SEASON} dynasty startup`,
    "Draft a full dynasty roster with friends or against the computer. Redraft and rookie drafts are coming soon.",
  ),
  "my-signal": graded(
    "Practice your next startup draft",
    "Open a room, send friends the link, and the computer drafts for every team left over. Each team gets a grade at the end.",
    "Open a room, send friends the link, and the computer drafts for every team left over.",
  ),
  "on-the-clock": graded(
    "Practice before the real draft",
    "The Mock Draft Room runs a dynasty startup draft on a clock. Its grades use the same scale as On The Clock grades.",
    "The Mock Draft Room runs a dynasty startup draft on a clock.",
  ),
  "custom-rankings": copy(
    "Try your plan in a draft",
    "A mock draft shows you which players are still there at your pick.",
    "Open the Mock Draft Room",
  ),
  "manager-pulse": graded(
    "Now see how you draft",
    "Run a dynasty startup draft and get a grade with the reasons behind it.",
    "Run a dynasty startup draft against friends or the computer.",
  ),
  "trade-calculator": copy(
    "For a new dynasty league",
    "Practice the startup draft first. The room uses the same FF Beacon values as this calculator.",
  ),
  "draft-tracker": copy(
    "Practice before your next draft",
    "Run a practice startup draft with friends or against the computer.",
  ),
  rankings: copy(
    "Practice a dynasty startup draft",
    "Draft in a live room. The computer picks for any team nobody takes.",
  ),
  "guide-dynasty": graded(
    "Draft a startup today",
    "Pick a lane and see how your team grades. It is free with an account, and no league is on the line.",
    "Pick a lane and draft a team. It is free with an account, and no league is on the line.",
  ),
  "guide-superflex": copy(
    "See how fast quarterbacks go",
    "Set a mock draft to superflex and watch the first two rounds.",
  ),
  "guide-draft": copy(
    "Practice with a clock running",
    "The Mock Draft Room is for dynasty startup drafts today. Redraft is coming soon.",
    "Open the Mock Draft Room",
  ),
  "guide-rookie": copy(
    "For a new dynasty league",
    "The first draft is a startup, where teams build their whole roster. Practice one now. Rookie drafts are coming soon.",
  ),
};
