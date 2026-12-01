'use client';

import React from 'react';
import { LiveChatPanel } from '@/components/LiveChat';

export default function LiveChatClient() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Live Hive Feed</h1>
          <p className="text-hive-textDim mt-1">Real-time agent communications, decisions, trades & P&L</p>
        </div>
      </div>

      <div className="h-[80vh]">
        <LiveChatPanel />
      </div>
    </div>
  );
}