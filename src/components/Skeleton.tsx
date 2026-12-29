export function SkeletonLine({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded bg-slate-200 ${className}`}
    />
  );
}

export function ConversationListSkeleton() {
  return (
    <div className="space-y-1 px-2 py-2" aria-label="Loading conversations">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="flex items-center gap-3 rounded-lg px-3 py-3">
          <div className="h-10 w-10 shrink-0 rounded-full bg-slate-200" />
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonLine className="h-3.5 w-2/3" />
            <SkeletonLine className="h-3 w-5/6" />
          </div>
        </div>
      ))}
    </div>
  );
}
