'use client';

import React, { useEffect, useState } from 'react';
import { useTokens } from '@/hooks/useApi';
import { api, type RugCheckSecurityReport } from '@/lib/api';
import { clsx } from 'clsx';
import type { Token } from '@/types';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'technical', label: 'Technical' },
  { id: 'social', label: 'Social' },
  { id: 'rug-check', label: 'Rug Check' },
  { id: 'holders', label: 'Holders' },
  { id: 'transactions', label: 'Transactions' },
] as const;

type TabId = typeof TABS[number]['id'];

function usd(value?: number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value > 0 && value < 0.000001) return `$${value.toExponential(2)}`;
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: value < 0.01 ? 8 : 2 })}`;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-xl bg-hive-bg/40 border border-hive-border/30 p-4">
    <p className="text-xs font-mono uppercase tracking-wider text-hive-textDim">{label}</p>
    <div className="mt-2 text-lg font-mono text-hive-text">{value}</div>
  </div>;
}

function TokenSelector({ tokens, selectedMint, onSelect }: { tokens: Token[]; selectedMint: string | null; onSelect: (mint: string) => void }) {
  return <div className="glass rounded-xl border border-hive-border/50 p-4">
    <div className="flex items-center justify-between mb-3"><h3 className="font-semibold text-hive-text">Fresh Market Tokens</h3><span className="text-xs font-mono text-hive-textDim">{tokens.length}</span></div>
    <div className="max-h-[70vh] overflow-y-auto space-y-2">
      {tokens.map((token) => <button key={token.mint} onClick={() => onSelect(token.mint)} className={clsx(
        'w-full flex items-center gap-3 p-3 rounded-lg text-left border transition-all',
        selectedMint === token.mint ? 'bg-cyan/10 border-cyan/30' : 'border-hive-border/40 hover:bg-hive-bgCardHover/50'
      )}>
        <span className="w-9 h-9 rounded-lg bg-cyan/10 flex items-center justify-center font-bold text-cyan">{token.symbol?.slice(0,1) || '?'}</span>
        <span className="min-w-0 flex-1"><b className="block truncate text-sm text-hive-text">{token.symbol || 'Unknown'}</b><small className="block truncate text-xs text-hive-textDim">{token.name || token.mint}</small></span>
        <span className="text-right"><b className="block font-mono text-xs text-hive-text">{usd(token.price)}</b><small className="text-xs text-hive-textDim">{token.priceChange24h === undefined ? '—' : `${token.priceChange24h >= 0 ? '+' : ''}${token.priceChange24h.toFixed(2)}%`}</small></span>
      </button>)}
      {!tokens.length && <p className="py-8 text-center text-sm text-hive-textDim">No named tokens returned by the latest scanner response.</p>}
    </div>
  </div>;
}

function OverviewTab({ token }: { token: Token }) {
  return <div className="space-y-5">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      <Field label="Price (USD)" value={usd(token.price)} />
      <Field label="Liquidity" value={usd(token.liquidity)} />
      <Field label="24h volume" value={usd(token.volume24h)} />
      <Field label="24h change" value={typeof token.priceChange24h === 'number' ? `${token.priceChange24h >= 0 ? '+' : ''}${token.priceChange24h.toFixed(2)}%` : '—'} />
      <Field label="Market cap" value={usd(token.marketCap)} />
      <Field label="FDV" value={usd(token.fdv)} />
      <Field label="Organic score" value={typeof token.organicScore === 'number' ? `${token.organicScore.toFixed(1)} / 100` : 'Not supplied'} />
      <Field label="Provider verification" value={token.isVerified === undefined ? 'Not supplied' : token.isVerified ? 'Verified' : 'Not verified'} />
    </div>
    <div className="glass rounded-xl border border-hive-border/50 p-5">
      <h3 className="font-semibold text-hive-text mb-3">Asset identity</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <div><p className="text-xs text-hive-textDim">Name</p><p className="text-hive-text">{token.name || 'Not supplied'}</p></div>
        <div><p className="text-xs text-hive-textDim">Symbol</p><p className="text-hive-text">{token.symbol || 'Not supplied'}</p></div>
        <div><p className="text-xs text-hive-textDim">Mint address</p><p className="font-mono text-xs break-all text-hive-text">{token.mint}</p></div>
        <div><p className="text-xs text-hive-textDim">Market source</p><p className="text-hive-text">{token.source || token.dexId || 'Not supplied'}</p></div>
        <div><p className="text-xs text-hive-textDim">Price in SOL</p><p className="font-mono text-hive-text">{typeof token.priceSol === 'number' ? token.priceSol.toPrecision(7) : 'Not supplied'}</p></div>
        <div><p className="text-xs text-hive-textDim">Updated</p><p className="font-mono text-hive-text">{new Date(token.updated_at).toLocaleString()}</p></div>
      </div>
    </div>
  </div>;
}

function RugCheckTab({ token, onRefresh }: { token: Token; onRefresh: () => Promise<void> }) {
  const [report, setReport] = useState<RugCheckSecurityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReport(null);
    setError(null);
  }, [token.mint]);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.getTokenSecurity(token.mint);
      setReport(result.security);
      await onRefresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'RugCheck report request failed');
    } finally {
      setLoading(false);
    }
  };

  const authority = (value: boolean | null | undefined) => value === null || value === undefined
    ? <span className="text-hive-textDim">Not supplied</span>
    : value
      ? <span className="text-green">Disabled</span>
      : <span className="text-red">Enabled</span>;
  const scoreColor = report?.normalizedScore == null ? 'text-hive-textDim'
    : report.normalizedScore >= 70 ? 'text-red'
      : report.normalizedScore >= 40 ? 'text-yellow' : 'text-green';
  const reportAvailable = report?.status === 'ok' || report?.status === 'stale';

  return <div className="space-y-4">
    <div className="rounded-xl border border-yellow/30 bg-yellow/5 p-4 text-sm text-hive-textDim">
      Automated on-chain risk signals are evidence, not a guarantee of safety. Reports may be cached or incomplete.
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hive-border/40 p-4">
      <div>
        <p className="text-sm font-semibold text-hive-text">Independent RugCheck report</p>
        <p className="text-xs text-hive-textDim mt-1">Fetches the mint report once, then caches it for 10 minutes.</p>
      </div>
      <button onClick={() => void loadReport()} disabled={loading} className="px-4 py-2 rounded-lg border border-cyan/30 bg-cyan/10 text-cyan text-sm disabled:opacity-50">
        {loading ? 'Checking on-chain data…' : reportAvailable ? 'Refresh RugCheck report' : 'Fetch RugCheck report'}
      </button>
    </div>
    {error && <div className="rounded-xl border border-red/30 p-3 text-sm text-red">{error}</div>}
    {report?.status === 'unavailable' && <div className="rounded-xl border border-yellow/30 p-4 text-sm text-yellow">RugCheck is currently unavailable: {report.error || 'No report returned'}. Missing data is not treated as a safety pass.</div>}
    {reportAvailable && <>
      {report?.status === 'stale' && <div className="rounded-xl border border-yellow/30 p-3 text-sm text-yellow">Showing the last successful report. Refresh failed: {report.lastError || 'provider unavailable'}.</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <Field label="Normalized risk score · higher is worse" value={<span className={scoreColor}>{report?.normalizedScore != null ? report.normalizedScore + ' / 100' : 'Not supplied'}</span>} />
        <Field label="Raw risk score" value={report?.rawScore ?? 'Not supplied'} />
        <Field label="Token program" value={report?.tokenProgram || 'Not supplied'} />
        <Field label="Mint authority" value={authority(report?.mintAuthorityDisabled)} />
        <Field label="Freeze authority" value={authority(report?.freezeAuthorityDisabled)} />
        <Field label="Top 10 reported accounts" value={report?.topHoldersPercentage != null ? report.topHoldersPercentage.toFixed(2) + '%' : 'Not supplied'} />
        <Field label="Holder count" value={report?.holderCount ?? 'Not supplied'} />
        <Field label="Total market liquidity" value={report?.liquidityUsd != null ? usd(report.liquidityUsd) : 'Not supplied'} />
        <Field label="Active insider accounts" value={report?.insiderNetworksDetected ?? 'Not supplied'} />
        <Field label="Mutable metadata" value={report?.tokenMetaMutable === null || report?.tokenMetaMutable === undefined ? 'Not supplied' : report.tokenMetaMutable ? <span className="text-yellow">Mutable</span> : <span className="text-green">Immutable</span>} />
        <Field label="Creator token history" value={report?.creatorTokenCount ?? 'Not supplied'} />
        <Field label="Report checked" value={report?.checkedAt ? new Date(report.checkedAt).toLocaleString() : 'Not supplied'} />
      </div>
      {!!report?.tokenExtensions?.length && <div className="rounded-xl border border-yellow/30 p-4">
        <p className="text-xs uppercase tracking-wider text-yellow font-mono">Token extensions · manual review required</p>
        <p className="mt-2 text-sm text-hive-text">{report.tokenExtensions.join(', ')}</p>
      </div>}
      {!!report?.markets?.length && <div className="rounded-xl border border-hive-border/40 p-4">
        <p className="text-sm font-semibold text-hive-text mb-3">Reported markets and LP locks</p>
        <div className="space-y-2">{report.markets.map((market, index) => <div key={index} className="flex justify-between gap-3 text-sm">
          <span className="text-hive-textDim">{market.marketType || 'Market'}</span>
          <span className="font-mono text-hive-text">{market.lpLockedPct != null ? market.lpLockedPct.toFixed(2) + '% locked' : 'Lock data unavailable'}</span>
        </div>)}</div>
      </div>}
      <div className="rounded-xl border border-hive-border/40 p-4">
        <p className="text-sm font-semibold text-hive-text mb-3">Detected risks</p>
        {report?.risks?.length ? <div className="space-y-3">{report.risks.map((risk, index) => <div key={index} className="border-b border-hive-border/30 pb-3 last:border-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm text-hive-text">{risk.name}</b><span className={risk.level === 'danger' ? 'text-xs text-red uppercase' : risk.level === 'warn' ? 'text-xs text-yellow uppercase' : 'text-xs text-hive-textDim uppercase'}>{risk.level}</span></div>
          {risk.description && <p className="text-xs text-hive-textDim mt-1">{risk.description}</p>}
        </div>)}</div> : <p className="text-sm text-hive-textDim">No risk items were supplied in this report.</p>}
      </div>
    </>}
    <div className="rounded-xl border border-hive-border/40 p-4">
      <p className="text-sm font-semibold text-hive-text mb-3">Market-provider audit fields</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Mint authority" value={authority(token.audit?.mintAuthorityDisabled)} />
        <Field label="Freeze authority" value={authority(token.audit?.freezeAuthorityDisabled)} />
        <Field label="Top holders concentration" value={typeof token.audit?.topHoldersPercentage === 'number' ? token.audit.topHoldersPercentage.toFixed(2) + '%' : 'Not supplied'} />
        <Field label="Developer balance" value={typeof token.audit?.devBalancePercentage === 'number' ? token.audit.devBalancePercentage.toFixed(4) + '%' : 'Not supplied'} />
      </div>
    </div>
  </div>;
}
function HoldersTab({ token }: { token: Token }) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <Field label="Reported holder count" value={token.holderCount ?? token.holders ?? 'Not supplied'} />
    <Field label="Top holders concentration" value={typeof token.audit?.topHoldersPercentage === 'number' ? `${token.audit.topHoldersPercentage.toFixed(2)}%` : 'Not supplied'} />
    <div className="sm:col-span-2 rounded-xl border border-hive-border/40 p-4 text-sm text-hive-textDim">A full holder distribution and wallet-by-wallet breakdown are not provided by the current feed.</div>
  </div>;
}

function TransactionsTab({ token }: { token: Token }) {
  const buys = token.txns24h?.buys;
  const sells = token.txns24h?.sells;
  const total = (buys || 0) + (sells || 0);
  return <div className="space-y-4">
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Field label="24h buys" value={buys ?? 'Not supplied'} />
      <Field label="24h sells" value={sells ?? 'Not supplied'} />
      <Field label="Buy / sell ratio" value={typeof buys === 'number' && typeof sells === 'number' && sells > 0 ? (buys / sells).toFixed(3) : '—'} />
    </div>
    <div className="rounded-xl border border-hive-border/40 p-4">
      <div className="flex items-center justify-between text-sm"><span className="text-green">Buys</span><b className="font-mono">{buys ?? '—'}</b></div>
      <div className="mt-2 h-3 rounded-full bg-red/30 overflow-hidden">
        <div className="h-full bg-green" style={{ width: total > 0 ? `${((buys || 0) / total) * 100}%` : '0%' }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-sm"><span className="text-red">Sells</span><b className="font-mono">{sells ?? '—'}</b></div>
    </div>
    <Field label="24h volume" value={usd(token.volume24h)} />
  </div>;
}

function PlaceholderTab({ title, description }: { title: string; description: string }) {
  return <div className="p-12 text-center text-hive-textDim"><p className="text-lg text-hive-text">{title}</p><p className="mt-2 text-sm">{description}</p></div>;
}

export default function TokenIntelligencePage() {
  const { tokens, error, lastUpdate, refetch } = useTokens();
  const [selectedMint, setSelectedMint] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const namedTokens = tokens.filter((token) => token.symbol && token.symbol !== 'UNKNOWN' && token.name !== 'Unknown Token');
  const selectedToken = namedTokens.find((token) => token.mint === selectedMint) || namedTokens[0] || null;

  useEffect(() => {
    if (!selectedMint && namedTokens.length) setSelectedMint(namedTokens[0].mint);
    else if (selectedMint && !namedTokens.some((token) => token.mint === selectedMint) && namedTokens.length) setSelectedMint(namedTokens[0].mint);
  }, [namedTokens, selectedMint]);

  return (
    <div className="hive-token-intelligence-page space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl">Token Intelligence</h1>
          <p className="mt-1 text-hive-textDim">Provider-supplied market, audit, holder and transaction fields</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-3 py-2 rounded-full glass border border-hive-border/50 text-xs font-mono text-cyan">REST POLLING · {tokens.length} TOKENS</span>
          <button onClick={() => void refetch()} className="px-3 py-2 rounded-lg border border-hive-border/50 text-sm text-hive-text">Refresh</button>
        </div>
      </header>

      {error && <div className="rounded-xl border border-red/30 p-4 text-sm text-red">{error}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <aside className="lg:col-span-1"><TokenSelector tokens={namedTokens} selectedMint={selectedToken?.mint || null} onSelect={setSelectedMint} /></aside>
        <section className="lg:col-span-3 glass rounded-xl border border-hive-border/50 overflow-hidden">
          {selectedToken ? <>
            <div className="p-5 border-b border-hive-border/50 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-semibold text-hive-text">{selectedToken.name} <span className="text-hive-textDim">({selectedToken.symbol})</span></h2><p className="text-xs text-hive-textDim font-mono mt-1">{selectedToken.mint}</p></div>
              <div className="text-right"><p className="text-lg font-mono text-cyan">{usd(selectedToken.price)}</p><p className="text-xs text-hive-textDim">{lastUpdate ? new Date(lastUpdate).toLocaleTimeString() : new Date(selectedToken.updated_at).toLocaleTimeString()}</p></div>
            </div>
            <nav className="px-4 py-3 border-b border-hive-border/50 flex flex-wrap gap-2">
              {TABS.map((tab) => <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={clsx(
                'px-3 py-2 rounded-lg text-sm transition-all border',
                activeTab === tab.id ? 'bg-cyan/10 text-cyan border-cyan/30' : 'text-hive-textDim border-transparent hover:bg-hive-bgCardHover/50'
              )}>{tab.label}</button>)}
            </nav>
            <div className="p-5">
              {activeTab === 'overview' && <OverviewTab token={selectedToken} />}
              {activeTab === 'technical' && <PlaceholderTab title="Technical history unavailable" description="The current market feed provides point-in-time prices, not OHLC candles or indicator history." />}
              {activeTab === 'social' && <PlaceholderTab title="Social provider not connected" description="No social sentiment, mention volume, or influencer metrics are being invented." />}
              {activeTab === 'rug-check' && <RugCheckTab token={selectedToken} onRefresh={refetch} />}
              {activeTab === 'holders' && <HoldersTab token={selectedToken} />}
              {activeTab === 'transactions' && <TransactionsTab token={selectedToken} />}
            </div>
          </> : <div className="p-16 text-center text-hive-textDim">{tokens.length ? 'No named tokens in the current scanner response.' : 'Waiting for fresh market data from the scanner.'}</div>}
        </section>
      </div>
    </div>
  );
}
