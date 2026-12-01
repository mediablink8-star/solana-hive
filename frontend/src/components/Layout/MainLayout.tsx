'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useDataStore, useUIStore } from '@/store';

const NAV = [
  { id: 'command-center', label: 'Command Center', group: 'OPERATIONS', icon: '⌘' },
  { id: 'hive-network', label: 'Hive Network', group: 'OPERATIONS', icon: '⌘' },
  { id: 'agent-hq', label: 'Agent HQ', group: 'OPERATIONS', icon: '◈' },
  { id: 'live-chat', label: 'Team Comms', group: 'OPERATIONS', icon: '⌁' },
  { id: 'token-scanner', label: 'Token Scanner', group: 'MARKETS', icon: '⌕' },
  { id: 'token-intelligence', label: 'Token Intelligence', group: 'MARKETS', icon: '◉' },
  { id: 'open-positions', label: 'Open Positions', group: 'TRADING', icon: '▤' },
  { id: 'trade-history', label: 'Trade History', group: 'TRADING', icon: '↗' },
  { id: 'portfolio-analytics', label: 'Portfolio', group: 'TRADING', icon: '▥' },
  { id: 'risk-management', label: 'Risk Controls', group: 'TRADING', icon: '⛨' },
  { id: 'wallet', label: 'Wallet', group: 'SYSTEM', icon: '◫' },
  { id: 'strategy-lab', label: 'Strategy Lab', group: 'SYSTEM', icon: '⌬' },
  { id: 'system-logs', label: 'System Logs', group: 'SYSTEM', icon: '▣' },
  { id: 'validation-progress', label: 'Validation', group: 'SYSTEM', icon: '✓' },
  { id: 'settings', label: 'Settings', group: 'SYSTEM', icon: '⚙' },
];

function CrawlingSpider({ variant = 'one' }: { variant?: 'one' | 'two' | 'three' }) {
  return (
    <div className={`hive-crawler crawler-${variant}`} aria-hidden="true">
      <span className="crawler-leg leg-1" /><span className="crawler-leg leg-2" />
      <span className="crawler-leg leg-3" /><span className="crawler-leg leg-4" />
      <span className="crawler-leg leg-5" /><span className="crawler-leg leg-6" />
      <span className="crawler-leg leg-7" /><span className="crawler-leg leg-8" />
      <span className="crawler-body" /><span className="crawler-head" />
      <span className="crawler-eye eye-left" /><span className="crawler-eye eye-right" />
    </div>
  );
}

function MarketTicker() {
  const tokens = useDataStore((state) => state.tokens);
  const items = tokens.slice(0, 7);
  return (
    <div className="hive-ticker">
      <div className="hive-ticker-label"><span className={`hive-live-dot ${items.length ? "" : "is-waiting"}`} /> MARKET FEED <span className="hive-ticker-mode">API POLLING</span></div>
      <div className="hive-ticker-track">
        {items.length ? items.map((token) => (
          <div className="hive-ticker-item" key={token.mint}>
            <strong>{token.symbol || token.mint.slice(0, 5)}</strong>
            <span>{Number.isFinite(Number(token.price)) && Number(token.price) > 0 ? `${Number(token.price).toPrecision(5)}` : "—"}</span>
            {typeof token.priceChange24h === 'number' && <em className={token.priceChange24h >= 0 ? 'positive' : 'negative'}>{token.priceChange24h >= 0 ? '+' : ''}{token.priceChange24h.toFixed(2)}%</em>}
          </div>
        )) : <span className="hive-ticker-empty">Waiting for scanner market data…</span>}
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
      <CrawlingSpider />
      <CrawlingSpider variant="two" />
      <CrawlingSpider variant="three" />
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
        <MarketTicker />
        <div className="hive-page-content">{children}</div>
        <footer className="hive-footer"><span>◈ SOLANA HIVE</span><span>INDEPENDENT AGENTS · SHARED INTELLIGENCE · PAPER MODE</span><span>MAINNET DATA / NO LIVE EXECUTION</span></footer>
      </main>
      <TerminalDock />
    </div>
  );
}
