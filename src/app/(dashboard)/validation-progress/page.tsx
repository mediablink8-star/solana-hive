// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import ValidationProgressClient from './ValidationProgressClient';

export default function ValidationProgressPage() {
  return <ValidationProgressClient />;
}
