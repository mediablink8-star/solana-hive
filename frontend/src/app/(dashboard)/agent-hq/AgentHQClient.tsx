'use client';

import React from 'react';
import { useAgents, useDecisions } from '@/hooks/useApi';
import type { Agent } from '@/types';
import { Play, Square } from 'lucide-react';

const roleColors: Record<string, string> = {
  'Token Scout': 'text-green',
  'Rug Detector': 'text-red',
  'Technical Analyst': 'text-purple',
  'Social Intelligence': 'text-orange',
  'Strategy Analyst': 'text-cyan',
  'Risk Manager': 'text-red',
  'Execution Trader': 'text-green',
  'Portfolio Manager': 'text-purple',
};

function RoleCard({ agent, decisions, startAgent, stopAgent }: { agent: Agent; decisions: ReturnType<typeof useDecisions>['decisions']; startAgent: (id: string) => Promise<void>; stopAgent: (id: string) => Promise<void> }) {
  const rows = decisions.filter((decision) => decision.agent === agent.name);
  const buys = rows.filter((decision) => decision.recommendation === 'BUY').length;
  const holds = rows.filter((decision) => decision.recommendation === 'HOLD').length;
  const rejects = rows.filter((decision) => decision.recommendation === 'REJECT').length;
  const avgConfidence = rows.length ? rows.reduce((sum, decision) => sum + decision.confidence, 0) / rows.length : null;

  return (
    <article className="glass rounded-2xl border border-hive-border/50 overflow-hidden">
      <div className="p-5 border-b border-hive-border/40 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-hive-textDim">Analysis role</p>
          <h2 className={`mt-1 text-lg font-semibold ${roleColors[agent.name] || 'text-cyan'}`}>{agent.name}</h2>
          <p className="mt-1 text-sm text-hive-textDim">{agent.role}</p>
        </div>
        <span className="px-2 py-1 rounded-full border border-hive-border/50 text-xs font-mono text-hive-textDim">{agent.status.toUpperCase()}</span>
      </div>
      <div className="grid grid-cols-4 gap-2 p-4">
        <div className="rounded-xl bg-hive-bg/50 p-3 text-center"><b className="block text-green text-lg">{buys}</b><span className="text-xs text-hive-textDim">BUY</span></div>
        <div className="rounded-xl bg-hive-bg/50 p-3 text-center"><b className="block text-yellow text-lg">{holds}</b><span className="text-xs text-hive-textDim">HOLD</span></div>
        <div className="rounded-xl bg-hive-bg/50 p-3 text-center"><b className="block text-red text-lg">{rejects}</b><span className="text-xs text-hive-textDim">REJECT</span></div>
        <div className="rounded-xl bg-hive-bg/50 p-3 text-center"><b className="block text-cyan text-lg">{avgConfidence === null ? '—' : `${(avgConfidence * 100).toFixed(0)}%`}</b><span className="text-xs text-hive-textDim">AVG CONF.</span></div>
      </div>
      <div className="px-5 pb-5">
        <p className="text-xs text-hive-textDim">{rows.length} backend-recorded recommendations</p>
        {rows.length > 0 && <div className="mt-3 space-y-2">
          {rows.slice(0, 4).map((decision) => (
            <div key={decision.id} className="flex items-center justify-between gap-3 rounded-lg bg-hive-bg/40 p-3">
              <div className="min-w-0"><p className="font-mono text-xs text-hive-text">{decision.mint.slice(0, 12)}…</p><p className="text-[10px] text-hive-textDim">{new Date(decision.created_at).toLocaleString()}</p></div>
              <span className="text-xs font-mono text-hive-text">{decision.recommendation} · {(decision.confidence * 100).toFixed(0)}%</span>
            </div>
          ))}
        </div>}
        <div className="mt-4 flex gap-2">
          <button 
            onClick={() => agent.status === 'idle' ? startAgent(agent.id) : stopAgent(agent.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 ${agent.status === 'idle' ? 'bg-green/20 border border-green/50 text-green hover:bg-green/30' : 'bg-yellow/20 border border-yellow/50 text-yellow hover:bg-yellow/30'}`}
          >
            {agent.status === 'idle' ? <Play size={12}/> : <Square size={12}/>}
            {agent.status === 'idle' ? 'START' : 'STOP'}
          </button>
          {agent.status !== 'idle' && <span className="px-2 py-1.5 rounded-lg bg-purple/20 border border-purple/50 text-purple text-xs font-mono">AUTO</span>}
        </div>
      </div>
    </article>
  );
}

export default function AgentHQClient() {
  const { agents, error: agentsError, startAllAgents, stopAllAgents, startAgent, stopAgent } = useAgents();
  const { decisions, error: decisionsError } = useDecisions();
  const activeRoles = agents.filter((agent) => agent.status !== 'idle').length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Analysis Roles</h1>
          <p className="mt-1 text-hive-textDim">Backend role registry and recorded recommendations</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">REST POLLING</span>
          <button 
            onClick={startAllAgents} 
            disabled={activeRoles === agents.length}
            className="px-4 py-2 rounded-lg bg-green/20 border border-green/50 text-green text-sm font-mono hover:bg-green/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <Play size={14}/> START ALL
          </button>
          <button 
            onClick={stopAllAgents} 
            disabled={activeRoles === 0}
            className="px-4 py-2 rounded-lg bg-red/20 border border-red/50 text-red text-sm font-mono hover:bg-red/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <Square size={14}/> STOP ALL
          </button>
        </div>
      </header>

      <div className="glass rounded-2xl border border-hive-border/50 p-5">
        <div className="flex flex-wrap gap-8">
          <div><p className="text-xs text-hive-textDim">Registered roles</p><b className="text-2xl font-mono text-hive-text">{agents.length}</b></div>
          <div><p className="text-xs text-hive-textDim">Non-idle status reported</p><b className="text-2xl font-mono text-hive-text">{activeRoles}</b></div>
          <div><p className="text-xs text-hive-textDim">Recorded decisions</p><b className="text-2xl font-mono text-hive-text">{decisions.length}</b></div>
        </div>
        <p className="mt-4 text-xs text-hive-textDim">This backend exposes a rule-based analysis registry. It is not currently connected to the separate OpenBot agent runtime; no live process activity is inferred here.</p>
      </div>

      {(agentsError || decisionsError) && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{agentsError || decisionsError}</div>}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {agents.map((agent) => <RoleCard key={agent.id} agent={agent} decisions={decisions} startAgent={startAgent} stopAgent={stopAgent} />)}
      </div>
      {!agents.length && !agentsError && <p className="text-center text-hive-textDim py-12">No analysis roles have been returned by the backend.</p>}
    </div>
  );
}