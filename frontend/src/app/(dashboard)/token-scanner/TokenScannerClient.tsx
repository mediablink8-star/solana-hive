'use client';

import React, { useState, useMemo } from 'react';
import { useTokens, useWebSocket, usePortfolio, useAnalysisCycle } from '@/hooks/useApi';
import { clsx } from 'clsx';
import type { Token } from '@/types';
import { 
  GlassPanel, 
  GlassCard, 
  MetricCard, 
  GlowRing,
  StatusBadge 
} from '@/components/UI';
import { AlertCircle, CheckCircle, Loader2 } from 'lucide-react';

export default function TokenScannerClient() {
  const { tokens, refetch, error: tokensError, lastUpdate } = useTokens();
  const { wsConnected, connectionMode, lastHeartbeat } = useWebSocket();
  const { paperTrade } = usePortfolio();
  const { runAnalysis } = useAnalysisCycle();
  const [search, setSearch] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: keyof Token; direction: 'asc' | 'desc' } | null>(null);
  const [selectedToken, setSelectedToken] = useState<Token | null>(null);
  const [showUnknown, setShowUnknown] = useState(false);
  const [paperTradeState, setPaperTradeState] = useState<{ loading: boolean; error?: string; success?: boolean }>({ loading: false });
  const [screeningState, setScreeningState] = useState<{ loading: boolean; error?: string; success?: boolean }>({ loading: false });
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  const copyMintAddress = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(selectedToken?.mint || '');
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  const filteredTokens = useMemo(() => {
    let result = tokens;
    
    if (!showUnknown) {
      result = result.filter(t => t.symbol && t.symbol !== 'UNKNOWN' && t.name && t.name !== 'Unknown Token');
    }

    if (search) {
      const searchLower = search.toLowerCase();
      result = result.filter(t => 
        t.symbol?.toLowerCase().includes(searchLower) ||
        t.mint.toLowerCase().includes(searchLower) ||
        t.name?.toLowerCase().includes(searchLower)
      );
    }

    if (sortConfig) {
      result = [...result].sort((a, b) => {
        const aVal = a[sortConfig.key];
        const bVal = b[sortConfig.key];
        if (aVal === undefined || bVal === undefined) return 0;
        if (typeof aVal === 'string' && typeof bVal === 'string') {
          return sortConfig.direction === 'asc' 
            ? aVal.localeCompare(bVal) 
            : bVal.localeCompare(aVal);
        }
        if (typeof aVal === 'number' && typeof bVal === 'number') {
          return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
        }
        return 0;
      });
    }

    return result;
  }, [tokens, search, sortConfig, showUnknown]);

  const handleSort = (key: keyof Token) => {
    setSortConfig(prev => ({
      key,
      direction: prev?.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  const formatNumber = (num: number | undefined) => {
    if (num === undefined || num === null) return '—';
    if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
    if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(2) + 'K';
    return num.toLocaleString();
  };

  const getLiquidityColor = (liquidity: number) => {
    if (liquidity >= 1e6) return 'text-green';
    if (liquidity >= 1e5) return 'text-yellow';
    if (liquidity >= 1e4) return 'text-orange';
    return 'text-red';
  };

  const getLiquidityBadge = (liquidity: number) => {
    if (liquidity >= 1e6) return { label: 'HIGH', color: 'green' as const };
    if (liquidity >= 1e5) return { label: 'MED', color: 'yellow' as const };
    if (liquidity >= 1e4) return { label: 'LOW', color: 'orange' as const };
    return { label: 'VERY LOW', color: 'red' as const };
  };

  const handlePaperTrade = async () => {
    if (!selectedToken || paperTradeState.loading || selectedToken.marketDataStatus === 'awaiting_market_data' || selectedToken.liquidity == null || !(Number(selectedToken.priceSol) > 0)) return;
    if (!window.confirm(`Open a 0.1 SOL paper position in ${selectedToken.symbol || 'this token'}? This records a simulated entry only; no real wallet or on-chain transaction is involved.`)) return;
    
    setPaperTradeState({ loading: true, error: undefined, success: undefined });
    
    try {
      const result = await paperTrade(selectedToken.mint, 0.1); // Default 0.1 SOL
      if (result?.ok) {
        setPaperTradeState({ loading: false, success: true });
        setTimeout(() => setPaperTradeState({ loading: false, success: undefined }), 3000);
        setSelectedToken(null); // Close modal on success
      } else {
        setPaperTradeState({ loading: false, error: 'Trade failed' });
      }
    } catch (error) {
      setPaperTradeState({ loading: false, error: error instanceof Error ? error.message : 'Trade failed' });
    }
  };

  const handleRunScreening = async () => {
    if (!selectedToken || screeningState.loading || selectedToken.marketDataStatus === 'awaiting_market_data' || selectedToken.liquidity == null || !(Number(selectedToken.priceSol) > 0)) return;
    setScreeningState({ loading: true });
    try {
      await runAnalysis(selectedToken.mint);
      setScreeningState({ loading: false, success: true });
      window.setTimeout(() => setScreeningState({ loading: false }), 3000);
    } catch (error) {
      setScreeningState({ loading: false, error: error instanceof Error ? error.message : 'Screening failed' });
    }
  };

  const stats = useMemo(() => ({
    total: tokens.length,
    highLiquidity: tokens.filter(t => (t.liquidity || 0) >= 100000).length,
    avgLiquidity: tokens.length > 0 ? tokens.reduce((sum, t) => sum + (t.liquidity || 0), 0) / tokens.length : 0,
    unknownCount: tokens.filter(t => !t.symbol || t.symbol === 'UNKNOWN').length,
  }), [tokens]);

  return (
    <div className="hive-token-scanner-page space-y-6 animate-fade-in-up">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 stagger-children">
        <div>
          <h1 className="text-gradient-cyan font-display font-bold text-3xl lg:text-4xl tracking-tight">Token Scanner</h1>
          <p className="text-hive-textDim mt-1 text-lg">Live Solana token discovery and market data</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <GlassPanel variant="subtle" glow={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} className="px-4 py-2 flex items-center gap-2">
            <GlowRing size={12} color={connectionMode === 'websocket' ? 'green' : connectionMode === 'polling' ? 'yellow' : 'red'} intensity={connectionMode === 'polling' ? 2 : 1} />
            <span className={clsx('text-xs font-mono', connectionMode === 'websocket' ? 'text-green' : connectionMode === 'polling' ? 'text-yellow' : 'text-red')}>
              {connectionMode.toUpperCase()}
            </span>
          </GlassPanel>
          <button
            onClick={refetch}
            className="glass px-4 py-2 rounded-xl border border-hive-border/50 hover:border-cyan/30 hover:border-glow-cyan transition-all duration-300 flex items-center gap-2 text-sm font-medium"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M23 4v6h-6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M1 20v-6h6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Scan Now
          </button>
        </div>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <MetricCard
          label="Total Discovered"
          value={stats.total}
          change={stats.unknownCount > 0 ? `${stats.unknownCount} unknown` : 'All identified'}
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.5" /></svg>}
          glow="cyan"
        />
        <MetricCard
          label="High Liquidity (100k+)"
          value={stats.highLiquidity}
          change={`${((stats.highLiquidity / (stats.total || 1)) * 100).toFixed(1)}% of total`}
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          glow="green"
        />
        <MetricCard
          label="Avg Liquidity"
          value={`$${formatNumber(stats.avgLiquidity)}`}
          change="Mean across all tokens"
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M18 20V10M12 20V4M6 20v-6" strokeWidth="1.5" strokeLinecap="round" /></svg>}
          glow="purple"
        />
        <MetricCard
          label="Last Scan"
          value={lastUpdate ? new Date(lastUpdate).toLocaleTimeString() : '—'}
          change="Auto-refresh: 30s"
          trend="neutral"
          icon={<svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.5" /><path d="M12 6v6l4 2" strokeWidth="1.5" strokeLinecap="round" /></svg>}
          glow="gold"
        />
      </div>

      {/* Error Banner */}
      {tokensError && (
        <GlassPanel variant="strong" glow="red" scanlines className="p-4 border-red/30">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-red/20 flex items-center justify-center">
                <svg className="w-5 h-5 text-red" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" strokeWidth="1.5" />
                  <path d="M12 8v4M12 16h.01" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <p className="font-medium text-red">Scanner Error</p>
                <p className="text-hive-textDim text-sm">{tokensError}</p>
              </div>
            </div>
            <button
              onClick={refetch}
              className="glass px-4 py-2 rounded-lg border border-hive-border/50 hover:border-red/50 text-sm font-medium"
            >
              Retry
            </button>
          </div>
        </GlassPanel>
      )}

      {/* Search & Filters */}
      <GlassPanel variant="strong" glow="cyan" scanlines className="p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-hive-textDim" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8" strokeWidth="1.5" />
              <path d="M21 21l-4.35-4.35" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by symbol, name, or mint address..."
              className="w-full glass rounded-xl px-10 py-3 text-hive-text placeholder-hive-textDim border border-hive-border/50 focus:outline-none focus:border-cyan/50 focus:border-glow-cyan bg-transparent"
            />
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showUnknown}
                onChange={(e) => setShowUnknown(e.target.checked)}
                className="w-4 h-4 rounded border-hive-border/50 bg-hive-bg text-cyan focus:ring-cyan/50 accent-cyan"
              />
              <span className="text-hive-textDim text-xs font-mono uppercase tracking-wider">Show UNKNOWN</span>
            </label>
            <div className="flex items-center gap-2">
              <label className="text-hive-textDim text-xs font-mono uppercase tracking-wider">Sort:</label>
              <select
                value={sortConfig ? `${sortConfig.key}-${sortConfig.direction}` : ''}
                onChange={(e) => {
                  const [key, direction] = e.target.value.split('-');
                  if (key) setSortConfig({ key: key as keyof Token, direction: direction as 'asc' | 'desc' });
                  else setSortConfig(null);
                }}
                className="glass rounded-xl px-3 py-2 text-sm text-hive-text border border-hive-border/50 focus:outline-none focus:border-cyan/50 bg-transparent"
              >
                <option value="">Default</option>
                <option value="symbol-asc">Symbol A-Z</option>
                <option value="symbol-desc">Symbol Z-A</option>
                <option value="price-asc">Price Low-High</option>
                <option value="price-desc">Price High-Low</option>
                <option value="liquidity-asc">Liquidity Low-High</option>
                <option value="liquidity-desc">Liquidity High-Low</option>
                <option value="volume24h-asc">Volume Low-High</option>
                <option value="volume24h-desc">Volume High-Low</option>
                <option value="priceChange24h-asc">24h Change Low-High</option>
                <option value="priceChange24h-desc">24h Change High-Low</option>
                <option value="updated_at-asc">Oldest First</option>
                <option value="updated_at-desc">Newest First</option>
              </select>
            </div>
          </div>
        </div>
      </GlassPanel>

      {/* Token Table */}
      <GlassPanel variant="strong" glow="cyan" scanlines className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-hive-border/50 bg-hive-bg/50">
                <th className="px-5 py-3 text-left text-hive-textDim text-xs font-mono uppercase tracking-wider">Token</th>
                <th className="px-5 py-3 text-center text-hive-textDim text-xs font-mono uppercase tracking-wider cursor-pointer hover:text-cyan transition-colors"
                    onClick={() => handleSort('price')}>
                  Price
                  {sortConfig?.key === 'price' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}
                </th>
                <th className="px-5 py-3 text-center text-hive-textDim text-xs font-mono uppercase tracking-wider cursor-pointer hover:text-cyan transition-colors"
                    onClick={() => handleSort('liquidity')}>
                  Liquidity
                  {sortConfig?.key === 'liquidity' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}
                </th>
                <th className="px-5 py-3 text-center text-hive-textDim text-xs font-mono uppercase tracking-wider cursor-pointer hover:text-cyan transition-colors"
                    onClick={() => handleSort('volume24h')}>
                  24h Volume
                  {sortConfig?.key === 'volume24h' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}
                </th>
                <th className="px-5 py-3 text-center text-hive-textDim text-xs font-mono uppercase tracking-wider cursor-pointer hover:text-cyan transition-colors"
                    onClick={() => handleSort('priceChange24h')}>
                  24h Change
                  {sortConfig?.key === 'priceChange24h' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}
                </th>
                <th className="px-5 py-3 text-left text-hive-textDim text-xs font-mono uppercase tracking-wider">Mint</th>
                <th className="px-5 py-3 text-center text-hive-textDim text-xs font-mono uppercase tracking-wider cursor-pointer hover:text-cyan transition-colors"
                    onClick={() => handleSort('updated_at')}>
                  Updated
                  {sortConfig?.key === 'updated_at' && (sortConfig.direction === 'asc' ? ' ▲' : ' ▼')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hive-border/30">
              {filteredTokens.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-hive-textDim">
                    {tokens.length === 0 ? (
                      <>
                        <GlowRing size={64} color="cyan" intensity={0.5} className="mx-auto mb-4" />
                        <p className="text-lg">No tokens discovered yet</p>
                        <p className="text-xs mt-1">Scanner runs every 30 seconds</p>
                        {tokensError && (
                          <p className="text-red text-xs mt-2">Error: {tokensError}</p>
                        )}
                      </>
                    ) : (
                      <>
                        <GlowRing size={64} color="purple" intensity={0.5} className="mx-auto mb-4" />
                        <p className="text-lg">No tokens match your search</p>
                        <p className="text-xs mt-1">Try adjusting your filters</p>
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                filteredTokens.map((token) => {
                  const hasMarketData = token.marketDataStatus !== 'awaiting_market_data' && token.liquidity !== null && token.liquidity !== undefined && token.price > 0;
                  const liqBadge = hasMarketData ? getLiquidityBadge(token.liquidity as number) : null;
                  return (
                    <tr 
                      key={token.mint}
                      className="hover:bg-hive-bgCardHover/50 transition-colors cursor-pointer stagger-children"
                      onClick={() => setSelectedToken(token)}
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-green/20 to-cyan/20 flex items-center justify-center relative">
                            <GlowRing size={32} color="green" intensity={0.3} className="absolute" />
                            <span className="text-xs font-bold text-green relative z-10">{token.symbol?.charAt(0) || '$'}</span>
                          </div>
                          <div>
                            <p className="font-medium text-hive-text truncate max-w-[150px]">{token.symbol || 'Unknown'}</p>
                            <p className="text-hive-textDim text-xs truncate max-w-[150px]">{token.name || 'Unknown Token'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-center font-mono text-hive-text tabular-nums text-gradient-cyan">
                        ${token.price?.toFixed(6) || '0'}
                      </td>
                      <td className="px-5 py-4 text-center font-mono tabular-nums">
                        <div className="flex items-center justify-center gap-2">
                          <span className={clsx(hasMarketData ? getLiquidityColor(token.liquidity as number) : 'text-yellow')}>
                            {hasMarketData ? `${formatNumber(token.liquidity as number)}` : 'Awaiting data'}
                          </span>
                          <StatusBadge status={liqBadge?.label || 'PENDING'} variant={liqBadge?.color || 'yellow'} size="sm" />
                        </div>
                      </td>
                      <td className="px-5 py-4 text-center font-mono text-hive-textDim tabular-nums">
                        ${formatNumber(token.volume24h)}
                      </td>
                      <td className="px-5 py-4 text-center font-mono tabular-nums">
                        <span className={clsx(
                          token.priceChange24h !== undefined && token.priceChange24h > 0 ? 'text-green' :
                          token.priceChange24h !== undefined && token.priceChange24h < 0 ? 'text-red' : 'text-hive-text'
                        )}>
                          {token.priceChange24h !== undefined ? (token.priceChange24h > 0 ? '+' : '') + token.priceChange24h.toFixed(2) + '%' : '—'}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-mono text-hive-textDim text-xs truncate max-w-[120px]">
                        {token.mint.slice(0, 12)}...
                      </td>
                      <td className="px-5 py-4 text-center font-mono text-hive-textDim text-xs">
                        {new Date(token.updated_at).toLocaleTimeString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        
        {filteredTokens.length > 0 && (
          <div className="px-5 py-3 border-t border-hive-border/50 flex items-center justify-between">
            <span className="text-hive-textDim text-sm font-mono">
              Showing {filteredTokens.length} of {tokens.length} tokens
            </span>
            <span className="text-hive-textDim text-xs flex items-center gap-2">
              <GlowRing size={8} color="cyan" intensity={1} />
              Auto-refresh: 30s
            </span>
          </div>
        )}
      </GlassPanel>

      {/* Token Detail Modal */}
      {selectedToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
             onClick={() => setSelectedToken(null)}
             role="dialog"
             aria-modal="true"
             aria-label={`${selectedToken.symbol} details`}>
          <div className="w-full max-w-2xl glass-strong border border-cyan/30 rounded-2xl overflow-hidden animate-slide-in"
               onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-hive-border/50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-green/20 to-cyan/20 flex items-center justify-center relative">
                  <GlowRing size={48} color="green" intensity={0.3} className="absolute" />
                  <span className="text-xl font-bold text-green relative z-10">{selectedToken.symbol?.charAt(0) || '$'}</span>
                </div>
                <div>
                  <h3 className="font-semibold text-hive-text text-lg">{selectedToken.symbol}</h3>
                  <p className="text-hive-textDim text-sm">{selectedToken.name}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedToken(null)}
                className="w-8 h-8 rounded-lg glass flex items-center justify-center text-hive-textMuted hover:text-red transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M18 6L6 18M6 6l12 12" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <GlassCard variant="strong" hoverGlow="cyan" className="p-4">
                  <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Current Price</p>
                  <p className="text-2xl font-bold font-mono text-gradient-cyan">${selectedToken.price?.toFixed(6) || '0'}</p>
                </GlassCard>
                <GlassCard variant="strong" hoverGlow="green" className="p-4">
                  <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">Liquidity</p>
                  <p className="text-2xl font-bold font-mono text-green">{selectedToken.marketDataStatus === 'awaiting_market_data' || selectedToken.liquidity == null ? 'Awaiting data' : `${formatNumber(selectedToken.liquidity)}`}</p>
                </GlassCard>
                <GlassCard variant="strong" hoverGlow="purple" className="p-4">
                  <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">24h Volume</p>
                  <p className="text-2xl font-bold font-mono text-cyan">${formatNumber(selectedToken.volume24h)}</p>
                </GlassCard>
                <GlassCard variant="strong" hoverGlow={selectedToken.priceChange24h !== undefined && selectedToken.priceChange24h > 0 ? 'green' : 'red'} className="p-4">
                  <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-1">24h Change</p>
                  <p className={clsx(
                    'text-2xl font-bold font-mono',
                    selectedToken.priceChange24h !== undefined && selectedToken.priceChange24h > 0 ? 'text-green' :
                    selectedToken.priceChange24h !== undefined && selectedToken.priceChange24h < 0 ? 'text-red' : 'text-hive-text'
                  )}>
                    {selectedToken.priceChange24h !== undefined ? (selectedToken.priceChange24h > 0 ? '+' : '') + selectedToken.priceChange24h.toFixed(2) + '%' : '—'}
                  </p>
                </GlassCard>
              </div>

              <GlassCard variant="strong" hoverGlow="cyan" className="p-4">
                <p className="text-hive-textDim text-xs font-mono uppercase tracking-wider mb-2">Mint Address</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-hive-text text-sm font-mono glass-subtle px-3 py-2 rounded-lg border border-hive-border/50 truncate">
                    {selectedToken.mint}
                  </code>
                  <button type="button" aria-label="Copy mint address" title={copyState === 'copied' ? 'Copied' : 'Copy mint address'} className="w-10 h-10 rounded-lg glass flex items-center justify-center text-hive-textMuted hover:text-cyan transition-colors"
                          onClick={copyMintAddress}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" strokeWidth="1.5" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
                {copyState !== 'idle' && <p role="status" className={`mt-2 text-xs ${copyState === 'copied' ? 'text-green' : 'text-red'}`}>{copyState === 'copied' ? 'Mint address copied.' : 'Could not access clipboard. Copy the address manually.'}</p>}
              </GlassCard>

              <div className="flex gap-3 pt-2">
                <button onClick={handleRunScreening} disabled={screeningState.loading} className="flex-1 glass px-4 py-3 rounded-xl border border-hive-border/50 hover:border-cyan/30 hover:border-glow-cyan transition-all flex items-center justify-center gap-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {screeningState.loading ? 'Screening…' : screeningState.success ? 'Screening queued' : screeningState.error ? 'Retry screening' : 'Run screening'}
                </button>
                <button 
                  onClick={handlePaperTrade}
                  disabled={paperTradeState.loading}
                  className={clsx(
                    'flex-1 px-4 py-3 rounded-xl flex items-center justify-center gap-2 text-hive-bg font-medium transition-all',
                    paperTradeState.loading 
                      ? 'opacity-50 cursor-not-allowed' 
                      : 'bg-gradient-to-r from-cyan to-purple hover:opacity-90',
                    paperTradeState.success && 'bg-gradient-to-r from-green to-emerald',
                    paperTradeState.error && 'bg-gradient-to-r from-red to-orange'
                  )}>
                  {paperTradeState.loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {paperTradeState.success && <CheckCircle className="w-4 h-4" />}
                  {paperTradeState.error && <AlertCircle className="w-4 h-4" />}
                  {!paperTradeState.loading && !paperTradeState.success && !paperTradeState.error && (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M3 5v14a2 2 0 0 0 2 2h16v-4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M3 11h18" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      Paper Trade
                    </>
                  )}
                  {paperTradeState.success && 'Trade Executed!'}
                  {paperTradeState.error && 'Failed'}
                  {paperTradeState.loading && 'Processing...'}
                </button>
              </div>
              <p className="px-1 pt-2 text-[10px] text-hive-textDim">Opens a simulated 0.1 SOL paper position directly through the backend. Use Run screening to dispatch the token to the OpenBot team for analysis.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}