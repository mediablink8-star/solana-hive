import { useEffect, useCallback, useState, useRef } from 'react';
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
    const interval = setInterval(fetchTokens, 30000);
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
  const { wsConnected, setWsConnected, addWsMessage, agents, setAgents, positions, setPositions, portfolioConfig, setPortfolioConfig } = useDataStore();
  const { addNotification } = useUIStore();
  const [connectionMode, setConnectionMode] = useState<'polling' | 'websocket' | 'disconnected'>('disconnected');
  const [lastHeartbeat, setLastHeartbeat] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const connectingRef = useRef(false);
  const connectionGenerationRef = useRef(0);
  const manuallyDisconnectedRef = useRef(false);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 10;

  // Request a short-lived ticket through the authenticated same-origin API
  // proxy, then connect directly to Render's persistent WebSocket endpoint.
  // The long-lived BACKEND_API_SECRET is never exposed to browser JavaScript.
  const getWsUrl = useCallback(async () => {
    const response = await fetch('/api/backend/ws-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`WebSocket ticket request failed: HTTP ${response.status}`);
    }
    const data = await response.json();
    if (typeof data.ticket !== 'string' || !data.ticket) {
      throw new Error('Backend returned an invalid WebSocket ticket');
    }
    const wsBase = process.env.NEXT_PUBLIC_BACKEND_WS_URL || 'wss://solana-hive-api.onrender.com/ws';
    const url = new URL(wsBase);
    url.searchParams.set('ticket', data.ticket);
    return url.toString();
  }, []);

  const connect = useCallback(async () => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) return;
    if (connectingRef.current) return;

    manuallyDisconnectedRef.current = false;
    const generation = ++connectionGenerationRef.current;
    connectingRef.current = true;

    let wsUrl: string;
    try {
      wsUrl = await getWsUrl();
    } catch (error) {
      if (generation !== connectionGenerationRef.current) return;
      connectingRef.current = false;
      console.error('Failed to obtain WebSocket ticket:', error);
      setConnectionMode('polling');
      if (reconnectAttempts.current < maxReconnectAttempts) {
        reconnectAttempts.current++;
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
        reconnectTimeoutRef.current = setTimeout(() => { void connect(); }, delay);
      }
      return;
    }

    if (generation !== connectionGenerationRef.current) return;
    connectingRef.current = false;
    console.log('Connecting to Render WebSocket:', wsUrl.replace(/([?&]ticket=)[^&]+/, '$1[redacted]'));

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (generation !== connectionGenerationRef.current) {
          ws.close();
          return;
        }
        console.log('WebSocket connected');
        setWsConnected(true);
        setConnectionMode('websocket');
        reconnectAttempts.current = 0;
        setLastHeartbeat(new Date().toISOString());
      };

      ws.onclose = (event) => {
        if (generation !== connectionGenerationRef.current || manuallyDisconnectedRef.current) return;
        console.log('WebSocket disconnected:', event.code, event.reason);
        setWsConnected(false);
        setConnectionMode('polling');
        if (wsRef.current === ws) wsRef.current = null;

        // Keep HTTP polling active while attempting to restore realtime updates.
        if (reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current++;
          const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
          console.log(`Reconnecting in ${delay}ms (attempt ${reconnectAttempts.current})`);
          reconnectTimeoutRef.current = setTimeout(() => { void connect(); }, delay);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          
          // Update heartbeat
          setLastHeartbeat(new Date().toISOString());
          
          // Store message for debugging
          addWsMessage(message);
          
          // Handle different message types
          switch (message.type) {
            case 'welcome':
              console.log('WebSocket welcome:', message.payload);
              if (message.payload.agents) setAgents(message.payload.agents);
              break;
            
            case 'agent_status': {
              const { agentId, name, status, currentTask } = message.payload;
              // Use the store's updateAgentState which supports functional updates
              const { agents, updateAgentState } = useDataStore.getState();
              const agent = agents.find(a => a.id === agentId);
              if (agent) {
                updateAgentState(agentId, status, currentTask);
              }
              break;
            }
            
            case 'agent_decision': {
              const decision = message.payload;
              // Add to decisions store
              const { decisions, setDecisions } = useDataStore.getState();
              setDecisions([decision, ...decisions].slice(0, 500));
              addNotification({ type: 'info', message: `${decision.agent}: ${decision.recommendation} on ${decision.mint.slice(0,8)}...` });
              break;
            }
            
            case 'agent_chat': {
              const chat = message.payload;
              // Add to agent chats store
              const { agentChats, setAgentChats } = useDataStore.getState();
              setAgentChats([chat, ...(agentChats || [])].slice(0, 200));
              break;
            }
            
            case 'trade_executed': {
              const { position, action, agent } = message.payload;
              if (action === 'open') {
                const { positions, setPositions } = useDataStore.getState();
                setPositions([position, ...positions.filter(p => p.id !== position.id)]);
                addNotification({ type: 'success', message: `${agent} opened position: ${position.symbol} ${position.qty.toFixed(4)}` });
              }
              break;
            }
            
            case 'position_update': {
              const position = message.payload;
              const { positions, setPositions } = useDataStore.getState();
              setPositions(positions.map(p => p.id === position.id ? position : p));
              break;
            }
            
            case 'pnl_update': {
              const { unrealized, realized, total, balance, positions: wsPositions } = message.payload;
              const { portfolioConfig, setPortfolioConfig } = useDataStore.getState();
              if (portfolioConfig) {
                setPortfolioConfig({ ...portfolioConfig, balance });
              }
              if (wsPositions) {
                const { positions, setPositions } = useDataStore.getState();
                setPositions(wsPositions);
              }
              break;
            }
            
            case 'hive_status': {
              console.log('Hive status:', message.payload);
              break;
            }
            
            case 'analysis_complete': {
              console.log('Analysis complete:', message.payload);
              break;
            }
          }
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e);
        }
      };
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
      setConnectionMode('polling');
      if (reconnectAttempts.current < maxReconnectAttempts) {
        reconnectAttempts.current++;
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
        reconnectTimeoutRef.current = setTimeout(() => { void connect(); }, delay);
      }
    }
  }, [getWsUrl, setWsConnected, addWsMessage, addNotification]);

  const disconnect = useCallback(() => {
    manuallyDisconnectedRef.current = true;
    connectionGenerationRef.current++;
    connectingRef.current = false;
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsConnected(false);
    setConnectionMode('disconnected');
  }, [setWsConnected]);

  const sendMessage = useCallback((message: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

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

  const fetchChats = useCallback(async () => {
    try {
      const data = await api.getAgentChats(200);
      setAgentChats(data);
      setError(null);
    } catch (error) {
      console.error('Failed to fetch agent chats:', error);
      setError(error instanceof Error ? error.message : 'Failed to fetch agent chats');
    }
  }, [setAgentChats]);

  useEffect(() => {
    fetchChats();
    const interval = setInterval(fetchChats, 10000);
    return () => clearInterval(interval);
  }, [fetchChats]);

  return { agentChats, refetch: fetchChats, error };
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