'use client';

import React, { useEffect, useState } from 'react';
import { Play, Square, RefreshCw, Zap, Activity, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAgents, useDecisions, useTokens, useAnalysisCycle, useAgentChats } from '@/hooks/useApi';
import type { Agent } from '@/types';
import { api } from '@/lib/api';

const roleColors: Record<string, string> = {
  'Token Scout': 'text-green', 'Rug Detector': 'text-red', 'Technical Analyst': 'text-purple',
  'Social Intelligence': 'text-orange', 'Strategy Analyst': 'text-cyan', 'Risk Manager': 'text-red',
  'Execution Trader': 'text-green', 'Portfolio Manager': 'text-purple',
};

function ControlButton({ children, onClick, disabled, tone = 'cyan' }: {
  children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: 'green' | 'red' | 'cyan';
}) {
  const palette = {
    green: { background: '#063d2d', border: '#16c784', color: '#b7ffdf' },
    red: { background: '#451b25', border: '#ff526b', color: '#ffd0d8' },
    cyan: { background: '#073746', border: '#20d9f5', color: '#c5f8ff' },
  }[tone];
  return <button type="button" onClick={onClick} disabled={disabled}
    style={{ display: 'inline-flex', minHeight: 46, alignItems: 'center', justifyContent: 'center', gap: 9,
      padding: '12px 18px', borderRadius: 12, border: `2px solid ${palette.border}`,
      background: palette.background, color: palette.color, fontFamily: 'monospace',
      fontSize: 13, fontWeight: 800, letterSpacing: '0.04em', cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.45 : 1, boxShadow: `0 0 16px ${palette.border}33` }}>
    {children}
  </button>;
}

function AgentCard({ agent, decisions }: {
  agent: Agent; decisions: ReturnType<typeof useDecisions>['decisions'];
}) {
  const rows = decisions.filter(d => d.agent === agent.name);
  const running = agent.status !== 'idle';
  const buys = rows.filter(d => d.recommendation === 'BUY').length;
  const holds = rows.filter(d => d.recommendation === 'HOLD').length;
  const rejects = rows.filter(d => d.recommendation === 'REJECT').length;
  return <article className="glass overflow-hidden rounded-2xl border border-hive-border/60">
    <div className="flex items-start justify-between gap-3 border-b border-hive-border/40 p-4">
      <div><p className="text-[10px] font-mono uppercase tracking-widest text-hive-textDim">Specialist agent</p>
        <h2 className={`mt-1 text-lg font-bold ${roleColors[agent.name] || 'text-cyan'}`}>{agent.name}</h2>
        <p className="mt-1 text-xs text-hive-textDim">{agent.role}</p></div>
      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-mono font-bold ${running ? 'border-green/40 bg-green/10 text-green' : 'border-hive-border text-hive-textDim'}`}>{agent.status.toUpperCase()}</span>
    </div>
    <div className="grid grid-cols-4 gap-1.5 p-3">
      {[['BUY', buys, 'text-green'], ['HOLD', holds, 'text-yellow'], ['REJECT', rejects, 'text-red'], ['LOGS', rows.length, 'text-cyan']].map(([label, value, color]) =>
        <div key={String(label)} className="rounded-lg bg-hive-bg/60 py-2 text-center"><b className={`block font-mono text-lg ${color}`}>{value}</b><span className="text-[9px] text-hive-textDim">{label}</span></div>)}
    </div>
    <div className="px-4 pb-4">
      <div className="mb-3 min-h-14 rounded-lg bg-hive-bg/40 p-2.5">
        <p className="text-[10px] uppercase tracking-wider text-hive-textDim">Current activity</p>
        <p className="mt-1 break-words text-xs text-hive-text">{agent.currentTask || agent.latestFindings || 'Waiting for assignment'}</p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-hive-textDim">{running ? 'Managed by OpenBot coordinator' : 'Waiting for OpenBot dispatch'}</span>
        <span className="text-[10px] font-mono text-cyan">OPENBOT ROLE</span>
      </div>
    </div>
  </article>;
}

export default function AgentHQClient() {
  const { agents, error: agentsError, refetch: refreshAgents, startAllAgents, stopAllAgents } = useAgents();
  const { decisions, error: decisionsError, refetch: refreshDecisions } = useDecisions();
  const { tokens, refetch: refreshTokens } = useTokens();
  const { runAnalysis } = useAnalysisCycle();
  const { agentChats, refetch: refreshChats, error: chatsError } = useAgentChats();
  const [openBotStatus, setOpenBotStatus] = useState<Awaited<ReturnType<typeof api.getOpenBotStatus>> | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [mint, setMint] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const active = agents.filter(a => a.status !== 'idle').length;

  const refreshOpenBot = async () => {
    try { setOpenBotStatus(await api.getOpenBotStatus()); }
    catch { setOpenBotStatus(null); }
  };
  useEffect(() => {
    void refreshOpenBot();
    const interval = window.setInterval(() => void refreshOpenBot(), 10000);
    return () => window.clearInterval(interval);
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    try { await Promise.all([refreshAgents(), refreshDecisions(), refreshTokens(), refreshChats(), refreshOpenBot()]); }
    finally { setRefreshing(false); }
  };
  const bulk = async (start: boolean) => {
    setBulkBusy(true); setError(''); setMessage('');
    try {
      if (start) await startAllAgents(); else await stopAllAgents();
      setMessage(start ? 'OpenBot dispatch enabled. Waiting for the local coordinator heartbeat.' : 'OpenBot dispatch paused.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Bulk command failed'); }
    finally { setBulkBusy(false); }
  };
  const dispatch = async () => {
    if (!mint) return;
    setBulkBusy(true); setError(''); setMessage('');
    try {
      const result = await runAnalysis(mint);
      setMessage(result.queued ? `Task ${result.taskId} queued for OpenBot coordinator ${result.assignedTo}.` : `Task ${result.taskId} was already processed recently.`);
      await refreshDecisions();
    } catch (e) { setError(e instanceof Error ? e.message : 'Analysis dispatch failed'); }
    finally { setBulkBusy(false); }
  };

  return <div className="space-y-5">
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div><div className="mb-2 flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-cyan"><Activity size={14}/> Hive operations</div>
        <h1 className="text-gradient-cyan font-display text-3xl font-bold lg:text-4xl">Agent Control</h1>
        <p className="mt-1 text-sm text-hive-textDim">OpenBot owns analysis and decisions. Hive provides task dispatch, risk enforcement, paper execution, and telemetry.</p></div>
      <ControlButton disabled={refreshing} onClick={refresh}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''}/> REFRESH DATA</ControlButton>
    </header>

    <section className="glass rounded-2xl border border-hive-border/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-3 gap-5">
          <div><p className="text-[10px] text-hive-textDim">REGISTERED</p><b className="font-mono text-2xl">{agents.length}</b></div>
          <div><p className="text-[10px] text-hive-textDim">RUNNING</p><b className="font-mono text-2xl text-green">{active}</b></div>
          <div><p className="text-[10px] text-hive-textDim">DECISIONS</p><b className="font-mono text-2xl text-cyan">{decisions.length}</b></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ControlButton tone="green" disabled={bulkBusy || openBotStatus?.enabled === true} onClick={() => bulk(true)}><Play size={14}/> ENABLE DISPATCH</ControlButton>
          <ControlButton tone="red" disabled={bulkBusy || openBotStatus?.enabled !== true} onClick={() => bulk(false)}><Square size={14}/> PAUSE DISPATCH</ControlButton>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hive-border/40 pt-3 text-xs">
        <div><span className="text-hive-textDim">OPENBOT LINK: </span><b className={openBotStatus?.status === 'connected' ? 'text-green' : 'text-yellow'}>{(openBotStatus?.status || 'UNKNOWN').toUpperCase()}</b>
          <span className="ml-3 text-hive-textDim">Coordinator: </span><b className="font-mono">{openBotStatus?.coordinatorId || '—'}</b></div>
        <div className="font-mono text-hive-textDim">QUEUE {openBotStatus?.pendingTasks ?? '—'} PENDING · {openBotStatus?.claimedTasks ?? '—'} CLAIMED · {openBotStatus?.completedTasks ?? '—'} DONE</div>
      </div>
    </section>

    <section className="glass rounded-2xl border border-cyan/30 p-4">
      <div className="mb-3 flex items-center gap-2"><Zap size={16} className="text-cyan"/><h2 className="font-semibold">Dispatch token analysis</h2></div>
      <p className="mb-3 text-xs text-hive-textDim">Select a token and send it to your local OpenBot Jarvis coordinator. Its eight specialists must return evidence-backed votes before Hive considers a paper order.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select aria-label="Select token for analysis" value={mint} onChange={e => setMint(e.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-hive-border bg-hive-bg px-3 text-sm text-hive-text">
          <option value="">Select a scanned token…</option>
          {tokens.map(t => <option key={t.mint} value={t.mint}>{t.symbol} · ${Number(t.liquidity || 0).toLocaleString()} liquidity</option>)}
        </select>
        <ControlButton disabled={!mint || bulkBusy} onClick={dispatch}><Zap size={15}/> RUN ANALYSIS</ControlButton>
      </div>
      {mint && <p className="mt-2 break-all text-[10px] text-hive-textDim">Mint: {mint}</p>}
    </section>

    {(message || error || agentsError || decisionsError || chatsError) && <div role="status" aria-live="polite" className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${error || agentsError || decisionsError || chatsError ? 'border-red/40 text-red' : 'border-green/30 text-green'}`}>
      {error || agentsError || decisionsError || chatsError ? <AlertCircle size={16}/> : <CheckCircle2 size={16}/>}
      <span>{error || agentsError || decisionsError || chatsError || message}</span>
    </div>}

    <div><h2 className="font-semibold">Specialist agents</h2><p className="text-xs text-hive-textDim">Role activity reported by the OpenBot decision pipeline · status refreshes every 10 seconds</p></div>
    {agents.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {agents.map(agent => <AgentCard key={agent.id} agent={agent} decisions={decisions}/>)}
    </div> : <div className="glass rounded-2xl border border-hive-border p-8 text-center text-sm text-hive-textDim">No agents returned by the backend. Check the API connection and refresh.</div>}

    <section className="glass overflow-hidden rounded-2xl border border-hive-border/60">
      <div className="border-b border-hive-border/40 p-4"><h2 className="font-semibold">Agent activity feed</h2><p className="text-xs text-hive-textDim">Recent backend-recorded agent messages</p></div>
      <div className="max-h-80 divide-y divide-hive-border/30 overflow-y-auto">
        {agentChats.slice(0, 30).map(chat => <div key={chat.id} className="flex gap-3 px-4 py-3"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-cyan"/>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-2"><b className="text-xs text-cyan">{chat.agent}</b><time className="text-[10px] text-hive-textDim">{new Date(chat.timestamp).toLocaleString()}</time></div><p className="mt-1 break-words text-xs">{chat.message}</p></div></div>)}
        {!agentChats.length && <p className="p-6 text-center text-xs text-hive-textDim">No agent messages recorded yet.</p>}
      </div>
    </section>
    <p className="rounded-xl border border-yellow/20 bg-yellow/5 p-3 text-[11px] leading-relaxed text-hive-textDim">
      The backend bridge is prepared, but the Windows OpenBot runtime is not connected until it sends authenticated heartbeats and polls tasks. No simulated agent decisions are generated. All resulting orders remain paper-only.
    </p>
  </div>;
}