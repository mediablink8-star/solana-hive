'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useDataStore, useUIStore } from '@/store';
import { Activity, Bot, BrainCircuit, Clock3, Cpu, Database, LineChart, Menu, Radar, Settings, ShieldCheck, Wallet } from 'lucide-react';
import type { Token } from '@/types';
import TokenChartModal from '@/components/Market/TokenChartModal';
import { CrawlingSpidersOverlay } from '@/components/Atmosphere/CrawlingSpidersOverlay';
import SystemExperience from '@/components/SystemExperience';

const NAV = [
  { id: 'command-center', label: 'Command Center', group: 'OPERATIONS', icon: Cpu },
  { id: 'hive-network', label: 'Hive Network', group: 'OPERATIONS', icon: Radar },
  { id: 'agent-hq', label: 'Agent HQ', group: 'OPERATIONS', icon: Bot },
  { id: 'live-chat', label: 'Team Comms', group: 'OPERATIONS', icon: Activity },
  { id: 'token-scanner', label: 'Token Scanner', group: 'MARKETS', icon: Radar },
  { id: 'token-intelligence', label: 'Token Intelligence', group: 'MARKETS', icon: BrainCircuit },
  { id: 'trading-desk', label: 'Trading Desk', group: 'TRADING', icon: LineChart },
  { id: 'open-positions', label: 'Open Positions', group: 'TRADING', icon: Wallet },
  { id: 'trade-history', label: 'Trade History', group: 'TRADING', icon: Clock3 },
  { id: 'portfolio-analytics', label: 'Portfolio Analytics', group: 'TRADING', icon: LineChart },
  { id: 'risk-management', label: 'Risk Controls', group: 'TRADING', icon: ShieldCheck },
  { id: 'wallet', label: 'Paper Wallet', group: 'SYSTEM', icon: Wallet },
  { id: 'strategy-lab', label: 'Strategy Lab', group: 'SYSTEM', icon: Cpu },
  { id: 'system-logs', label: 'System Events', group: 'SYSTEM', icon: Database },
  { id: 'validation-progress', label: 'Validation', group: 'SYSTEM', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', group: 'SYSTEM', icon: Settings },
];

function MarketTicker({ onSelect }: { onSelect: (token: Token) => void }) {
  const tokens = useDataStore((state) => state.tokens);
  const items = [...tokens]
    .filter((token) => token.mint)
    .sort((a, b) => Date.parse(b.first_seen_at || b.detected_at || b.updated_at || '') - Date.parse(a.first_seen_at || a.detected_at || a.updated_at || ''))
    .slice(0, 12);
  const formatUsd = (value?: number | null) => typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value < 0.000001 ? `$${value.toExponential(2)}` : `$${value.toLocaleString(undefined, { maximumFractionDigits: value < 0.01 ? 8 : 2 })}`
    : '—';
  const renderToken = (token: typeof items[number]) => {
    const detectedAt = token.detected_at ? Date.parse(token.detected_at) : NaN;
    const isNew = Number.isFinite(detectedAt) && Date.now() - detectedAt < 10 * 60 * 1000;
    return (
      <button type="button" className="hive-ticker-item" key={token.mint} title={`Open chart for ${token.name || token.symbol}`} aria-label={`Open chart for ${token.symbol || token.mint}`} onClick={() => onSelect(token)}>
        {isNew && <em className="ticker-new">NEW</em>}
        <strong>{token.symbol || token.mint.slice(0, 6)}</strong>
        <span className="ticker-price">{formatUsd(token.price)}</span>
        {token.priceChange24h != null && <span className={`ticker-change ${token.priceChange24h >= 0 ? 'positive' : 'negative'}`}>{token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%</span>}
      </button>
    );
  };
  return (
    <div className="hive-ticker" role="region" aria-label="Market price watch">
      <div className="hive-ticker-label">
        <span className={`hive-live-dot ${items.length ? "" : "is-waiting"}`} />
        MARKET WATCH
        <span className="hive-ticker-mode">{tokens.length} ASSETS</span>
      </div>
      <div className="hive-ticker-viewport">
        {items.length ? (
          <div className="hive-ticker-group">{items.map(renderToken)}</div>
        ) : <span className="hive-ticker-empty">Waiting for verified scanner prices</span>}
      </div>
      <span className="hive-network-tag">SOLANA · PAPER MODE</span>
    </div>
  );
}

function TerminalDock() {
  const [open, setOpen] = useState(false);
  const agents = useDataStore((state) => state.agents);
  const decisions = useDataStore((state) => state.decisions);
  const tokens = useDataStore((state) => state.tokens);
  const positions = useDataStore((state) => state.positions);
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const latest = decisions.slice(0, 6);
  const active = agents.filter((agent) => agent.status !== 'idle').length;
  const openPos = positions.filter((p) => p.status === 'open').length;

  return (
    <section className={`hive-terminal-dock ${open ? 'terminal-open' : 'terminal-closed'}`} aria-label="Hive AI trading terminal">
      <button className="hive-terminal-head" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="terminal-prompt">▸_</span>
        <span className="terminal-title">SOLANA-HIVE://AI-TERMINAL</span>
        <span className={`terminal-status ${latest.length ? "has-data" : "is-waiting"}`}>
          <i /> {active}/{agents.length} ACTIVE · {openPos} POS · {portfolioConfig ? `${portfolioConfig.balance.toFixed(3)} SOL` : '—'} · {latest.length ? `${decisions.length} DECISIONS` : 'SCANNING'}
        </span>
        <span className="terminal-toggle">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="hive-terminal-content">
          <div className="terminal-line">
            <b>SYS</b> {tokens.length} live tokens · {active}/{agents.length} agents active · {openPos} open paper positions · balance {portfolioConfig ? `${portfolioConfig.balance.toFixed(4)} SOL` : '—'}
          </div>
          {latest.length ? latest.map((decision) => (
            <div className="terminal-line" key={decision.id}>
              <time>{new Date(decision.created_at).toLocaleTimeString()}</time>
              <b className={decision.recommendation === 'BUY' ? 'terminal-buy' : decision.recommendation === 'REJECT' ? 'terminal-reject' : 'terminal-muted'}>{decision.recommendation}</b>
              <span>{decision.agent}</span>
              <span>{decision.mint.slice(0, 8)}…</span>
              <span>{Math.round(decision.confidence > 1 ? decision.confidence : decision.confidence * 100)}% conf.</span>
            </div>
          )) : <div className="terminal-line terminal-muted">No agent decisions have been recorded yet.</div>}
        </div>
      )}
    </section>
  );
}

export function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileNav, setMobileNav] = useState(false);
  const [selectedMarketToken, setSelectedMarketToken] = useState<Token | null>(null);
  const closeMarketChart = useCallback(() => setSelectedMarketToken(null), []);
  const { connected, publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const agents = useDataStore((state) => state.agents);
  const tokens = useDataStore((state) => state.tokens);
  const positions = useDataStore((state) => state.positions);
  const tokenPriceByMint = new Map(tokens.map((t) => [t.mint, t.priceSol]));
  const openPositionList = positions.filter((p) => p.status === 'open' && p.qty > 0);
  const openMarketValue = openPositionList.reduce((sum, p) => {
    const livePrice = tokenPriceByMint.get(p.mint) ?? p.current_price ?? p.entry_price;
    return sum + p.qty * livePrice;
  }, 0);
  const openCost = openPositionList.reduce((sum, p) => sum + p.sol_invested, 0);
  const liveEquity = portfolioConfig ? portfolioConfig.balance + openMarketValue : null;
  const livePnl = openPositionList.length ? openMarketValue - openCost : null;
  const sidebarOpen = useUIStore((state) => state.sidebarOpen);
  const setSidebarOpen = useUIStore((state) => state.setSidebarOpen);
  const groups = ['OPERATIONS', 'MARKETS', 'TRADING', 'SYSTEM'];
  const openPositions = positions.filter((position) => position.status === 'open').length;
  const pricedTokens = tokens.filter((token) => token.price > 0);
  const freshTokens = pricedTokens.filter((token) => {
    const updatedAt = Date.parse(token.updated_at);
    return Number.isFinite(updatedAt) && Date.now() - updatedAt >= -60_000 && Date.now() - updatedAt < 120_000;
  }).length;
  const marketState = !pricedTokens.length ? 'WAITING' : freshTokens === pricedTokens.length && pricedTokens.length === tokens.length ? 'CURRENT' : 'PARTIAL';
  const toggleMobileNav = () => {
    const next = !mobileNav;
    setMobileNav(next);
    if (next) setSidebarOpen(true);
  };

  React.useEffect(() => {
    if (!mobileNav) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNav(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileNav]);

  return (
    <div className="hive-app-shell">
      <div className="hive-ambient-grid" aria-hidden="true" />
      <CrawlingSpidersOverlay />
      {mobileNav && <button type="button" className="hive-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      <aside className={`hive-sidebar ${sidebarOpen ? '' : 'sidebar-collapsed'} ${mobileNav ? 'mobile-open' : ''}`}>
        <Link href="/command-center" className="hive-brand" onClick={() => setMobileNav(false)}>
          <span className="hive-brand-mark"><span>H</span><i /></span>
          <span className="hive-brand-copy"><b>SOLANA <em>HIVE</em></b><small>AUTONOMOUS TRADING INTELLIGENCE</small></span>
        </Link>
        <div className="hive-sidebar-status">
          <span className={`hive-live-dot ${marketState === 'CURRENT' ? '' : 'is-waiting'}`} />
          <span>MARKET DATA</span>
          <strong>{marketState}</strong>
        </div>
        <nav className="hive-nav" aria-label="Primary navigation">
          {groups.map((group) => (
            <div className="hive-nav-group" key={group}>
              <div className="hive-nav-label">{group}</div>
              {NAV.filter((item) => item.group === group).map((item) => {
                const active = pathname === `/${item.id}` || (item.id === 'command-center' && pathname === '/');
                const Icon = item.icon;
                return (
                  <Link key={item.id} href={`/${item.id}`} onClick={() => setMobileNav(false)} className={`hive-nav-link ${active ? 'active' : ''}`} title={!sidebarOpen ? item.label : undefined} aria-current={active ? 'page' : undefined}>
                    <span className="hive-nav-icon"><Icon size={17} strokeWidth={1.8} aria-hidden="true" /></span><span>{item.label}</span>{active && <i className="hive-nav-active" />}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="hive-sidebar-footer">
          <div className="hive-wallet-mini"><span className="hive-wallet-orb">◈</span><div><b>{connected ? 'WALLET LINKED' : 'WALLET OFFLINE'}</b><small>{connected && publicKey ? `${publicKey.toBase58().slice(0, 5)}…${publicKey.toBase58().slice(-4)}` : 'Connect Phantom'}</small></div><i className={connected ? 'connected' : ''} /></div>
          <div className="hive-paper-mode"><span /> PAPER TRADING ONLY</div>
          <div className="hive-sidebar-version">SOLANA HIVE <span>V2.0</span></div>
        </div>
      </aside>

      <main className={`hive-main ${sidebarOpen ? '' : 'main-expanded'}`}>
        <header className="hive-topbar">
          <div className="hive-topbar-left">
            <button type="button" className="hive-mobile-menu" onClick={toggleMobileNav} aria-label="Open navigation" aria-expanded={mobileNav}><Menu size={19} aria-hidden="true" /></button>
            <button className="hive-sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label={sidebarOpen ? 'Collapse navigation' : 'Expand navigation'} aria-expanded={sidebarOpen}>{sidebarOpen ? '‹' : '›'}</button>
            <div className="hive-workspace-context"><span className="hive-eyebrow">SOLANA HIVE WORKSPACE</span><strong>Market data · paper execution only</strong></div>
          </div>
          <div className="hive-topbar-right">
            <div className="hive-top-stat"><span>AGENTS</span><b>{agents.length.toString().padStart(2, '0')}</b></div>
            <div className="hive-top-stat"><span>OPEN POSITIONS</span><b>{openPositions} / {portfolioConfig?.max_positions ?? '—'}</b></div>
            <div className="hive-top-stat"><span>LIVE EQUITY</span><b>{liveEquity !== null ? `${liveEquity.toFixed(4)} SOL` : '—'}</b></div>
            <div className="hive-top-stat"><span>LIVE PNL</span><b className={livePnl !== null && livePnl > 0 ? 'text-emerald-400' : livePnl !== null && livePnl < 0 ? 'text-rose-400' : ''}>{livePnl !== null ? `${livePnl >= 0 ? '+' : ''}${livePnl.toFixed(5)} SOL` : '—'}</b></div>
            <div className="hive-top-stat"><span>CASH</span><b>{portfolioConfig ? `${portfolioConfig.balance.toFixed(4)} SOL` : '—'}</b></div>
            <button type="button" className={`hive-connect-button ${connected ? 'is-connected' : ''}`} onClick={() => setVisible(true)} disabled={connected} aria-label={connected ? 'Wallet connected' : 'Connect wallet'}>{connected ? 'WALLET CONNECTED' : 'CONNECT WALLET'}</button>
            <SystemExperience />
          </div>
        </header>
        <MarketTicker onSelect={setSelectedMarketToken} />
        <div className="hive-page-content">{children}</div>
        <footer className="hive-footer"><span>◈ SOLANA HIVE</span><span>SOLANA MARKET DATA</span><span>PAPER TRADING ONLY · LIVE EXECUTION DISABLED</span></footer>
      </main>
      <nav className="hive-mobile-tabbar" aria-label="Wallet navigation">
        {[{id:'command-center',label:'Home',glyph:'⌂'},{id:'token-scanner',label:'Explore',glyph:'⌕'},{id:'agent-hq',label:'Agents',glyph:'⌘'},{id:'live-chat',label:'Comms',glyph:'◌'},{id:'wallet',label:'Wallet',glyph:'◈'}].map((item) => {
          const active = pathname === `/${item.id}` || (item.id === 'command-center' && pathname === '/');
          return <Link key={item.id} href={`/${item.id}`} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}><i>{item.glyph}</i><span>{item.label}</span></Link>;
        })}
      </nav>
      <TerminalDock />
      <TokenChartModal token={selectedMarketToken} onClose={closeMarketChart} />
    </div>
  );
}
