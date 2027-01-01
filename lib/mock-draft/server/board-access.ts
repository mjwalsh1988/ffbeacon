/**
 * Who may use ranking boards in a mock draft (plan 12.19 and 21.3 item 4).
 *
 * Owns the one rule: the mock-draft-boards membership feature, or a role with
 * mock_draft.publish_board. Choosing a board (member-view.ts) and listing the boards
 * to choose from (board-choices.ts) both ask here. A failed membership read stays
 * "unknown", never "member".
 */

import "server-only";
import { readFeatureAccessForUser, type FeatureAnswer } from "@/lib/membership/access";
import { hasPermissionForUser } from "@/lib/permissions/check";

export async function readBoardAccess(userId: string): Promise<FeatureAnswer> {
  const answer = await readFeatureAccessForUser(userId, "mock-draft-boards");
  if (answer === "yes") return "yes";
  return (await hasPermissionForUser(userId, "mock_draft.publish_board")) ? "yes" : answer;
}
