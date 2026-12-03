import { useEffect, useCallback, useState } from 'react';
import type { Agent, Position } from '@/types';
import { api } from '@/lib/api';
import { useDataStore, useUIStore } from '@/store';

export function useTokens() {
  const { tokens, setTokens, lastUpdate } = useDataStore();
  const { addNotification } = useUIStore();
  const [error, setError] = useState<string | null>(null);

  const fetchTokens = useCallback(async () => {
    try {
      const data = await api.getTokens();
      setTokens(data);
      setError(null);
    } catch (error) {
      console.error('Failed to fetch tokens:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch tokens');
      addNotification({ type: 'error', message: 'Failed to fetch tokens' });
    }
  }, [setTokens, addNotification]);

  useEffect(() => {
    fetchTokens();
    const interval = setInterval(fetchTokens, 15000);
    return () => clearInterval(interval);
  }, [fetchTokens]);

  return { tokens, refetch: fetchTokens, lastUpdate, error };
}

export function useAgents() {
  const { agents, setAgents, updateAgentState } = useDataStore();
  const { addNotification } = useUIStore();
  const [error, setError] = useState<string | null>(null);

  const fetchAgents = useCallback(async () => {
    try {
      const data = await api.getAgents();
      setAgents(data);
      setError(null);
    } catch (error) {
      console.error('Failed to fetch agents:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch agents');
      addNotification({ type: 'error', message: 'Failed to fetch agents' });
    }
  }, [setAgents, addNotification]);

  const startAllAgents = useCallback(async () => {
    try {
      await api.startAllAgents();
      addNotification({ type: 'success', message: 'All agents started' });
      await fetchAgents();
    } catch (error) {
      console.error('Failed to start agents:', error);
      addNotification({ type: 'error', message: 'Failed to start agents' });
      throw error;
    }
  }, [addNotification, fetchAgents]);

  const stopAllAgents = useCallback(async () => {
    try {
      await api.stopAllAgents();
      addNotification({ type: 'success', message: 'All agents stopped' });
      await fetchAgents();
    } catch (error) {
      console.error('Failed to stop agents:', error);
      addNotification({ type: 'error', message: 'Failed to stop agents' });
      throw error;
    }
  }, [addNotification, fetchAgents]);

  const startAgent = useCallback(async (agentId: string) => {
    try {
      await api.startAgent(agentId);
      addNotification({ type: 'success', message: 'Agent started' });
      await fetchAgents();
    } catch (error) {
      console.error('Failed to start agent:', error);
      addNotification({ type: 'error', message: 'Failed to start agent' });
      throw error;
    }
  }, [addNotification, fetchAgents]);

  const stopAgent = useCallback(async (agentId: string) => {
    try {
      await api.stopAgent(agentId);
      addNotification({ type: 'success', message: 'Agent stopped' });
      await fetchAgents();
    } catch (error) {
      console.error('Failed to stop agent:', error);
      addNotification({ type: 'error', message: 'Failed to stop agent' });
      throw error;
    }
  }, [addNotification, fetchAgents]);

  useEffect(() => {
    fetchAgents();
    const interval = setInterval(fetchAgents, 10000);
    return () => clearInterval(interval);
  }, [fetchAgents]);

  return { agents, refetch: fetchAgents, updateAgentState, startAllAgents, stopAllAgents, startAgent, stopAgent, error };
}

export function useDecisions() {
  const { decisions, setDecisions } = useDataStore();
  const [error, setError] = useState<string | null>(null);

  const fetchDecisions = useCallback(async () => {
    try {
      const data = await api.getDecisions(200);
      setDecisions(data);
      setError(null);
    } catch (error) {
      console.error('Failed to fetch decisions:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch decisions');
    }
  }, [setDecisions]);

  useEffect(() => {
    fetchDecisions();
    const interval = setInterval(fetchDecisions, 5000);
    return () => clearInterval(interval);
  }, [fetchDecisions]);

  return { decisions, refetch: fetchDecisions, error };
}

export function usePortfolio() {
  const { portfolio, setPortfolio, positions, setPositions, portfolioConfig, setPortfolioConfig } = useDataStore();
  const [error, setError] = useState<string | null>(null);

  const fetchPortfolio = useCallback(async () => {
    try {
      const data = await api.getPortfolio();
      setPortfolio(data);
      setPositions(data.openPositions);
      setPortfolioConfig(data.config);
      setError(null);
    } catch (error) {
      console.error('Failed to fetch portfolio:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch portfolio');
    }
  }, [setPortfolio, setPositions, setPortfolioConfig]);

  useEffect(() => {
    fetchPortfolio();
    const interval = setInterval(fetchPortfolio, 5000);
    return () => clearInterval(interval);
  }, [fetchPortfolio]);

  const paperTrade = useCallback(async (mint: string, solAmount?: number) => {
    const result = await api.paperTrade(mint, solAmount);
    await fetchPortfolio();
    return result;
  }, [fetchPortfolio]);

  const partialExit = useCallback(async (positionId: number, qty: number) => {
    const result = await api.partialExit(positionId, qty);
    await fetchPortfolio();
    return result;
  }, [fetchPortfolio]);

  const riskVeto = useCallback(async (mint: string, reason?: string) => {
    const result = await api.riskVeto(mint, reason);
    await fetchPortfolio();
    return result;
  }, [fetchPortfolio]);

  return { portfolio, positions, portfolioConfig, refetch: fetchPortfolio, paperTrade, partialExit, riskVeto, error };
}

export function useValidation() {
  const { addNotification } = useUIStore();

  const fetchStatus = useCallback(async () => {
    try {
      return await api.getValidationStatus();
    } catch (error) {
      console.error('Failed to fetch validation status:', error);
      return null;
    }
  }, []);

  const fetchReport = useCallback(async () => {
    try {
      return await api.getValidationReport();
    } catch (error) {
      console.error('Failed to fetch validation report:', error);
      return null;
    }
  }, []);

  const fetchReconciliation = useCallback(async () => {
    try {
      return await api.getPortfolioReconciliation();
    } catch (error) {
      console.error('Failed to fetch reconciliation:', error);
      return null;
    }
  }, []);

  const fetchHeartbeat = useCallback(async () => {
    try {
      return await api.getHeartbeat();
    } catch (error) {
      console.error('Failed to fetch heartbeat:', error);
      return null;
    }
  }, []);

  const fetchUptime = useCallback(async () => {
    try {
      return await api.getUptime();
    } catch (error) {
      console.error('Failed to fetch uptime:', error);
      return null;
    }
  }, []);

  return { fetchStatus, fetchReport, fetchReconciliation, fetchHeartbeat, fetchUptime };
}

export function useWebSocket() {
  const { wsConnected, setWsConnected } = useDataStore();
  const [connectionMode, setConnectionMode] = useState<'polling' | 'websocket' | 'disconnected'>('polling');
  const [lastHeartbeat] = useState<string | null>(null);

  // The Next.js HTTP proxy does not support WebSocket upgrades. Use the existing
  // authenticated HTTP polling hooks until a dedicated, authenticated WS path exists.
  const connect = useCallback(() => {
    setWsConnected(false);
    setConnectionMode('polling');
  }, [setWsConnected]);

  const disconnect = useCallback(() => {
    setWsConnected(false);
    setConnectionMode('disconnected');
  }, [setWsConnected]);

  const sendMessage = useCallback((_message: any) => {
    // Realtime push is intentionally disabled; data hooks continue to poll HTTP APIs.
  }, []);

  useEffect(() => {
    connect();
    return () => setWsConnected(false);
  }, [connect, setWsConnected]);

  return {
    wsConnected,
    connect,
    disconnect,
    sendMessage,
    connectionMode,
    lastHeartbeat,
  };
}

export function useAnalysisCycle() {
  const { addNotification } = useUIStore();

  const runAnalysis = useCallback(async (mint: string) => {
    try {
      const result = await api.runAnalysisCycle(mint);
      addNotification({ type: 'success', message: `Analysis cycle started for ${mint}` });
      return result;
    } catch (error) {
      console.error('Failed to run analysis:', error);
      addNotification({ type: 'error', message: 'Failed to start analysis cycle' });
      throw error;
    }
  }, [addNotification]);

  return { runAnalysis };
}

export function usePerformance() {
  const fetchAgentPerformance = useCallback(async () => {
    try {
      return await api.getAgentPerformance();
    } catch (error) {
      console.error('Failed to fetch agent performance:', error);
      return [];
    }
  }, []);

  const fetchStrategyPerformance = useCallback(async () => {
    try {
      return await api.getStrategyPerformance();
    } catch (error) {
      console.error('Failed to fetch strategy performance:', error);
      return [];
    }
  }, []);

  return { fetchAgentPerformance, fetchStrategyPerformance };
}

export function useAgentChats() {
  const { agentChats, setAgentChats } = useDataStore();
  const { addNotification } = useUIStore();
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const fetchChats = useCallback(async () => {
    try {
      const data = await api.getAgentChats(200);
      setAgentChats(data);
      setLastUpdatedAt(new Date().toISOString());
      setError(null);
    } catch (error) {
      console.error('Failed to fetch agent chats:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch agent chats');
    }
  }, [setAgentChats, setLastUpdatedAt]);

  useEffect(() => {
    fetchChats();
    const interval = setInterval(fetchChats, 10000);
    return () => clearInterval(interval);
  }, [fetchChats]);

  return { agentChats, refetch: fetchChats, error, lastUpdatedAt };
}

export function useHealth() {
  const [health, setHealth] = useState<{ status: string; time: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.health();
      setHealth(data);
      setError(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Health check failed');
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  return { health, loading, error, refetch: fetchHealth };
}