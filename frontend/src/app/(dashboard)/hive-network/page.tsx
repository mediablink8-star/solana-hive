// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import HiveNetworkClient from './HiveNetworkClient';

export default function HiveNetworkPage() {
  return <HiveNetworkClient />;
}