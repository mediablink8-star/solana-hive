'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDataStore } from '@/store';
import type {
  Agent,
  AgentDecision,
  AgentPerformance,
  Heartbeat,
  Portfolio,
  PortfolioReconciliation,
  Position,
  Snapshot,
  StrategyPerformance,
  Token,
  Uptime,
  ValidationReport,
  ValidationStatus,
  WebSocketMessage,
} from '@/types';

const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'https://solana-hive-api.onrender.com').replace(/\\/$/, '');
const WS_URL = (process.env.NEXT_PUBLIC_WS_URL || 'wss://solana-hive-api.onrender.com').replace(/\\/$/, '');

async function fetchApi<T>(endpoint: string): Promise<T | null> {
  const route = endpoint.startsWith('/api/') ? endpoint.slice(4) : endpoint;
  try {
    const response = await fetch(`${API_URL}${route}`, {
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return await response.json() as T;
  } catch (error) {
    console.warn(`SOLANA HIVE API request failed for ${route}:`, error);
    return null;
  }
}

export function useWebSocket() {
  const { setWsConnected, addWsMessage } = useDataStore();
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disposedRef = useRef(false);
  const attemptsRef = useRef(0);
  const [wsConnected, setWsConnectedState] = useState(false);

  const connect = useCallback(() => {
    if (disposedRef.current || typeof WebSocket === 'undefined') return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) return;

    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;
      ws.onopen = () => {
        attemptsRef.current = 0;
        setWsConnected(true);
        setWsConnectedState(true);
      };
      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as WebSocketMessage;
          addWsMessage(message);
        } catch (error) {
          console.warn('Invalid SOLANA HIVE WebSocket message:', error);
        }
      };
      ws.onerror = () => {
        setWsConnected(false);
        setWsConnectedState(false);
      };
      ws.onclose = () => {
        setWsConnected(false);
        setWsConnectedState(false);
        wsRef.current = null;
        if (!disposedRef.current && attemptsRef.current < 8) {
          const delay = Math.min(15000, 1000 * (2 ** attemptsRef.current));
          attemptsRef.current += 1;
          reconnectRef.current = setTimeout(connect, delay);
        }
      };
    } catch (error) {
      setWsConnected(false);
      setWsConnectedState(false);
      console.warn('Unable to open SOLANA HIVE WebSocket:', error);
    }
  }, [addWsMessage, setWsConnected]);

  useEffect(() => {
    disposedRef.current = false;
    connect();
    return () => {
      disposedRef.current = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      setWsConnectedState(false);
    };
  }, [connect, setWsConnected]);

  const send = useCallback((message: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  return { wsConnected, send };
}

export function useTokens() {
  const { tokens, setTokens, lastUpdate } = useDataStore();
  const [loading, setLoading] = useState(tokens.length === 0);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (tokens.length === 0) setLoading(true);
    const data = await fetchApi<Token[]>('/tokens');
    if (data !== null) {
      setTokens(data);
      setError(null);
    } else {
      setError('Cannot reach the backend. Live token data is unavailable.');
    }
    setLoading(false);
  }, [setTokens, tokens.length]);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 30000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { tokens, loading, error, refetch, lastUpdate };
}

export function useAgents() {
  const { agents, setAgents, updateAgentState } = useDataStore();
  const [loading, setLoading] = useState(agents.length === 0);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (agents.length === 0) setLoading(true);
    const data = await fetchApi<Agent[]>('/agents');
    if (data !== null) {
      setAgents(data);
      setError(null);
    } else {
      setError('Cannot reach the backend. Agent status is unavailable.');
    }
    setLoading(false);
  }, [agents.length, setAgents]);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 10000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { agents, loading, error, refetch, updateAgentState };
}

export function useDecisions() {
  const { decisions, setDecisions } = useDataStore();
  const [loading, setLoading] = useState(decisions.length === 0);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (decisions.length === 0) setLoading(true);
    const data = await fetchApi<AgentDecision[]>('/decisions');
    if (data !== null) {
      setDecisions(data);
      setError(null);
    } else {
      setError('Cannot reach the backend. Decision history is unavailable.');
    }
    setLoading(false);
  }, [decisions.length, setDecisions]);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 15000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { decisions, loading, error, refetch };
}

export function usePositions() {
  const { positions, setPositions } = useDataStore();
  const [loading, setLoading] = useState(positions.length === 0);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (positions.length === 0) setLoading(true);
    const data = await fetchApi<Portfolio>('/portfolio');
    if (data !== null) {
      setPositions(data.openPositions || []);
      setError(null);
    } else {
      setError('Cannot reach the backend. Position data is unavailable.');
    }
    setLoading(false);
  }, [positions.length, setPositions]);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 10000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { positions, loading, error, refetch };
}

export function usePortfolio() {
  const { portfolio, setPortfolio } = useDataStore();
  const [loading, setLoading] = useState(!portfolio);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!portfolio) setLoading(true);
    const data = await fetchApi<Portfolio>('/portfolio');
    if (data !== null) {
      setPortfolio(data);
      setError(null);
    } else {
      setError('Cannot reach the backend. Portfolio values are unavailable.');
    }
    setLoading(false);
  }, [portfolio, setPortfolio]);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 10000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { portfolio, loading, error, refetch };
}

export function useValidation() {
  const [status, setStatus] = useState<ValidationStatus | null>(null);
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const [statusData, reportData] = await Promise.all([
      fetchApi<ValidationStatus>('/validation/status'),
      fetchApi<ValidationReport>('/validation/report'),
    ]);
    if (statusData) setStatus(statusData);
    if (reportData) setReport(reportData);
    setError(statusData && reportData ? null : 'Validation data is partially or fully unavailable.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 30000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { status, report, loading, error, refetch };
}

export function usePerformance() {
  const [agentPerformance, setAgentPerformance] = useState<AgentPerformance[]>([]);
  const [strategyPerformance, setStrategyPerformance] = useState<StrategyPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const [agentRows, strategyRows] = await Promise.all([
      fetchApi<Array<{ agent: string; total: number; buys?: number }>>('/performance'),
      fetchApi<StrategyPerformance[]>('/performance/strategies'),
    ]);
    if (agentRows !== null) {
      setAgentPerformance(agentRows.map((row) => ({
        agent: row.agent,
        totalRecommendations: row.total,
        buyRecommendations: row.buys,
      })) as AgentPerformance[]);
    }
    if (strategyRows !== null) setStrategyPerformance(strategyRows);
    setError(agentRows !== null && strategyRows !== null ? null : 'Some performance endpoints are unavailable.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 60000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { metrics: null, agentPerformance, strategyPerformance, loading, error, refetch };
}

export function useAnalysisCycle() {
  const [heartbeat, setHeartbeat] = useState<Heartbeat | null>(null);
  const [uptime, setUptime] = useState<Uptime | null>(null);
  const [loading, setLoading] = useState(true);

  const refetch = useCallback(async () => {
    const [hb, up] = await Promise.all([
      fetchApi<Heartbeat>('/heartbeat'),
      fetchApi<Uptime>('/uptime'),
    ]);
    if (hb !== null) setHeartbeat(hb);
    if (up !== null) setUptime(up);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refetch();
    const interval = setInterval(() => void refetch(), 15000);
    return () => clearInterval(interval);
  }, [refetch]);

  return { heartbeat, uptime, loading, refetch };
}

export function useReconciliation() {
  const [reconciliation, setReconciliation] = useState<PortfolioReconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const data = await fetchApi<PortfolioReconciliation>('/portfolio/reconciliation');
    if (data !== null) {
      setReconciliation(data);
      setError(null);
    } else {
      setError('Unable to load portfolio reconciliation.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refetch(); }, [refetch]);
  return { reconciliation, loading, error, refetch };
}

export function useSnapshots() {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    const data = await fetchApi<Snapshot[]>('/snapshots');
    if (data !== null) {
      setSnapshots(data);
      setError(null);
    } else {
      setError('Snapshot history is not exposed by the current backend.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refetch(); }, [refetch]);
  return { snapshots, loading, error, refetch };
}
