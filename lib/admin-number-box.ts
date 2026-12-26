import { useEffect, useRef, useState } from "react";

/**
 * What an admin number box stands for. Number("") is 0, so a blank box is not a
 * number: it stands for what it held when focus arrived, which is not the last
 * digit left while the old figure was being deleted.
 */
export function settleNumberBox(text: string, before: number): number {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) ? n : before;
}

/**
 * The props for a number input that keeps what is typed and hands its form a
 * number. The form gets the settled value on every keystroke, so pressing
 * Enter in an emptied box saves the earlier figure.
 */
export function useNumberBox(
  value: number,
  onChange: (n: number) => void,
  round: (n: number) => number = (n) => n,
) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const before = useRef(value);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  return {
    value: text,
    onFocus: () => {
      setFocused(true);
      before.current = value;
    },
    onBlur: () => {
      setFocused(false);
      onChange(round(settleNumberBox(text, before.current)));
    },
    // Enter saves a form without a blur, so what it saved is the figure an
    // emptied box goes back to.
    onKeyDown: (e: { key: string }) => {
      if (e.key === "Enter") before.current = settleNumberBox(text, before.current);
    },
    onChange: (e: { target: { value: string } }) => {
      setText(e.target.value);
      onChange(round(settleNumberBox(e.target.value, before.current)));
    },
  };
}
