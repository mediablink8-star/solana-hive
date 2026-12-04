'use client';

import React from 'react';
import { LiveChatPanel } from '@/components/LiveChat';
import { OpenBotChatPanel } from '@/components/LiveChat/OpenBotChatPanel';

export default function LiveChatClient() {
  return (
    <div className="hive-live-chat-page space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Live Hive Feed</h1>
          <p className="text-hive-textDim mt-1">Real-time agent communications, decisions, trades & P&L</p>
        </div>
      </div>

      <div className="grid min-h-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(360px,0.7fr)]">
        <div className="h-[80vh] min-h-[520px]"><LiveChatPanel /></div>
        <div className="h-[80vh] min-h-[520px]"><OpenBotChatPanel /></div>
      </div>
    </div>
  );
}