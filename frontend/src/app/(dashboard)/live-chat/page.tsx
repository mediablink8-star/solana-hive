// Server component wrapper to force dynamic rendering
export const dynamic = 'force-dynamic';

import LiveChatClient from './LiveChatClient';

export default function LiveChatPage() {
  return <LiveChatClient />;
}