'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Download, Volume2, VolumeX, X } from 'lucide-react';
import { useDataStore, useUIStore } from '@/store';

type Preferences = { sound: boolean; desktop: boolean };
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> };

function playAlert(kind: 'open' | 'close' | 'profit' | 'loss') {
  const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  void context.resume();
  const notes = kind === 'loss' ? [260, 190] : kind === 'profit' ? [520, 720] : kind === 'close' ? [440, 330] : [440, 660];
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.13);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + index * 0.13 + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + index * 0.13 + 0.19);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(context.currentTime + index * 0.13);
    oscillator.stop(context.currentTime + index * 0.13 + 0.2);
  });
  window.setTimeout(() => { void context.close(); }, 900);
}

export default function SystemExperience() {
  const positions = useDataStore((state) => state.positions);
  const portfolioConfig = useDataStore((state) => state.portfolioConfig);
  const addNotification = useUIStore((state) => state.addNotification);
  const notifications = useUIStore((state) => state.notifications);
  const removeNotification = useUIStore((state) => state.removeNotification);
  const previous = useRef<Map<number, { pnl: number | null; symbol: string; mint: string }>>(new Map());
  const initialized = useRef(false);
  const [prefs, setPrefs] = useState<Preferences>({ sound: false, desktop: false });
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('solana-hive-alert-preferences');
      if (saved) setPrefs({ sound: false, desktop: false, ...JSON.parse(saved) });
    } catch { /* use safe defaults */ }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('PWA service worker registration failed:', error));
    }
    const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(installed);
    const captureInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    const installedHandler = () => { setIsInstalled(true); setInstallPrompt(null); setInstallHelp(false); };
    window.addEventListener('beforeinstallprompt', captureInstall);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstall);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  useEffect(() => {
    if (!portfolioConfig) return;
    if (!initialized.current) {
      previous.current = new Map(positions.filter((p) => p.status === 'open').map((p) => [p.id, {
        pnl: typeof p.unrealized_pnl === 'number' ? p.unrealized_pnl : null,
        symbol: p.symbol || p.mint.slice(0, 6), mint: p.mint,
      }]));
      initialized.current = true;
      return;
    }
    const current = new Map(positions.filter((p) => p.status === 'open').map((p) => [p.id, {
      pnl: typeof p.unrealized_pnl === 'number' ? p.unrealized_pnl : null,
      symbol: p.symbol || p.mint.slice(0, 6), mint: p.mint,
    }]));
    const emit = (kind: 'open' | 'close' | 'profit' | 'loss', title: string, body: string) => {
      const type = kind === 'loss' ? 'warning' : kind === 'profit' || kind === 'close' ? 'success' : 'info';
      addNotification({ type, message: title + ': ' + body });
      if (prefs.sound) { try { playAlert(kind); } catch (error) { console.warn('Alert sound unavailable:', error); } }
      if (prefs.desktop && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification(title, { body, icon: '/icons/hive-192.svg', tag: 'solana-hive-' + kind }); } catch { /* browser may block notifications */ }
      }
    };
    for (const [id, item] of current) {
      const old = previous.current.get(id);
      if (!old) emit('open', 'Paper trade opened', item.symbol + ' · simulated position recorded');
      else if (old.pnl !== null && item.pnl !== null && old.pnl <= 0 && item.pnl > 0) emit('profit', 'Position moved into profit', item.symbol + ' · +' + item.pnl.toFixed(4) + ' SOL unrealized');
      else if (old.pnl !== null && item.pnl !== null && old.pnl >= 0 && item.pnl < 0) emit('loss', 'Position moved into loss', item.symbol + ' · ' + item.pnl.toFixed(4) + ' SOL unrealized');
    }
    for (const [id, item] of previous.current) {
      if (!current.has(id)) emit('close', 'Paper position closed', item.symbol + ' · position no longer appears in the open positions feed');
    }
    previous.current = current;
  }, [positions, portfolioConfig, prefs, addNotification]);

  const toggleSound = () => {
    const enabled = !prefs.sound;
    updatePrefs({ ...prefs, sound: enabled });
    if (enabled) { try { playAlert('open'); } catch { /* sound preview is optional */ } }
  };

  const updatePrefs = (next: Preferences) => {
    setPrefs(next);
    try { localStorage.setItem('solana-hive-alert-preferences', JSON.stringify(next)); } catch { /* storage may be unavailable */ }
  };

  const enableDesktop = async () => {
    if (!('Notification' in window)) {
      addNotification({ type: 'warning', message: 'This browser does not support desktop notifications.' });
      return;
    }
    try {
      const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      updatePrefs({ ...prefs, desktop: permission === 'granted' });
      if (permission !== 'granted') addNotification({ type: 'warning', message: 'Notifications were not permitted. Enable them in your browser settings.' });
    } catch {
      updatePrefs({ ...prefs, desktop: false });
      addNotification({ type: 'warning', message: 'The browser blocked notification permission. Check site settings.' });
    }
  };

  const install = async () => {
    if (!installPrompt) { setInstallHelp(true); return; }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstallPrompt(null);
  };

  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent) && !(navigator as Navigator & { standalone?: boolean }).standalone;

  return (
    <div className="relative flex items-center gap-2">
      {!isInstalled && <button type="button" onClick={install} title="Install Solana Hive" aria-label="Install Solana Hive app"
        className="hive-connect-button !min-h-9 !px-3 !text-[10px]"><Download size={14}/> <span className="hidden sm:inline">INSTALL APP</span></button>}
      <button type="button" onClick={() => setMenuOpen((v) => !v)} aria-label="Notification and sound settings" aria-expanded={menuOpen}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-hive-border/60 bg-hive-bg/70 text-hive-text hover:border-cyan/50">
        <Bell size={17}/><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-cyan"/>
      </button>
      {menuOpen && <div className="absolute right-0 top-12 z-[100] w-[min(88vw,330px)] rounded-2xl border border-hive-border bg-[#100b1d] p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-bold">Hive alerts</p><p className="text-[10px] text-hive-textDim">Paper trading activity only</p></div><button onClick={() => setMenuOpen(false)} aria-label="Close alert settings"><X size={16}/></button></div>
        <div className="mb-3 max-h-44 space-y-2 overflow-y-auto">
          <p className="text-[10px] font-bold uppercase tracking-widest text-hive-textDim">Recent system alerts</p>
          {notifications.slice(-5).reverse().map((notice) => <div key={notice.id} className="flex items-start gap-2 rounded-lg border border-hive-border/50 bg-black/20 p-2">
            <span className={notice.type === 'error' || notice.type === 'warning' ? 'mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-400' : 'mt-1 h-2 w-2 shrink-0 rounded-full bg-cyan'} />
            <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-hive-text">{notice.message}</span>
            <button type="button" onClick={() => removeNotification(notice.id)} aria-label="Dismiss alert" className="text-hive-textDim hover:text-hive-text"><X size={13}/></button>
          </div>)}
          {!notifications.length && <p className="rounded-lg border border-hive-border/40 p-3 text-[11px] text-hive-textDim">No alerts recorded yet.</p>}
        </div>
        <button type="button" onClick={toggleSound} className="flex w-full items-center justify-between rounded-xl border border-hive-border/60 p-3 text-left">
          <span className="flex items-center gap-2 text-sm">{prefs.sound ? <Volume2 size={16} className="text-cyan"/> : <VolumeX size={16}/>} Trade sounds</span><span className="text-xs text-hive-textDim">{prefs.sound ? 'ON' : 'OFF'}</span>
        </button>
        <button type="button" onClick={enableDesktop} className="mt-2 flex w-full items-center justify-between rounded-xl border border-hive-border/60 p-3 text-left">
          <span className="flex items-center gap-2 text-sm"><Bell size={16}/> Device notifications</span><span className="text-xs text-hive-textDim">{prefs.desktop ? 'ON' : 'OFF'}</span>
        </button>
        <p className="mt-3 text-[10px] leading-relaxed text-hive-textDim">Alerts trigger when a position opens, closes, or crosses between profit and loss. They do not repeat on every market refresh. Keep this app open for live monitoring.</p>
        {!isInstalled && <button type="button" onClick={install} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600/20 p-3 text-xs font-bold text-violet-200"><Download size={14}/> Install app</button>}
      </div>}
      {installHelp && <div className="absolute right-0 top-12 z-[101] w-[min(88vw,330px)] rounded-2xl border border-cyan/30 bg-[#100b1d] p-4 shadow-2xl">
        <div className="mb-2 flex items-center justify-between"><b className="text-sm">Install Solana Hive</b><button onClick={() => setInstallHelp(false)} aria-label="Close install instructions"><X size={16}/></button></div>
        {isIOS ? <p className="text-xs leading-relaxed text-hive-textDim">In Safari, tap the Share button, choose <b className="text-hive-text">Add to Home Screen</b>, then tap Add. If you opened this page inside another app, open it in Safari first.</p>
          : <p className="text-xs leading-relaxed text-hive-textDim">Open your browser menu and choose <b className="text-hive-text">Install app</b> or <b className="text-hive-text">Add to Home screen</b>. If that option is missing, reload this page after the app finishes loading.</p>}
      </div>}
    </div>
  );
}
