'use client';

import React from 'react';
import { Bot, Radio, WifiOff } from 'lucide-react';
import { clsx } from 'clsx';
import { useDataStore } from '@/store';
import { useAgents } from '@/hooks/useApi';

export default function LiveChatPage() {
  const { agents } = useAgents();
  const { wsConnected, wsMessages } = useDataStore();
  const events = [...wsMessages].reverse();

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-gradient-cyan font-display text-3xl font-bold">Live Activity</h1><p className="mt-1 text-hive-textDim">Events actually received from the backend WebSocket stream.</p></div><div className={clsx('flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-mono', wsConnected ? 'border-green/20 bg-green/5 text-green' : 'border-red/20 bg-red/5 text-red')}>{wsConnected ? <Radio className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{wsConnected ? 'CONNECTED' : 'DISCONNECTED'}</div></div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3"><div className="glass rounded-xl border border-hive-border/50 p-4"><p className="text-xs text-hive-textDim">Registered agents</p><p className="mt-2 font-mono text-2xl text-hive-text">{agents.length}</p></div><div className="glass rounded-xl border border-hive-border/50 p-4"><p className="text-xs text-hive-textDim">Stream events received</p><p className="mt-2 font-mono text-2xl text-hive-text">{wsMessages.length}</p></div><div className="glass rounded-xl border border-hive-border/50 p-4"><p className="text-xs text-hive-textDim">Connection</p><p className={clsx('mt-2 font-mono text-2xl', wsConnected ? 'text-green' : 'text-red')}>{wsConnected ? 'Online' : 'Offline'}</p></div></div>
    <div className="glass overflow-hidden rounded-2xl border border-hive-border/50"><div className="flex items-center justify-between border-b border-hive-border/50 px-5 py-4"><div><h2 className="font-semibold text-hive-text">Event stream</h2><p className="mt-1 text-xs text-hive-textDim">Newest messages first · read-only</p></div><span className="font-mono text-xs text-hive-textDim">{events.length} events</span></div>
      {events.length ? <div className="max-h-[650px] divide-y divide-hive-border/30 overflow-y-auto">{events.map((event,index) => { const payload = (event as any).payload; const message = (event as any).message || payload?.message || payload?.text || (payload ? JSON.stringify(payload) : 'No payload supplied'); return <div key={index} className="flex gap-3 px-5 py-4"><div className="mt-0.5 rounded-lg border border-cyan/20 bg-cyan/10 p-2 text-cyan"><Bot className="h-4 w-4" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-hive-text">{String(event.type || 'event').replaceAll('_',' ').toUpperCase()}</span><span className="text-[10px] text-hive-textDim">{event.timestamp ? new Date(event.timestamp).toLocaleString() : 'Timestamp not supplied'}</span></div><p className="mt-2 break-words text-sm leading-6 text-hive-textMuted">{message}</p></div></div>; })}</div> : <div className="p-12 text-center"><Radio className="mx-auto mb-4 h-10 w-10 text-hive-textDim/40" /><h3 className="font-semibold text-hive-text">Waiting for backend events</h3><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-hive-textDim">This panel only shows real WebSocket messages. The current backend may connect successfully without broadcasting agent conversations or analysis events.</p></div>}
    </div>
    <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.04] p-4 text-xs leading-5 text-hive-textDim">Chat input is intentionally disabled: the backend does not currently expose a command or chat endpoint. Messages typed locally would not reach JARVIS or the agents.</div>
  </div>;
}
