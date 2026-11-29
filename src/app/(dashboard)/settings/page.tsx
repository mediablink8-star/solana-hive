// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import SettingsClient from './SettingsClient';

export default function SettingsPage() {
  return <SettingsClient />;
}
