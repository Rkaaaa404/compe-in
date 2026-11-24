import { Skeleton } from '@/components/ui/Skeleton';

export default function CompetitionFormLoading() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6 animate-fade-in">
      <Skeleton className="h-5 w-36 rounded-lg" />
      <Skeleton className="h-8 w-2/3 rounded-xl" />
      <div className="celestial-card rounded-2xl p-5 sm:p-7 space-y-5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
