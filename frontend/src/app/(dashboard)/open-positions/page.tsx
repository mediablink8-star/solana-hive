// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import OpenPositionsClient from './OpenPositionsClient';

export default function OpenPositionsPage() {
  return <OpenPositionsClient />;
}
