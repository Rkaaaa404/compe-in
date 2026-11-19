import { Skeleton } from '@/components/ui/Skeleton';

export default function CompetitionDetailLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6 animate-fade-in">
      <Skeleton className="h-5 w-36 rounded-lg" />

      {/* Main Header Card */}
      <div className="celestial-card rounded-2xl overflow-hidden">
        <Skeleton className="h-52 sm:h-64 w-full rounded-none" />
        <div className="p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-28 rounded-full" />
          </div>
          <Skeleton className="h-8 w-3/4 rounded-xl" />
          <Skeleton className="h-4 w-1/2 rounded-lg" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="h-10 w-40 rounded-full" />
            <Skeleton className="h-10 w-32 rounded-full" />
          </div>
        </div>
      </div>

      {/* Two-column Details & Stages */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 celestial-card rounded-2xl p-6 space-y-3">
          <Skeleton className="h-5 w-40 rounded-lg" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-11/12 rounded-md" />
          <Skeleton className="h-4 w-4/5 rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
        </div>
        <div className="celestial-card rounded-2xl p-6 space-y-3.5">
          <Skeleton className="h-5 w-36 rounded-lg" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-1.5 border-l-2 border-border pl-3">
              <Skeleton className="h-4 w-3/4 rounded-md" />
              <Skeleton className="h-3 w-1/2 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
