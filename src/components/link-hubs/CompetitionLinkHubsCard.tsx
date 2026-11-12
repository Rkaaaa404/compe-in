import Link from 'next/link';
import { ArrowRight, Link2, Plus, User, Users } from 'lucide-react';
import { listHubsForCompetition } from '@/lib/services/link-hubs';

/** Server component: the caller's workspaces and their link hubs for one competition. */
export async function CompetitionLinkHubsCard({ competitionId }: { competitionId: string }) {
  // Optional sidebar content; never break the detail page over it.
  const entries = await listHubsForCompetition(competitionId).catch(() => []);
  const visible = entries.filter((e) => e.hub_id || e.role === 'owner' || e.role === 'editor');
  if (visible.length === 0) return null;

  return (
    <div id="link-hub" className="scroll-mt-24 space-y-3 rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
        <Link2 size={16} className="text-accent" />
        Link Hub Tim
      </h3>
      <p className="text-xs leading-relaxed text-muted">
        Simpan Drive, repository, desain, form submisi, dan grup chat untuk kompetisi ini di satu tempat.
      </p>
      <ul className="space-y-2">
        {visible.map((e) => {
          const Icon = e.workspace_kind === 'personal' ? User : Users;
          return (
            <li key={e.workspace_id}>
              <Link
                href={`/workspaces/${e.workspace_id}/competitions/${competitionId}`}
                className="group flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs font-semibold text-foreground transition-all hover:bg-surface-hover"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon size={15} className="shrink-0 text-accent" />
                  <span className="truncate">{e.workspace_name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-muted group-hover:text-foreground">
                  {e.hub_id ? (
                    <>
                      {e.item_count} link <ArrowRight size={13} />
                    </>
                  ) : (
                    <>
                      <Plus size={13} /> Buat hub
                    </>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
