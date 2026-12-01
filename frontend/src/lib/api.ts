import type {
  Token,
  Agent,
  AgentDecision,
  Position,
  Portfolio,
  PortfolioConfig,
  PerformanceMetrics,
  AgentPerformance,
  StrategyPerformance,
  ValidationStatus,
  ValidationReport,
  Heartbeat,
  Uptime,
  PortfolioReconciliation,
  Snapshot,
  LedgerEntry,
} from '@/types';

// All browser requests use the same-origin Next.js proxy. Credentials stay server-side.
const API_BASE = '/api/backend';

export interface ScannerStatus {
  status: 'waiting' | 'scanning' | 'healthy' | 'error';
  lastStartedAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  source: string | null;
  scanned: number;
  intervalMs: number;
  inProgress: boolean;
}

export interface SystemEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

class ApiClient {
  private baseUrl: string;
  private ws: WebSocket | null = null;
  private wsListeners: Map<string, Set<(data: any) => void>> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 1000;

  constructor(baseUrl: string = API_BASE) {
    this.baseUrl = baseUrl;
  }

  async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const body = await response.text();
      let detail = body;
      try {
        const parsed = JSON.parse(body);
        detail = parsed.error || parsed.message || body;
      } catch {
        // Keep the original response body for non-JSON upstream errors.
      }
      throw new Error(`API ${response.status}: ${detail || response.statusText}`);
    }

    return response.json();
  }

  // Health & Status
  async health() {
    return this.request<{ status: string; time: string }>('/health');
  }

  // Tokens
  async getTokens(): Promise<Token[]> {
    return this.request<Token[]>('/tokens');
  }

  async getScannerStatus(): Promise<ScannerStatus> {
    return this.request<ScannerStatus>('/scanner/status');
  }

  async getEvents(limit = 200): Promise<SystemEvent[]> {
    return this.request<SystemEvent[]>(`/events?limit=${limit}`);
  }

  async scanTokens(): Promise<{ scanned: number }> {
    return this.request<{ scanned: number }>('/scan', { method: 'POST' });
  }

  async getTokenScore(mint: string) {
    return this.request<{ mint: string; score: number; breakdown: any; timestamp: string }>(`/score/${mint}`);
  }

  // Agents
  async getAgents(): Promise<Agent[]> {
    return this.request<Agent[]>('/agents');
  }

  async startAllAgents() {
    return this.request<{ ok: boolean; message: string }>('/agents/start', { method: 'POST' });
  }

  async stopAllAgents() {
    return this.request<{ ok: boolean; message: string }>('/agents/stop', { method: 'POST' });
  }

  async startAgent(agentId: string) {
    return this.request<{ ok: boolean; agent: Agent }>(`/agents/${agentId}/start`, { method: 'POST' });
  }

  async stopAgent(agentId: string) {
    return this.request<{ ok: boolean; agent: Agent }>(`/agents/${agentId}/stop`, { method: 'POST' });
  }

  // Decisions
  async getDecisions(limit = 200): Promise<AgentDecision[]> {
    return this.request<AgentDecision[]>(`/decisions?limit=${limit}`);
  }

  async runAnalysisCycle(mint: string) {
    return this.request<{ ok: boolean; mint: string; agents: number }>('/analysis-cycle', {
      method: 'POST',
      body: JSON.stringify({ mint }),
    });
  }

  // Portfolio
  async getPortfolio(): Promise<Portfolio> {
    return this.request<Portfolio>('/portfolio');
  }

  async getPortfolioConfig(): Promise<PortfolioConfig> {
    const portfolio = await this.getPortfolio();
    return portfolio.config;
  }

  // Paper Trading
  async paperTrade(mint: string, solAmount?: number) {
    return this.request<{
      ok: boolean;
      mint: string;
      qty: number;
      execPrice: number;
      fee: number;
      slippage: number;
    }>('/paper-trade', {
      method: 'POST',
      body: JSON.stringify({ mint, solAmount }),
    });
  }

  async partialExit(positionId: number, qty: number) {
    return this.request<{
      ok: boolean;
      positionId: number;
      qty: number;
      exitPrice: number;
      proceeds: number;
    }>('/partial-exit', {
      method: 'POST',
      body: JSON.stringify({ positionId, qty }),
    });
  }

  async riskVeto(mint: string, reason?: string) {
    return this.request<{ vetoed: boolean; mint: string }>('/risk-veto', {
      method: 'POST',
      body: JSON.stringify({ mint, reason }),
    });
  }

  // Performance
  async getAgentPerformance(): Promise<AgentPerformance[]> {
    return this.request<AgentPerformance[]>('/performance/agents');
  }

  async getStrategyPerformance(): Promise<StrategyPerformance[]> {
    return this.request<StrategyPerformance[]>('/performance/strategies');
  }

  async getPerformanceMetrics(): Promise<PerformanceMetrics> {
    return this.request<PerformanceMetrics>('/performance');
  }

  // Validation
  async getValidationStatus(): Promise<ValidationStatus> {
    return this.request<ValidationStatus>('/validation/status');
  }

  async getValidationReport(): Promise<ValidationReport> {
    return this.request<ValidationReport>('/validation/report');
  }

  async getPortfolioReconciliation(): Promise<PortfolioReconciliation> {
    return this.request<PortfolioReconciliation>('/portfolio/reconciliation');
  }

  async getHeartbeat(): Promise<Heartbeat> {
    return this.request<Heartbeat>('/heartbeat');
  }

  async getUptime(): Promise<Uptime> {
    return this.request<Uptime>('/uptime');
  }

  async getSnapshots(): Promise<Snapshot[]> {
    return this.request<Snapshot[]>('/snapshots');
  }

  // WebSocket
  connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(WS_BASE);
        
        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onclose = () => {
          console.log('WebSocket disconnected');
          this.attemptReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          if (this.reconnectAttempts === 0) {
            reject(error);
          }
        };

        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            this.notifyListeners(message.type, message);
          } catch (e) {
            console.error('Failed to parse WS message:', e);
          }
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  private attemptReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('Max reconnect attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    
    setTimeout(() => {
      console.log(`Reconnecting... (attempt ${this.reconnectAttempts})`);
      this.connectWebSocket().catch(console.error);
    }, delay);
  }

  disconnectWebSocket() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  on(event: string, callback: (data: any) => void) {
    if (!this.wsListeners.has(event)) {
      this.wsListeners.set(event, new Set());
    }
    this.wsListeners.get(event)!.add(callback);
    
    return () => {
      this.wsListeners.get(event)?.delete(callback);
    };
  }

  private notifyListeners(event: string, data: any) {
    this.wsListeners.get(event)?.forEach(callback => callback(data));
  }

  sendWebSocketMessage(message: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }
}

export const api = new ApiClient();

// React Query keys for caching
export const queryKeys = {
  tokens: ['tokens'] as const,
  agents: ['agents'] as const,
  decisions: ['decisions'] as const,
  portfolio: ['portfolio'] as const,
  portfolioConfig: ['portfolio', 'config'] as const,
  agentPerformance: ['performance', 'agents'] as const,
  strategyPerformance: ['performance', 'strategies'] as const,
  validationStatus: ['validation', 'status'] as const,
  validationReport: ['validation', 'report'] as const,
  reconciliation: ['portfolio', 'reconciliation'] as const,
  heartbeat: ['heartbeat'] as const,
  uptime: ['uptime'] as const,
  snapshots: ['snapshots'] as const,
};