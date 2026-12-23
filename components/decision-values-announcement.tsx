"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Carries the grading notice sentence (decisionValuesSentence) to the live
 * region that announces a verdict, so it is said once with the grade. Empty for
 * an FF Beacon reader and for any tool with no provider around it.
 */
const Sentence = createContext("");

export function DecisionValuesAnnouncement({
  sentence,
  children,
}: {
  sentence: string;
  children: ReactNode;
}) {
  return <Sentence.Provider value={sentence}>{children}</Sentence.Provider>;
}

/** " <sentence>" to append to a verdict announcement, or nothing. */
export function useDecisionValuesSuffix(): string {
  const sentence = useContext(Sentence);
  return sentence ? ` ${sentence}` : "";
}
