'use client';

import React, { useMemo, useState } from 'react';
import { Search, Terminal, Wifi, WifiOff } from 'lucide-react';
import { useDataStore } from '@/store';

export default function SystemLogsPage() {
  const { wsMessages, wsConnected } = useDataStore();
  const [search, setSearch] = useState('');
  const logs = useMemo(() => [...wsMessages].reverse().map((event,index) => ({
    id: index,
    type: event.type || 'event',
    timestamp: event.timestamp,
    message: (event as any).message || (event as any).payload?.message || (event as any).payload?.text || ((event as any).payload ? JSON.stringify((event as any).payload) : 'No payload supplied'),
  })), [wsMessages]);
  const filtered = logs.filter(log => `${log.type} ${log.message}`.toLowerCase().includes(search.toLowerCase()));

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-gradient-cyan font-display text-3xl font-bold">System Event Log</h1><p className="mt-1 text-hive-textDim">Messages received from the backend WebSocket stream. This is not a server-side log collector.</p></div><div className={wsConnected ? 'flex items-center gap-2 rounded-full border border-green/20 bg-green/5 px-3 py-2 text-xs font-mono text-green' : 'flex items-center gap-2 rounded-full border border-red/20 bg-red/5 px-3 py-2 text-xs font-mono text-red'}>{wsConnected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{wsConnected ? 'CONNECTED' : 'DISCONNECTED'}</div></div>
    <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hive-border/50 p-4"><div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hive-textDim" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter received events…" className="w-full rounded-lg border border-hive-border/50 bg-hive-bg/60 py-2 pl-9 pr-3 text-sm text-hive-text outline-none focus:border-cyan/50" /></div><span className="font-mono text-xs text-hive-textDim">{filtered.length} / {wsMessages.length} events</span></div>
    <div className="glass overflow-hidden rounded-2xl border border-hive-border/50"><div className="flex items-center gap-2 border-b border-hive-border/50 px-5 py-4"><Terminal className="h-4 w-4 text-cyan" /><h2 className="font-semibold text-hive-text">Incoming stream</h2></div>
      {filtered.length ? <div className="max-h-[650px] divide-y divide-hive-border/30 overflow-y-auto">{filtered.map(log => <div key={log.id} className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[170px_140px_minmax(0,1fr)]"><span className="font-mono text-[10px] text-hive-textDim">{log.timestamp ? new Date(log.timestamp).toLocaleString() : 'No timestamp'}</span><span className="text-[10px] font-bold tracking-wider text-cyan">{String(log.type).replaceAll('_',' ').toUpperCase()}</span><span className="break-words text-xs leading-5 text-hive-textMuted">{log.message}</span></div>)}</div> : <div className="p-12 text-center"><Terminal className="mx-auto mb-4 h-10 w-10 text-hive-textDim/40" /><h3 className="font-semibold text-hive-text">No matching events</h3><p className="mt-2 text-sm text-hive-textDim">The backend has not sent any matching WebSocket messages during this session.</p></div>}
    </div>
  </div>;
}
