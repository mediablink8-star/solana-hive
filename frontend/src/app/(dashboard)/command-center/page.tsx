// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import CommandCenterClient from './CommandCenterClient';

export default function CommandCenterPage() {
  return <CommandCenterClient />;
}