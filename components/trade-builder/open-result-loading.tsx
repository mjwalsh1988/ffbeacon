import { Loader2 } from "lucide-react";

/** What the open builder's result region shows while a check runs. */
export function OpenResultLoading() {
  return (
    <div className="py-6" aria-busy="true">
      <p className="flex items-center gap-2 text-sm font-medium text-accent">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        Weighing both sides with FF Beacon Values...
      </p>
      <div aria-hidden="true" className="mt-6 space-y-4">
        <div className="h-8 w-2/3 animate-pulse motion-reduce:animate-none bg-wash" />
        <div className="space-y-3">
          <div className="h-3.5 w-full animate-pulse motion-reduce:animate-none bg-line/60" />
          <div className="h-3.5 w-5/6 animate-pulse motion-reduce:animate-none bg-line/50" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="h-24 animate-pulse motion-reduce:animate-none bg-wash" />
          <div className="h-24 animate-pulse motion-reduce:animate-none bg-wash" />
        </div>
      </div>
    </div>
  );
}
