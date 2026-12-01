'use client';

import React, { useEffect, useState } from 'react';
import { useTokens } from '@/hooks/useApi';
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

function usd(value?: number) {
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

function RugCheckTab({ token }: { token: Token }) {
  const audit = token.audit;
  if (!audit) return <div className="p-10 text-center text-hive-textDim">The market provider did not return audit fields for this token. No safety pass is inferred.</div>;
  const authority = (value: boolean | undefined) => value === undefined
    ? <span className="text-hive-textDim">Not supplied</span>
    : value
      ? <span className="text-green">Disabled</span>
      : <span className="text-red">Enabled</span>;
  return <div className="space-y-4">
    <div className="rounded-xl border border-yellow/30 bg-yellow/5 p-4 text-sm text-hive-textDim">Provider audit signals only. This is not a complete smart-contract audit or a guarantee against rugs.</div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Mint authority" value={authority(audit.mintAuthorityDisabled)} />
      <Field label="Freeze authority" value={authority(audit.freezeAuthorityDisabled)} />
      <Field label="Top holders concentration" value={typeof audit.topHoldersPercentage === 'number' ? `${audit.topHoldersPercentage.toFixed(2)}%` : 'Not supplied'} />
      <Field label="Developer balance" value={typeof audit.devBalancePercentage === 'number' ? `${audit.devBalancePercentage.toFixed(4)}%` : 'Not supplied'} />
      <Field label="Developer mints" value={audit.devMints ?? 'Not supplied'} />
      <Field label="Developer migrations" value={audit.devMigrations ?? 'Not supplied'} />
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
    <div className="space-y-6">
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
              {activeTab === 'rug-check' && <RugCheckTab token={selectedToken} />}
              {activeTab === 'holders' && <HoldersTab token={selectedToken} />}
              {activeTab === 'transactions' && <TransactionsTab token={selectedToken} />}
            </div>
          </> : <div className="p-16 text-center text-hive-textDim">{tokens.length ? 'No named tokens in the current scanner response.' : 'Waiting for fresh market data from the scanner.'}</div>}
        </section>
      </div>
    </div>
  );
}
