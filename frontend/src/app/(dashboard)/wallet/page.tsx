// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import WalletClient from './WalletClient';

export default function WalletPage() {
  return <WalletClient />;
}
