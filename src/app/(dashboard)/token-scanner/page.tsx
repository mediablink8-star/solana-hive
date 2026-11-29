// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import TokenScannerClient from './TokenScannerClient';

export default function TokenScannerPage() {
  return <TokenScannerClient />;
}
