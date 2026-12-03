'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useDataStore, useUIStore } from '@/store';
import type { Agent, Token } from '@/types';
import TokenChartModal from '@/components/Market/TokenChartModal';

const NAV = [
  { id: 'command-center', label: 'Command Center', group: 'OPERATIONS', icon: '⌘' },
  { id: 'hive-network', label: 'Hive Network', group: 'OPERATIONS', icon: '⌘' },
  { id: 'agent-hq', label: 'Agent HQ', group: 'OPERATIONS', icon: '◈' },
  { id: 'live-chat', label: 'Team Comms', group: 'OPERATIONS', icon: '⌁' },
  { id: 'token-scanner', label: 'Token Scanner', group: 'MARKETS', icon: '⌕' },
  { id: 'token-intelligence', label: 'Token Intelligence', group: 'MARKETS', icon: '◉' },
  { id: 'open-positions', label: 'Open Positions', group: 'TRADING', icon: '▤' },
  { id: 'trading-desk', label: 'Trading Desk', group: 'TRADING', icon: '▥' },
  { id: 'trade-history', label: 'Trade History', group: 'TRADING', icon: '↗' },
  { id: 'portfolio-analytics', label: 'Portfolio', group: 'TRADING', icon: '▥' },
  { id: 'risk-management', label: 'Risk Controls', group: 'TRADING', icon: '⛨' },
  { id: 'wallet', label: 'Wallet', group: 'SYSTEM', icon: '◫' },
  { id: 'strategy-lab', label: 'Strategy Lab', group: 'SYSTEM', icon: '⌬' },
  { id: 'system-logs', label: 'System Logs', group: 'SYSTEM', icon: '▣' },
  { id: 'validation-progress', label: 'Validation', group: 'SYSTEM', icon: '✓' },
  { id: 'settings', label: 'Settings', group: 'SYSTEM', icon: '⚙' },
];

function CrawlingSpider({ agent, variant = 'one', style }: { agent: Agent; variant?: 'one' | 'two' | 'three'; style?: React.CSSProperties }) {
  return (
    <div className={`hive-crawler crawler-${variant} crawler-state-${agent.status}`} title={`${agent.name} · ${agent.status}`} aria-label={`${agent.name}, ${agent.status}`} style={style}>
      <span className="crawler-leg leg-1" /><span className="crawler-leg leg-2" />
      <span className="crawler-leg leg-3" /><span className="crawler-leg leg-4" />
      <span className="crawler-leg leg-5" /><span className="crawler-leg leg-6" />
      <span className="crawler-leg leg-7" /><span className="crawler-leg leg-8" />
      <span className="crawler-trail" /><span className="crawler-body"><i className="crawler-core" /><i className="crawler-shell-line" /></span><span className="crawler-head" />
      <span className="crawler-eye eye-left" /><span className="crawler-eye eye-right" /><span className="crawler-tag">{agent.name.toUpperCase()} · {agent.status.toUpperCase()}</span>
    </div>
  );
}

function MarketTicker({ onSelect }: { onSelect: (token: Token) => void }) {
  const tokens = useDataStore((state) => state.tokens);
  const items = [...tokens]
    .filter((token) => token.mint)
    .sort((a, b) => Date.parse(b.first_seen_at || b.detected_at || b.updated_at || '') - Date.parse(a.first_seen_at || a.detected_at || a.updated_at || ''))
    .slice(0, 40);
  const formatUsd = (value?: number | null) => typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value < 0.000001 ? `${value.toExponential(2)}` : `${value.toLocaleString(undefined, { maximumFractionDigits: value < 0.01 ? 8 : 2 })}`
    : '—';
  const renderToken = (token: typeof items[number], copy: number) => {
    const detectedAt = token.detected_at ? Date.parse(token.detected_at) : NaN;
    const isNew = Number.isFinite(detectedAt) && Date.now() - detectedAt < 10 * 60 * 1000;
    return (
      <button type="button" className="hive-ticker-item" key={`${token.mint}-${copy}`} title={`${token.name || token.symbol} · Open live chart`} aria-label={`Open live chart for ${token.symbol || token.mint}`} onClick={() => onSelect(token)}>
        {isNew && <em className="ticker-new">NEW</em>}
        <strong>{token.symbol || token.mint.slice(0, 6)}</strong>
        <span className="ticker-price">{formatUsd(token.price)}</span>
        <span className="ticker-meta">LIQ {formatUsd(token.liquidity)}</span>
        <span className="ticker-meta">VOL {formatUsd(token.volume24h)}</span>
        <span className="ticker-pair">{token.dexId || token.source || 'SOLANA'}</span>
        {token.detected_at && <time className="ticker-time">{new Date(token.detected_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>}
      </button>
    );
  };
  return (
    <div className="hive-ticker" aria-label="Live newly detected Solana pairs">
      <div className="hive-ticker-label">
        <span className={`hive-live-dot ${items.length ? "" : "is-waiting"}`} />
        NEW PAIRS
        <span className="hive-ticker-mode">{items.length} TRACKED</span>
      </div>
      <div className="hive-ticker-viewport">
        {items.length ? (
          <div className="hive-ticker-marquee">
            <div className="hive-ticker-group">{items.map((token) => renderToken(token, 0))}</div>
            <div className="hive-ticker-group" aria-hidden="true">{items.map((token) => renderToken(token, 1))}</div>
          </div>
        ) : <span className="hive-ticker-empty">Waiting for real scanner pair discoveries…</span>}
      </div>
      <span className="hive-network-tag">SOLANA · MAINNET-BETA</span>
    </div>
  );
}

function TerminalDock() {
  const [open, setOpen] = useState(true);
  const agents = useDataStore((state) => state.agents);
  const decisions = useDataStore((state) => state.decisions);
  const tokens = useDataStore((state) => state.tokens);
  const latest = decisions.slice(0, 4);
  const active = agents.filter((agent) => agent.status !== 'idle').length;

  return (
    <section className={`hive-terminal-dock ${open ? 'terminal-open' : 'terminal-closed'}`} aria-label="Hive live terminal">
      <button className="hive-terminal-head" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="terminal-prompt">⌁_</span>
        <span className="terminal-title">HIVE TERMINAL</span>
        <span className={`terminal-status ${tokens.length ? "has-data" : "is-waiting"}`}><i /> API POLLING</span>
        <span className="terminal-toggle">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="hive-terminal-content">
          <div className="terminal-line"><b>HIVE://</b> runtime monitor initialized</div>
          <div className="terminal-line"><b>DATA</b> {tokens.length} market assets · {agents.length} registered agents · {active} active</div>
          {latest.length ? latest.map((decision) => (
            <div className="terminal-line" key={decision.id}>
              <time>{new Date(decision.created_at).toLocaleTimeString()}</time>
              <b className={decision.recommendation === 'BUY' ? 'terminal-buy' : decision.recommendation === 'REJECT' ? 'terminal-reject' : 'terminal-muted'}>{decision.recommendation}</b>
              <span>{decision.agent}</span>
              <span>{decision.mint.slice(0, 8)}…</span>
              <span>{Math.round(decision.confidence * 100)}% conf.</span>
            </div>
          )) : <div className="terminal-line terminal-muted">Awaiting first recorded agent decision…</div>}
          <div className="terminal-cursor-line"><span>root@hive:~$</span><i /></div>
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
  const sidebarOpen = useUIStore((state) => state.sidebarOpen);
  const setSidebarOpen = useUIStore((state) => state.setSidebarOpen);
  const groups = ['OPERATIONS', 'MARKETS', 'TRADING', 'SYSTEM'];
  const toggleMobileNav = () => {
    const next = !mobileNav;
    setMobileNav(next);
    if (next) setSidebarOpen(true);
  };

  return (
    <div className="hive-app-shell">
      <div className="hive-ambient-grid" aria-hidden="true" />
      <div className="hive-crawler-layer" aria-label="Registered agents moving through the interface">
        {agents.slice(0, 8).map((agent, index) => (
          <CrawlingSpider key={agent.id} agent={agent} variant={(["one", "two", "three"] as const)[index % 3]} style={{ animationDelay: `${index * -5}s` }} />
        ))}
      </div>
      <aside className={`hive-sidebar ${sidebarOpen ? '' : 'sidebar-collapsed'} ${mobileNav ? 'mobile-open' : ''}`}>
        <Link href="/command-center" className="hive-brand" onClick={() => setMobileNav(false)}>
          <span className="hive-brand-mark"><span>H</span><i /></span>
          <span className="hive-brand-copy"><b>SOLANA <em>HIVE</em></b><small>AUTONOMOUS TRADING INTELLIGENCE</small></span>
        </Link>
        <div className="hive-sidebar-status">
          <span className={`hive-live-dot ${tokens.length ? "" : "is-waiting"}`} />
          <span>MARKET DATA</span>
          <strong>{tokens.length ? "RECEIVING" : "WAITING"}</strong>
        </div>
        <nav className="hive-nav" aria-label="Primary navigation">
          {groups.map((group) => (
            <div className="hive-nav-group" key={group}>
              <div className="hive-nav-label">{group}</div>
              {NAV.filter((item) => item.group === group).map((item) => {
                const active = pathname === `/${item.id}` || (item.id === 'command-center' && pathname === '/');
                return (
                  <Link key={item.id} href={`/${item.id}`} onClick={() => setMobileNav(false)} className={`hive-nav-link ${active ? 'active' : ''}`}>
                    <span className="hive-nav-icon">{item.icon}</span><span>{item.label}</span>{active && <i className="hive-nav-active" />}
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
            <button className="hive-mobile-menu" onClick={toggleMobileNav} aria-label="Toggle navigation">☰</button>
            <button className="hive-sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Collapse navigation">{sidebarOpen ? '‹' : '›'}</button>
            <div><span className="hive-eyebrow">AUTONOMOUS SOLANA OPERATIONS</span><h1>{NAV.find((item) => pathname === `/${item.id}`)?.label || 'Command Center'}</h1></div>
          </div>
          <div className="hive-topbar-right">
            <div className="hive-top-stat"><span>AGENTS</span><b>{agents.length.toString().padStart(2, '0')}</b></div>
            <div className="hive-top-stat"><span>MARKET FEED</span><b className={tokens.length ? "feed-receiving" : "feed-waiting"}>{tokens.length ? "RECEIVING" : "WAITING"}</b></div>
            <div className="hive-top-stat"><span>PAPER BALANCE</span><b>{portfolioConfig ? `${portfolioConfig.balance.toFixed(3)} SOL` : '—'}</b></div>
            <button className={`hive-connect-button ${connected ? 'is-connected' : ''}`} onClick={() => connected ? undefined : setVisible(true)}>{connected ? '● WALLET CONNECTED' : '＋ CONNECT WALLET'}</button>
          </div>
        </header>
        <MarketTicker onSelect={setSelectedMarketToken} />
        <div className="hive-page-content">{children}</div>
        <footer className="hive-footer"><span>◈ SOLANA HIVE</span><span>INDEPENDENT AGENTS · SHARED INTELLIGENCE · PAPER MODE</span><span>MAINNET DATA / NO LIVE EXECUTION</span></footer>
      </main>
      <TerminalDock />
      <TokenChartModal token={selectedMarketToken} onClose={closeMarketChart} />
    </div>
  );
}
