'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import TokenChartModal from '@/components/Market/TokenChartModal';
import { api } from '@/lib/api';
import { useDataStore } from '@/store';
import type { Position, Token } from '@/types';

const usd = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(value) || value <= 0) return '—';
  return value < 0.000001
    ? `$${value.toExponential(3)}`
    : `$${value.toLocaleString(undefined, { minimumFractionDigits: value < 1 ? 4 : 2, maximumFractionDigits: value < 1 ? 8 : 2 })}`;
};
const compactUsd = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(value) || value < 0) return '—';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return usd(value);
};
const sol = (value: number | null | undefined) => value == null || !Number.isFinite(value)
  ? '—'
  : `${value > 0 ? '+' : ''}${value.toFixed(4)} SOL`;
const shortMint = (mint: string) => `${mint.slice(0, 5)}…${mint.slice(-5)}`;
const fresh = (stamp?: string) => {
  if (!stamp) return false;
  const age = Date.now() - Date.parse(stamp);
  return Number.isFinite(age) && age >= -60_000 && age < 120_000;
};

function tokenForPosition(position: Position, tokens: Token[]): Token {
  return tokens.find((token) => token.mint === position.mint) ?? {
    mint: position.mint,
    symbol: position.symbol || 'UNKNOWN',
    name: position.symbol || 'Unknown token',
    price: 0,
    liquidity: null,
    updated_at: '',
  };
}

export default function TradingDeskClient() {
  const tokens = useDataStore((state) => state.tokens);
  const positions = useDataStore((state) => state.positions);
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const decisions = useDataStore((state) => state.decisions);
  const [selectedToken, setSelectedToken] = useState<Token | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const openPositions = useMemo(() => positions.filter((position) => position.status === 'open'), [positions]);
  const pricedPositions = openPositions.filter((position) =>
    position.mark_status === 'available' && position.current_price != null && position.unrealized_pnl != null,
  );
  const totalPnl = pricedPositions.reduce((sum, position) => sum + (position.unrealized_pnl || 0), 0);
  const totalInvested = openPositions.reduce((sum, position) => sum + (position.sol_invested || 0), 0);
  const latestDecisionByMint = useMemo(() => {
    const map = new Map<string, (typeof decisions)[number]>();
    for (const decision of decisions) {
      if (!map.has(decision.mint)) map.set(decision.mint, decision);
    }
    return map;
  }, [decisions]);
  const sortedTokens = useMemo(() => [...tokens].sort((a, b) => {
    const aVolume = a.volume24h ?? -1;
    const bVolume = b.volume24h ?? -1;
    return bVolume - aVolume || (b.liquidity ?? 0) - (a.liquidity ?? 0);
  }), [tokens]);
  const marketUpdatedAt = tokens.reduce<string | null>((latest, token) => {
    if (!token.updated_at || !Number.isFinite(Date.parse(token.updated_at))) return latest;
    return !latest || Date.parse(token.updated_at) > Date.parse(latest) ? token.updated_at : latest;
  }, null);
  const updateAge = marketUpdatedAt == null ? null : Math.max(0, Math.floor((Date.now() - Date.parse(marketUpdatedAt)) / 1000));
  const refresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const [nextTokens, nextPortfolio] = await Promise.all([api.getTokens(), api.getPortfolio()]);
      const store = useDataStore.getState();
      store.setTokens(nextTokens);
      store.setPortfolio(nextPortfolio);
      store.setPositions(nextPortfolio.openPositions);
      store.setPortfolioConfig(nextPortfolio.config);
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : 'Refresh failed');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="trading-desk hive-trading-desk-page">
      <section className="td-hero">
        <div>
          <div className="td-eyebrow"><span /> SOLANA HIVE / PAPER MARKETS</div>
          <h2>TRADING <em>DESK</em></h2>
          <p>Live market marks, open paper positions, and token charts in one workspace.</p>
          <div className="td-hero-tags">
            <span><ShieldCheck size={12} /> PAPER EXECUTION ONLY</span>
            <span className={updateAge != null && updateAge < 45 ? 'is-live' : ''}><Activity size={12} /> {updateAge != null ? `MARKET DATA ${updateAge < 45 ? 'FRESH' : 'POLLING'}` : 'WAITING FOR MARKET DATA'}</span>
          </div>
        </div>
        <button type="button" className="td-refresh" onClick={() => void refresh()} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh prices'}</button>
      </section>

      {refreshError && <div className="td-alert" role="status">Could not refresh market data: {refreshError}</div>}

      <section className="td-summary" aria-label="Paper portfolio and market summary">
        <div><small>OPEN PAPER POSITIONS</small><strong>{openPositions.length}</strong><span>Current positions</span></div>
        <div><small>MARKED POSITIONS</small><strong>{pricedPositions.length}<i> / {openPositions.length}</i></strong><span>{openPositions.length - pricedPositions.length} awaiting fresh marks</span></div>
        <div><small>UNREALIZED P&amp;L</small><strong className={totalPnl >= 0 ? 'td-positive' : 'td-negative'}>{pricedPositions.length ? sol(totalPnl) : '—'}</strong><span>{pricedPositions.length === openPositions.length ? 'All positions have marks' : 'Based on available marks'}</span></div>
        <div><small>CAPITAL DEPLOYED</small><strong>{totalInvested.toFixed(3)} SOL</strong><span>{portfolioConfig ? `Paper balance ${portfolioConfig.balance.toFixed(3)} SOL` : 'Paper portfolio'}</span></div>
      </section>

      <div className="td-columns">
        <section className="td-panel td-market-panel">
          <header className="td-panel-head"><div><BarChart3 size={15} /><h3>Market watch</h3></div><span>{tokens.length} tracked assets</span></header>
          {sortedTokens.length ? (
            <div className="td-table-scroll"><table className="td-table">
              <thead><tr><th>Token</th><th>Price (USD)</th><th>24h</th><th>Liquidity</th><th>24h volume</th><th>Hive view</th><th aria-label="Open chart" /></tr></thead>
              <tbody>{sortedTokens.map((token) => {
                const decision = latestDecisionByMint.get(token.mint);
                const positive = (token.priceChange24h ?? 0) >= 0;
                return <tr key={token.mint}>
                  <td><button type="button" className="td-token-button" onClick={() => setSelectedToken(token)} aria-label={`Open ${token.symbol || token.name} chart`}>
                    <span className="td-token-icon">{(token.symbol || '?').slice(0, 1)}</span><span className="td-token-label"><b>{token.symbol || 'UNKNOWN'}</b><small>{token.name || shortMint(token.mint)}</small></span>
                  </button></td>
                  <td className="td-number"><span className="td-price-cell" aria-label={`${usd(token.price)}, market mark ${fresh(token.updated_at) ? 'fresh' : 'stale'}`}><i className={fresh(token.updated_at) ? 'td-fresh-dot is-fresh' : 'td-fresh-dot'} aria-hidden="true" />{usd(token.price)}</span></td>
                  <td className={token.priceChange24h == null ? 'td-muted td-number' : `${positive ? 'td-positive' : 'td-negative'} td-number`}>{token.priceChange24h == null ? '—' : `${positive ? '+' : ''}${token.priceChange24h.toFixed(2)}%`}</td>
                  <td className="td-number">{compactUsd(token.liquidity)}</td>
                  <td className="td-number">{compactUsd(token.volume24h)}</td>
                  <td>{decision ? <span className={`td-signal td-${decision.recommendation.toLowerCase()}`}>{decision.recommendation}</span> : <span className="td-muted">No decision</span>}</td>
                  <td><button type="button" className="td-chart-button" onClick={() => setSelectedToken(token)} aria-label={`View ${token.symbol || token.name} chart`}><ExternalLink size={13} /></button></td>
                </tr>;
              })}</tbody>
            </table></div>
          ) : <div className="td-empty">No market tokens are available from the scanner yet.</div>}
          <footer className="td-panel-foot"><span>Prices supplied by the backend market scanner</span><span>{marketUpdatedAt ? `Updated ${new Date(marketUpdatedAt).toLocaleTimeString()}` : 'No price timestamp yet'}</span></footer>
        </section>

        <section className="td-panel td-positions-panel">
          <header className="td-panel-head"><div><ArrowUpRight size={15} /><h3>Open paper trades</h3></div><Link href="/open-positions">All positions <ExternalLink size={12} /></Link></header>
          {openPositions.length ? <div className="td-position-list">{openPositions.map((position) => {
            const token = tokenForPosition(position, tokens);
            const isMarked = position.mark_status === 'available' && position.current_price != null && position.unrealized_pnl != null;
            const isUp = (position.unrealized_pnl ?? 0) >= 0;
            return <button type="button" className="td-position" key={position.id} onClick={() => setSelectedToken(token)}>
              <span className="td-token-icon">{(token.symbol || '?').slice(0, 1)}</span>
              <span className="td-position-main"><b>{token.symbol || shortMint(position.mint)}</b><small>Entry {position.entry_price.toFixed(7)} SOL · Mark {position.current_price == null ? '—' : `${position.current_price.toFixed(7)} SOL`} · Size {position.sol_invested.toFixed(3)} SOL</small></span>
              <span className="td-position-right"><b className={isMarked ? (isUp ? 'td-positive' : 'td-negative') : 'td-muted'}>{isMarked ? sol(position.unrealized_pnl) : 'Awaiting mark'}</b><small>{isMarked ? `${isUp ? '+' : ''}${position.unrealized_pnl_pct?.toFixed(2)}%` : 'Price unavailable'}</small></span>
              <ArrowDownRight className="td-position-arrow" size={14} />
            </button>;
          })}</div> : <div className="td-empty"><span>No open paper trades</span><small>Positions will appear here after an approved paper execution.</small></div>}
          <footer className="td-panel-foot"><span>Current USD prices are in Market watch</span><span>{openPositions.length - pricedPositions.length} unpriced</span></footer>
        </section>
      </div>

      <section className="td-panel td-decisions-panel">
        <header className="td-panel-head"><div><Activity size={15} /><h3>Latest Hive decisions</h3></div><span>Recorded backend output</span></header>
        {decisions.length ? <div className="td-decision-list">{decisions.slice(0, 5).map((decision) => {
          const token = tokens.find((item) => item.mint === decision.mint);
          return <button type="button" key={decision.id} className="td-decision" onClick={() => token && setSelectedToken(token)} disabled={!token}>
            <span className={`td-signal td-${decision.recommendation.toLowerCase()}`}>{decision.recommendation}</span><b>{decision.agent}</b><span>{token?.symbol || shortMint(decision.mint)}</span><small>{decision.findings || 'No findings attached'}</small><time>{new Date(decision.created_at).toLocaleTimeString()}</time>
          </button>;
        })}</div> : <div className="td-empty">No recorded agent decisions yet.</div>}
      </section>
      <p className="td-safety">Paper trading only · Values are displayed from backend market and portfolio data. This screen does not submit orders.</p>
      <TokenChartModal token={selectedToken} onClose={() => setSelectedToken(null)} />
    </div>
  );
}
