// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import RiskManagementClient from './RiskManagementClient';

export default function RiskManagementPage() {
  return <RiskManagementClient />;
}
