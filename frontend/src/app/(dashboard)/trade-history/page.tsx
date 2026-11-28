// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import TradeHistoryClient from './TradeHistoryClient';

export default function TradeHistoryPage() {
  return <TradeHistoryClient />;
}
