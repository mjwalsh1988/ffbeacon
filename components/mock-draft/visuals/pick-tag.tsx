import type { PickMark } from "@/lib/mock-draft/pick-marks";

/** "Steal +77" or "Reach -14" on a pick in the room. The number is places past his rank. */
export function PickTag({ mark }: { mark: PickMark }) {
  const steal = mark.kind !== "reach";
  return (
    <span className={`ss-tag ${steal ? "ss-tag-lamp" : "ss-tag-dashed"}`}>
      {`${steal ? "Steal" : "Reach"} ${mark.places > 0 ? "+" : ""}${mark.places}`}
      <span className="sr-only">{Math.abs(mark.places) === 1 ? " place" : " places"}</span>
    </span>
  );
}
