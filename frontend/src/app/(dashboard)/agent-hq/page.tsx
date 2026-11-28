// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import AgentHQClient from './AgentHQClient';

export default function AgentHQPage() {
  return <AgentHQClient />;
}