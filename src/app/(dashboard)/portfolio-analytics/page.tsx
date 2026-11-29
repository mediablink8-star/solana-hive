// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import PortfolioAnalyticsClient from './PortfolioAnalyticsClient';

export default function PortfolioAnalyticsPage() {
  return <PortfolioAnalyticsClient />;
}
