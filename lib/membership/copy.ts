/**
 * Beacon Plus copy shared by more than one page. Plain data with no imports, so
 * the locked Game Plan page and the sales page can both use it.
 */

export const GAME_PLAN_INCLUDES: readonly { title: string; text: string }[] = [
  {
    title: "Three things to do first",
    text: "Your priorities in order, each tied to a figure from your roster. You read the most pressing problem before anything else.",
  },
  {
    title: "Who to sell, keep and cut",
    text: "A call on every player with a market value on your roster, with a note when his price is near a recent high or low.",
  },
  {
    title: "Who to buy",
    text: "Players on other rosters who fill your weakest spots, with the manager who has each one.",
  },
  {
    title: "Trades you can send",
    text: "Up to three offers shaped for your team. Each shows both sides, the value change and how likely the other manager is to accept.",
  },
  {
    title: "Who to call",
    text: "The two managers whose rosters fit yours best, and the reason for each.",
  },
  {
    title: "Where you stand",
    text: "Grades from 1 to 10 for each position, your bench and your draft picks, ranked against the teams in your league.",
  },
];
