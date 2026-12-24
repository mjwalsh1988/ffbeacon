/**
 * Numbers for the sections of a sheet, counted from the ones that will actually be
 * drawn, so a section that is left out never leaves a gap. Pass the ids in the order
 * they appear, with `false` in place of any section that is not rendered.
 *
 * Only ask for the number of a section you passed in.
 */
export function sectionNumbers<K extends string>(sections: ReadonlyArray<K | false>): Record<K, string> {
  const numbers = {} as Record<K, string>;
  sections
    .filter((id): id is K => id !== false)
    .forEach((id, index) => {
      numbers[id] = String(index + 1).padStart(2, "0");
    });
  return numbers;
}
