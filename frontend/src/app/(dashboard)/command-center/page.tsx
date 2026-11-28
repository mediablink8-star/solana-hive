'use client';

import React from 'react';
import Link from 'next/link';
import { Activity, Bot, BriefcaseBusiness, Coins, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { clsx } from 'clsx';
import { useTokens, useAgents, useDecisions, usePortfolio, useAnalysisCycle } from '@/hooks/useApi';
import { useDataStore } from '@/store';
import type { AgentDecision, Token } from '@/types';

const fmt = (n: number, digits = 2) => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
const compact = (n?: number) => n == null ? '—' : new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const ago = (v?: string) => {
  if (!v) return 'Not reported';
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  return seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` : seconds < 86400 ? `${Math.floor(seconds / 3600)}h ago` : `${Math.floor(seconds / 86400)}d ago`;
};

function Metric({ label, value, note, icon: Icon, tone = 'cyan' }: {
  label: string; value: string; note: string; icon: React.ComponentType<{ className?: string }>; tone?: 'cyan' | 'green' | 'violet' | 'amber';
}) {
  const palette = {
    cyan: 'text-cyan border-cyan/20 bg-cyan/10',
    green: 'text-emerald-300 border-emerald-300/20 bg-emerald-300/10',
    violet: 'text-violet-300 border-violet-300/20 bg-violet-300/10',
    amber: 'text-amber-200 border-amber-200/20 bg-amber-200/10',
  };
  return <div className="rounded-2xl border border-white/[0.07] bg-[#0b1220] p-4 transition hover:border-cyan/25">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-slate-500">{label}</p><p className="mt-2 truncate font-mono text-2xl font-semibold text-slate-100">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></div>
      <div className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', palette[tone])}><Icon className="h-[18px] w-[18px]" /></div>
    </div>
  </div>;
}

function Decision({ item, token }: { item: AgentDecision; token?: Token }) {
  const actionTone = item.recommendation === 'BUY' ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : item.recommendation === 'REJECT' ? 'border-rose-400/20 bg-rose-400/10 text-rose-300' : 'border-amber-300/20 bg-amber-300/10 text-amber-200';
  const confidence = Number(item.confidence);
  const confidencePct = confidence <= 1 ? confidence * 100 : confidence;
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.05] py-3 last:border-0">
    <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-medium text-slate-200">{item.agent}</span><span className={clsx('rounded-md border px-2 py-0.5 text-[9px] font-bold tracking-wider', actionTone)}>{item.recommendation}</span></div><p className="mt-1 truncate text-xs text-slate-500">{token?.symbol || item.mint?.slice(0, 8) || 'Unknown asset'} · {item.findings || 'No details recorded'}</p></div>
    <div className="text-right"><p className="font-mono text-xs text-slate-300">{Number.isFinite(confidencePct) ? `${fmt(confidencePct, 0)}%` : '—'}</p><p className="mt-1 text-[10px] text-slate-600">{ago(item.created_at)}</p></div>
  </div>;
}

export default function CommandCenterPage() {
  const { tokens, loading: tokensLoading, error: tokensError, refetch: refreshTokens, lastUpdate } = useTokens();
  const { agents, loading: agentsLoading, error: agentsError } = useAgents();
  const { decisions, loading: decisionsLoading, error: decisionsError } = useDecisions();
  const { portfolio, loading: portfolioLoading, error: portfolioError, refetch: refreshPortfolio } = usePortfolio();
  const { heartbeat, uptime } = useAnalysisCycle();
  const { wsConnected } = useDataStore();

  const positions = portfolio?.openPositions || [];
  const available = portfolio?.config?.balance;
  const deployed = positions.reduce((sum, p) => sum + (Number(p.sol_invested) || 0), 0);
  const active = agents.filter((a) => a.status !== 'idle').length;
  const topTokens = [...tokens].sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0)).slice(0, 6);
  const errors = [tokensError, agentsError, decisionsError, portfolioError].filter(Boolean);
  const refresh = () => { void refreshTokens(); void refreshPortfolio(); };

  return <div className="mx-auto max-w-[1600px] space-y-6 text-slate-100">
    <section className="relative overflow-hidden rounded-3xl border border-cyan/15 bg-[radial-gradient(ellipse_at_top_right,rgba(0,229,255,.13),transparent_38%),linear-gradient(135deg,#0b1422,#080d17_70%)] p-5 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-cyan/10" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div><div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.22em] text-cyan/80"><span className="h-1.5 w-1.5 rounded-full bg-cyan shadow-[0_0_12px_rgba(0,229,255,.9)]" /> Autonomous trading operations</div><h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Command Center</h1><p className="mt-2 max-w-2xl text-sm text-slate-400">Market discovery, agent operations and paper portfolio oversight in one place.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2"><span className={clsx('h-2 w-2 rounded-full', wsConnected ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.8)]' : 'bg-rose-400')} /><span className={clsx('text-[10px] font-bold tracking-wider', wsConnected ? 'text-emerald-300' : 'text-rose-300')}>{wsConnected ? 'STREAM CONNECTED' : 'STREAM OFFLINE'}</span></div>
          <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-[10px] font-bold tracking-wider text-amber-200">PAPER TRADING</span>
          <button onClick={refresh} className="flex items-center gap-2 rounded-full border border-cyan/20 bg-cyan/10 px-3 py-2 text-xs font-semibold text-cyan transition hover:bg-cyan/15"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        </div>
      </div>
    </section>

    {errors.length > 0 && <div className="rounded-xl border border-amber-300/20 bg-amber-300/[.06] px-4 py-3 text-xs text-amber-100/80">Backend data is partially unavailable. Only values received from the API are displayed; demo figures are never substituted.</div>}

    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Metric label="Available balance" value={available == null ? '—' : `${fmt(available, 4)} SOL`} note="Paper portfolio cash" icon={Wallet} />
      <Metric label="Capital deployed" value={`${fmt(deployed, 4)} SOL`} note="Open position cost basis" icon={Coins} tone="violet" />
      <Metric label="Open positions" value={portfolioLoading ? '…' : String(positions.length)} note="Currently held paper positions" icon={BriefcaseBusiness} tone="amber" />
      <Metric label="Tracked tokens" value={tokensLoading ? '…' : String(tokens.length)} note="Backend scanner records" icon={Activity} tone="green" />
      <Metric label="Active agents" value={agentsLoading ? '…' : `${active} / ${agents.length}`} note="Non-idle backend states" icon={Bot} />
    </section>

    <section className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,.85fr)]">
      <div className="space-y-5">
        <div className="overflow-hidden rounded-2xl border border-white/[.07] bg-[#0a111d]">
          <div className="flex items-center justify-between border-b border-white/[.06] px-5 py-4"><div><h2 className="text-sm font-semibold">Agent operations</h2><p className="mt-1 text-[11px] text-slate-500">Status reported by the backend</p></div><Link href="/agent-hq" className="text-[11px] font-semibold text-cyan hover:text-white">View agents ↗</Link></div>
          {agentsLoading && agents.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">Connecting to agent registry…</div> : agents.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">No agent records received.</div> :
            <div className="grid grid-cols-1 gap-px bg-white/[.05] sm:grid-cols-2">{agents.map((agent) => { const busy = agent.status !== 'idle'; return <div key={agent.id} className="bg-[#0a111d] p-4 transition hover:bg-[#0e1928]"><div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className={clsx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border', busy ? 'border-cyan/20 bg-cyan/10 text-cyan' : 'border-white/[.07] bg-white/[.03] text-slate-500')}><Bot className="h-4 w-4" /></div><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-200">{agent.name}</p><p className="truncate text-[10px] text-slate-500">{agent.role}</p></div></div><span className={clsx('shrink-0 rounded-full border px-2 py-1 text-[9px] font-bold uppercase tracking-wider', busy ? 'border-cyan/20 bg-cyan/10 text-cyan' : 'border-white/[.07] bg-white/[.03] text-slate-500')}>{agent.status}</span></div><p className="mt-3 truncate text-[10px] text-slate-500">{agent.currentTask || 'No active task reported'}</p></div>; })}</div>}
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[.07] bg-[#0a111d]">
          <div className="flex items-center justify-between border-b border-white/[.06] px-5 py-4"><div><h2 className="text-sm font-semibold">Decision feed</h2><p className="mt-1 text-[11px] text-slate-500">Latest recommendations stored by the backend</p></div><span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-[10px] text-slate-400">{decisions.length} records</span></div>
          <div className="px-5">{decisionsLoading && decisions.length === 0 ? <div className="py-8 text-center text-sm text-slate-500">Loading decision history…</div> : decisions.length ? decisions.slice(0, 7).map((item) => <Decision key={item.id} item={item} token={tokens.find((t) => t.mint === item.mint)} />) : <div className="py-8 text-center text-sm text-slate-500">No decisions have been recorded yet.</div>}</div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[.07] bg-[#0a111d]">
          <div className="flex items-center justify-between border-b border-white/[.06] px-5 py-4"><div><h2 className="text-sm font-semibold">Market watch</h2><p className="mt-1 text-[11px] text-slate-500">Highest 24h volume among tracked assets</p></div><Link href="/token-scanner" className="text-[11px] font-semibold text-cyan hover:text-white">Open scanner ↗</Link></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-left"><thead className="bg-white/[.02] text-[9px] uppercase tracking-[.16em] text-slate-600"><tr><th className="px-5 py-3">Asset</th><th className="px-3 py-3 text-right">Price</th><th className="px-3 py-3 text-right">24h</th><th className="px-5 py-3 text-right">Liquidity</th></tr></thead><tbody>{topTokens.map((token) => <tr key={token.mint} className="border-t border-white/[.045] text-xs hover:bg-white/[.02]"><td className="px-5 py-3"><p className="font-semibold text-slate-200">{token.symbol}</p><p className="mt-0.5 text-[10px] text-slate-600">{token.name}</p></td><td className="px-3 py-3 text-right font-mono text-slate-300">${fmt(token.price, token.price < .01 ? 8 : 4)}</td><td className={clsx('px-3 py-3 text-right font-mono', (token.priceChange24h || 0) >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{token.priceChange24h == null ? '—' : `${token.priceChange24h > 0 ? '+' : ''}${fmt(token.priceChange24h)}%`}</td><td className="px-5 py-3 text-right font-mono text-slate-400">${compact(token.liquidity)}</td></tr>)}{!tokensLoading && topTokens.length === 0 && <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-500">No market data received yet.</td></tr>}</tbody></table></div>
        </div>
      </div>

      <aside className="space-y-5">
        <div className="rounded-2xl border border-cyan/15 bg-[linear-gradient(145deg,rgba(0,229,255,.07),rgba(10,17,29,.95)_48%)] p-5">
          <div className="flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan/70">Paper portfolio</p><h2 className="mt-1 text-sm font-semibold">Capital allocation</h2></div><Wallet className="h-5 w-5 text-cyan" /></div>
          <div className="mt-6 flex items-end justify-between gap-3"><div><p className="text-[10px] text-slate-500">Available</p><p className="mt-1 font-mono text-2xl font-semibold text-white">{available == null ? '—' : fmt(available, 4)} <span className="text-xs text-slate-500">SOL</span></p></div><div className="text-right"><p className="text-[10px] text-slate-500">Deployed</p><p className="mt-1 font-mono text-lg text-slate-300">{fmt(deployed, 4)} SOL</p></div></div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-black/40"><div className="h-full rounded-full bg-gradient-to-r from-cyan to-violet-400" style={{ width: available != null && available + deployed > 0 ? `${Math.min(100, deployed / (available + deployed) * 100)}%` : '0%' }} /></div>
          <div className="mt-2 flex justify-between text-[10px] text-slate-500"><span>Capital deployed</span><span>{available != null && available + deployed > 0 ? `${fmt(deployed / (available + deployed) * 100, 1)}%` : '—'}</span></div>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/[.07] pt-4"><div><p className="text-[10px] text-slate-500">Position limit</p><p className="mt-1 font-mono text-sm text-slate-200">{portfolio?.config?.max_positions ?? '—'}</p></div><div><p className="text-[10px] text-slate-500">Max allocation</p><p className="mt-1 font-mono text-sm text-slate-200">{portfolio?.config?.max_alloc == null ? '—' : `${fmt(portfolio.config.max_alloc * 100, 1)}%`}</p></div></div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[.07] bg-[#0a111d]"><div className="flex items-center justify-between border-b border-white/[.06] px-5 py-4"><div><h2 className="text-sm font-semibold">Open positions</h2><p className="mt-1 text-[11px] text-slate-500">Current paper exposure</p></div><Link href="/open-positions" className="text-[11px] font-semibold text-cyan hover:text-white">View all ↗</Link></div><div className="p-4">{positions.slice(0, 5).map((p) => <div key={p.id} className="flex items-center justify-between gap-3 border-b border-white/[.05] py-3 first:pt-0 last:border-0 last:pb-0"><div className="flex min-w-0 items-center gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[.07] bg-white/[.03] text-[10px] font-bold text-slate-300">{(p.symbol || '??').slice(0, 3)}</div><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-200">{p.symbol || p.mint.slice(0, 8)}</p><p className="mt-1 text-[10px] text-slate-500">{fmt(p.sol_invested, 4)} SOL cost</p></div></div><div className="text-right"><p className={clsx('font-mono text-xs', (p.unrealized_pnl_pct || 0) >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{p.unrealized_pnl_pct == null ? '—' : `${p.unrealized_pnl_pct > 0 ? '+' : ''}${fmt(p.unrealized_pnl_pct)}%`}</p><p className="mt-1 text-[10px] text-slate-600">Price change</p></div></div>)}{positions.length === 0 && <p className="py-5 text-center text-xs text-slate-500">No open positions reported.</p>}</div></div>

        <div className="rounded-2xl border border-white/[.07] bg-[#0a111d] p-5"><div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-300" /><h2 className="text-sm font-semibold">System telemetry</h2></div><div className="mt-4 space-y-3"><div className="flex items-center justify-between"><span className="text-xs text-slate-500">WebSocket</span><span className={clsx('text-[10px] font-bold tracking-wider', wsConnected ? 'text-emerald-300' : 'text-rose-300')}>{wsConnected ? 'CONNECTED' : 'DISCONNECTED'}</span></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">Last heartbeat</span><span className="font-mono text-[10px] text-slate-300">{ago(heartbeat?.lastHeartbeat || undefined)}</span></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">Backend uptime</span><span className="font-mono text-[10px] text-slate-300">{uptime ? `${Math.floor(uptime.uptimeMs / 86400000)}d ${Math.floor((uptime.uptimeMs % 86400000) / 3600000)}h` : 'Unavailable'}</span></div><div className="flex items-center justify-between"><span className="text-xs text-slate-500">Last data refresh</span><span className="font-mono text-[10px] text-slate-300">{lastUpdate ? new Date(lastUpdate).toLocaleTimeString() : 'Not received'}</span></div></div></div>
      </aside>
    </section>
  </div>;
}
