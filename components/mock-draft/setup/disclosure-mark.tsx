/** The plus or minus before a summary. The details around it needs the class "group". */
export function DisclosureMark() {
  return (
    <>
      <span aria-hidden="true" className="ss-fig group-open:hidden">
        +
      </span>
      <span aria-hidden="true" className="ss-fig hidden group-open:inline">
        -
      </span>
    </>
  );
}
