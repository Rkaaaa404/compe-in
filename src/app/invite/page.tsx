import type { Metadata } from 'next';
import { InviteClient } from '@/components/workspaces/InviteClient';

export const metadata: Metadata = {
  title: 'Undangan Workspace | Compe-In',
  description: 'Terima undangan bergabung ke workspace tim Compe-In.',
};

export default function InvitePage() {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
      <InviteClient />
    </div>
  );
}
