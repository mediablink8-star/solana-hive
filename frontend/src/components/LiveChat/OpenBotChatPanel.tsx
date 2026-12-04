'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { LockKeyhole, Send, ShieldCheck } from 'lucide-react';
import { api, type OpenBotMessage } from '@/lib/api';

const CHAT_KEY_STORAGE = 'solana-hive-openbot-chat-key';

const statusStyles: Record<OpenBotMessage['status'], string> = {
  queued: 'border-yellow/30 bg-yellow/10 text-yellow',
  sending: 'border-cyan/30 bg-cyan/10 text-cyan',
  completed: 'border-green/30 bg-green/10 text-green',
  failed: 'border-red/30 bg-red/10 text-red',
};

export function OpenBotChatPanel() {
  const [keyInput, setKeyInput] = useState('');
  const [chatKey, setChatKey] = useState('');
  const [connected, setConnected] = useState(false);
  const [messages, setMessages] = useState<OpenBotMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const savedKey = window.sessionStorage.getItem(CHAT_KEY_STORAGE);
      if (savedKey) setChatKey(savedKey);
    } catch {
      // Continue with the in-memory key if session storage is unavailable.
    }
  }, []);

  const refresh = useCallback(async (key: string) => {
    const [health, history] = await Promise.all([
      api.getOpenBotStatus(key),
      api.getOpenBotMessages(key, 50),
    ]);
    setConnected(health.configured && health.connected);
    setMessages(history);
    setError('');
  }, []);

  useEffect(() => {
    if (!chatKey) return;
    let active = true;
    const load = async () => {
      try {
        const [health, history] = await Promise.all([
          api.getOpenBotStatus(chatKey),
          api.getOpenBotMessages(chatKey, 50),
        ]);
        if (!active) return;
        setConnected(health.configured && health.connected);
        setMessages(history);
        setError('');
      } catch (loadError) {
        if (!active) return;
        setConnected(false);
        const detail = loadError instanceof Error ? loadError.message : 'Could not load OpenBot messages.';
        if (/401|unauthorized/i.test(detail)) {
          try { window.sessionStorage.removeItem(CHAT_KEY_STORAGE); } catch {}
          setChatKey('');
          setMessages([]);
          setError('That key was rejected. Team Comms needs the chat access key; the relay key is only for PowerShell.');
          return;
        }
        setError(detail);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [chatKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function connect(event: FormEvent) {
    event.preventDefault();
    const nextKey = keyInput.trim();
    if (nextKey.length < 32) {
      setError('Use the 32+ character OpenBot chat key configured on the backend.');
      return;
    }
    try {
      await refresh(nextKey);
      try { window.sessionStorage.setItem(CHAT_KEY_STORAGE, nextKey); } catch {}
      setChatKey(nextKey);
      setKeyInput('');
      setError('');
    } catch (connectError) {
      setChatKey('');
      setConnected(false);
      const detail = connectError instanceof Error ? connectError.message : 'Could not connect to OpenBot.';
      if (/401|unauthorized/i.test(detail)) {
        try { window.sessionStorage.removeItem(CHAT_KEY_STORAGE); } catch {}
        setKeyInput('');
        setError('That key was rejected. Enter the Team Comms chat access key here; the relay key is only for PowerShell.');
        return;
      }
      setError(detail);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!chatKey || !message || sending) return;
    setSending(true);
    setError('');
    try {
      const queued = await api.sendOpenBotMessage(chatKey, message, crypto.randomUUID());
      setMessages(current => [...current.filter(item => item.id !== queued.id), queued]);
      setText('');
      await refresh(chatKey);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not queue the message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="glass-panel flex h-full min-h-[520px] flex-col overflow-hidden rounded-2xl border border-hive-border/50 bg-hive-bgCard/70">
      <header className="flex items-center justify-between gap-3 border-b border-hive-border/40 px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-hive-text">Token Scout · OpenBot</h3>
          <p className="text-xs text-hive-textDim">Messages go through the local OpenBot relay.</p>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-mono ${connected ? 'border-green/40 bg-green/10 text-green' : 'border-yellow/30 bg-yellow/10 text-yellow'}`}>
          {connected ? 'RELAY ONLINE' : 'RELAY OFFLINE'}
        </span>
      </header>

      {!chatKey ? (
        <form onSubmit={connect} className="m-auto w-full max-w-md space-y-4 p-6">
          <div className="flex items-start gap-3 rounded-xl border border-cyan/20 bg-cyan/5 p-3 text-sm text-hive-textDim">
            <LockKeyhole className="mt-0.5 shrink-0 text-cyan" size={16} />
            <p>Enter the Team Comms chat access key. It is separate from the local relay key used in PowerShell and is remembered only in this tab until you disconnect or close the tab.</p>
          </div>
          <label className="block space-y-2">
            <span className="text-xs font-mono uppercase tracking-wider text-hive-textDim">Team Comms chat key (not relay key)</span>
            <input
              type="password"
              autoComplete="off"
              value={keyInput}
              onChange={event => setKeyInput(event.target.value)}
              className="w-full rounded-xl border border-hive-border/60 bg-hive-bg/80 px-3 py-2.5 text-sm text-hive-text outline-none focus:border-cyan/60"
              placeholder="32+ characters"
            />
          </label>
          <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan/40 bg-cyan/10 px-4 py-2.5 text-sm font-semibold text-cyan hover:bg-cyan/15">
            <LockKeyhole size={15} /> CONNECT
          </button>
          {error && <p role="alert" className="text-sm text-red">{error}</p>}
        </form>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-hive-border/30 px-4 py-2 text-[11px] text-hive-textDim">
            <ShieldCheck size={13} className="text-green" />
            Token Scout only · credentials stay on your PC
            <button type="button" onClick={() => { try { window.sessionStorage.removeItem(CHAT_KEY_STORAGE); } catch {} setChatKey(''); setKeyInput(''); setMessages([]); setConnected(false); }} className="ml-auto text-cyan hover:underline">Disconnect</button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && <p className="py-10 text-center text-sm text-hive-textDim">No OpenBot messages yet.</p>}
            {messages.map(message => (
              <article key={message.id} className="space-y-2">
                <div className="ml-auto max-w-[92%] rounded-2xl rounded-br-sm border border-cyan/20 bg-cyan/5 p-3">
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-cyan">You</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase ${statusStyles[message.status]}`}>{message.status}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm text-hive-text">{message.text}</p>
                  <time className="mt-2 block text-right text-[10px] text-hive-textDim">{new Date(message.createdAt).toLocaleTimeString()}</time>
                </div>
                {message.answer && (
                  <div className="mr-auto max-w-[92%] rounded-2xl rounded-bl-sm border border-hive-border/50 bg-hive-bg/60 p-3">
                    <span className="mb-1 block text-[10px] font-mono uppercase tracking-wider text-green">Token Scout</span>
                    <p className="whitespace-pre-wrap break-words text-sm text-hive-text">{message.answer}</p>
                  </div>
                )}
                {message.retrying && <p className="px-2 text-xs text-yellow">OpenBot is still processing. The relay will check this same delivery again.</p>}
                {message.error && !message.retrying && <p className="px-2 text-xs text-red">Delivery failed: {message.error}</p>}
                {message.status === 'completed' && !message.answer && <p className="px-2 text-xs text-yellow">OpenBot completed this turn but did not return reply text. Check the Token Scout conversation in OpenBot.</p>}
              </article>
            ))}
            <div ref={endRef} />
          </div>
          <form onSubmit={send} className="flex items-end gap-2 border-t border-hive-border/40 p-3">
            <textarea
              value={text}
              onChange={event => setText(event.target.value)}
              maxLength={4000}
              rows={2}
              disabled={!connected || sending}
              className="min-h-[44px] flex-1 resize-y rounded-xl border border-hive-border/50 bg-hive-bg/80 px-3 py-2 text-sm text-hive-text outline-none focus:border-cyan/60 disabled:opacity-50"
              placeholder={connected ? 'Message Token Scout…' : 'Start the local relay to send messages'}
            />
            <button
              type="submit"
              disabled={!connected || sending || !text.trim()}
              className="flex h-11 items-center gap-2 rounded-xl border border-cyan/40 bg-cyan/10 px-3 text-sm font-semibold text-cyan hover:bg-cyan/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={14} /> {sending ? 'QUEUEING' : 'SEND'}
            </button>
          </form>
          {error && <p role="alert" className="border-t border-red/20 px-4 py-2 text-xs text-red">{error}</p>}
        </>
      )}
    </section>
  );
}
