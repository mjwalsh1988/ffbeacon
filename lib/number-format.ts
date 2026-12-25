/** Number phrasing shared by the player profile sentences. */

/** One decimal, with separators. 290.44 becomes "290.4". */
export function dec1(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** "1st", "2nd", "23rd". Used for ranks and season finishes. */
export function ordinal(value: number): string {
  const n = Math.round(value);
  const text = n.toLocaleString("en-US");
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${text}th`;
  switch (n % 10) {
    case 1:
      return `${text}st`;
    case 2:
      return `${text}nd`;
    case 3:
      return `${text}rd`;
    default:
      return `${text}th`;
  }
}
