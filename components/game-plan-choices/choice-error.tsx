/**
 * Why a change was not saved, beside the control it was made with. Not a live
 * region: the panel's one status line has already said it.
 */
export function ChoiceError({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={id} className="mt-2 text-[15px] font-bold text-signal-danger">
      {text}
    </p>
  );
}
