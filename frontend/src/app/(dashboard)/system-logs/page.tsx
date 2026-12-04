'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type SystemEvent } from '@/lib/api';

type Level = 'info' | 'warn' | 'error';
type Source = 'Scanner' | 'Agents' | 'Engine' | 'API';

interface LogEntry {
  id: string;
  timestamp: Date;
  level: Level;
  source: Source;
  message: string;
  details: Record<string, unknown>;
}

const LEVELS: Level[] = ['info', 'warn', 'error'];
const SOURCES: Source[] = ['Scanner', 'Agents', 'Engine', 'API'];

function toLog(event: SystemEvent): LogEntry {
  const type = event.type || 'system_event';
  const source: Source =
    type.startsWith('scan_') ? 'Scanner' :
    type.startsWith('analysis_') ? 'Agents' :
    type.startsWith('paper_') ? 'Engine' : 'API';
  const level: Level = type.endsWith('_failed') ? 'error' : 'info';
  const message = type.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  return {
    id: event.id,
    timestamp: new Date(event.created_at),
    level,
    source,
    message,
    details: event.payload || {},
  };
}

const levelClass: Record<Level, string> = {
  info: 'text-cyan bg-cyan/10',
  warn: 'text-yellow bg-yellow/10',
  error: 'text-red bg-red/10',
};
const sourceClass: Record<Source, string> = {
  Scanner: 'text-yellow',
  Agents: 'text-purple',
  Engine: 'text-green',
  API: 'text-cyan',
};

export default function SystemLogsPage() {
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveMode, setLiveMode] = useState(true);
  const [levelFilter, setLevelFilter] = useState<Level[]>(LEVELS);
  const [sourceFilter, setSourceFilter] = useState<Source[]>(SOURCES);
  const [search, setSearch] = useState('');

  const refresh = useCallback(async () => {
    try {
      const rows = await api.getEvents(300);
      setEvents(rows);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load backend events');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    if (!liveMode) return;
    const interval = setInterval(() => void refresh(), 10000);
    return () => clearInterval(interval);
  }, [refresh, liveMode]);

  const logs = useMemo(() => events.map(toLog), [events]);
  const filteredLogs = logs.filter((log) =>
    levelFilter.includes(log.level) &&
    sourceFilter.includes(log.source) &&
    (search === '' || log.message.toLowerCase().includes(search.toLowerCase()) ||
      JSON.stringify(log.details).toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="hive-system-logs-page space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">System Events</h1>
          <p className="text-hive-textDim mt-1">Recorded backend events · no simulated entries</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-3 py-1.5 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">
            REST POLLING {liveMode ? 'ON' : 'PAUSED'}
          </span>
          <label className="flex items-center gap-2 text-hive-textDim text-sm cursor-pointer">
            <input type="checkbox" checked={liveMode} onChange={(e) => setLiveMode(e.target.checked)} />
            Auto refresh
          </label>
          <button onClick={() => void refresh()} className="glass px-3 py-2 rounded-lg border border-hive-border/50 text-sm">Refresh</button>
        </div>
      </div>

      {error && <div className="glass rounded-xl border border-red/30 p-4 text-red text-sm">Could not load real backend events: {error}</div>}

      <div className="glass rounded-xl border border-hive-border/50 p-4 space-y-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search recorded events..."
          className="w-full glass rounded-xl px-4 py-2.5 text-hive-text placeholder-hive-textDim border border-hive-border/50 bg-transparent"
        />
        <div className="flex flex-wrap gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-hive-textDim text-xs">Level</span>
            {LEVELS.map((level) => <label key={level} className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={levelFilter.includes(level)} onChange={(e) => setLevelFilter((old) => e.target.checked ? [...old, level] : old.filter((v) => v !== level))} />
              <span className={levelClass[level].split(' ')[0]}>{level}</span>
            </label>)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-hive-textDim text-xs">Source</span>
            {SOURCES.map((source) => <label key={source} className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={sourceFilter.includes(source)} onChange={(e) => setSourceFilter((old) => e.target.checked ? [...old, source] : old.filter((v) => v !== source))} />
              <span className={sourceClass[source]}>{source}</span>
            </label>)}
          </div>
        </div>
      </div>

      <div className="glass rounded-xl border border-hive-border/50 overflow-hidden">
        <div className="px-4 py-3 border-b border-hive-border/50 flex items-center justify-between">
          <span className="font-mono text-sm text-hive-textDim">{filteredLogs.length} recorded events</span>
          <span className="text-xs font-mono text-hive-textDim">{loading ? 'LOADING' : 'SOURCE: BACKEND EVENT STORE'}</span>
        </div>
        <div className="max-h-[650px] overflow-y-auto p-4 space-y-2">
          {loading && logs.length === 0 ? <div className="py-12 text-center text-hive-textDim">Loading recorded events…</div> :
            filteredLogs.length === 0 ? <div className="py-12 text-center text-hive-textDim">No recorded events match these filters. No synthetic events are inserted.</div> :
            filteredLogs.map((log) => <div key={log.id} className={`flex flex-col sm:flex-row sm:items-start gap-3 p-3 rounded-lg border border-hive-border/40 ${levelClass[log.level].split(' ')[1]}`}>
              <time className="w-40 shrink-0 font-mono text-xs text-hive-textDim">{log.timestamp.toLocaleString()}</time>
              <span className={`w-14 shrink-0 text-xs font-mono uppercase ${levelClass[log.level].split(' ')[0]}`}>{log.level}</span>
              <span className={`w-20 shrink-0 text-xs font-mono ${sourceClass[log.source]}`}>{log.source}</span>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm text-hive-text">{log.message}</p>
                {Object.keys(log.details).length > 0 && <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-hive-textDim">{JSON.stringify(log.details, null, 2)}</pre>}
              </div>
            </div>)
          }
        </div>
      </div>
    </div>
  );
}
