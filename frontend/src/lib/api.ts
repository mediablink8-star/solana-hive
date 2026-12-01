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

export interface AgentChat {
  id: number;
  agent: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'decision' | 'trade' | 'analysis';
  relatedMint: string | null;
  timestamp: string;
}

export interface WSMessage {
  type: string;
  payload: any;
  timestamp: string;
}

// All browser requests use the same-origin Next.js proxy. Credentials stay server-side.
const API_BASE = '/api/backend';

export interface TokenChartCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TokenChartResponse {
  mint: string;
  poolAddress: string | null;
  poolName: string | null;
  timeframe: string;
  source: string;
  updatedAt: string;
  stale?: boolean;
  fallback?: boolean;
  candles: TokenChartCandle[];
}

export interface RugCheckSecurityReport {
  status: 'ok' | 'stale' | 'unavailable';
  source?: string;
  checkedAt?: string;
  lastError?: string;
  error?: string;
  mint?: string;
  tokenProgram?: string | null;
  mintAuthorityDisabled?: boolean | null;
  freezeAuthorityDisabled?: boolean | null;
  topHoldersPercentage?: number | null;
  holderCount?: number | null;
  liquidityUsd?: number | null;
  normalizedScore?: number | null;
  rawScore?: number | null;
  risks?: Array<{ name: string; level: string; description: string; score: number | null }>;
  tokenMetaMutable?: boolean | null;
  tokenExtensions?: string[];
  insiderNetworksDetected?: number | null;
  insiderNetworkCount?: number | null;
  creatorTokenCount?: number | null;
  markets?: Array<{ marketType: string | null; lpLockedPct: number | null }>;
}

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

export interface RiskStatus {
  canOpenTrade: boolean;
  blockedReasons: string[];
  tradingPaused: boolean;
  dailyNetPnl: number;
  weeklyNetPnl: number;
  dailyLossLimitSol: number;
  weeklyLossLimitSol: number;
  dailyLimitHit: boolean;
  weeklyLimitHit: boolean;
  consecutiveLosses: number;
  cooldownActive: boolean;
  cooldownUntil: string | null;
  openPositions: number;
  maxPositions: number;
  openExposure: number;
  maxExposure: number;
  unpricedOpenPositions: number;
  maxRiskPerTrade: number;
}
export interface SystemReadiness {
  paperTradingOnly: boolean;
  liveExecutionEnabled: boolean;
  agentRuntime: string;
  externalAgentBridgeConfigured: boolean;
  durableStorageConfirmed: boolean;
  storageMode: string;
  providerScanIntervalMs: number;
  generatedAt: string;
}

class ApiClient {
  private baseUrl: string;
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
  async getTokenSecurity(mint: string): Promise<{ mint: string; security: RugCheckSecurityReport; analysis: unknown }> {
    return this.request<{ mint: string; security: RugCheckSecurityReport; analysis: unknown }>(`/token-security/${encodeURIComponent(mint)}`);
  }

  async getTokenChart(mint: string, timeframe: string): Promise<TokenChartResponse> {
    return this.request<TokenChartResponse>(`/chart/${encodeURIComponent(mint)}?timeframe=${encodeURIComponent(timeframe)}`);
  }


  async getScannerStatus(): Promise<ScannerStatus> {
    return this.request<ScannerStatus>('/scanner/status');
  }

  async getEvents(limit = 200): Promise<SystemEvent[]> {
    return this.request<SystemEvent[]>(`/events?limit=${limit}`);
  }

  async getTradeHistory(): Promise<Position[]> {
    return this.request<Position[]>('/trade-history');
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

  async getAgentChats(limit = 200): Promise<AgentChat[]> {
    return this.request<AgentChat[]>(`/agents/chat?limit=${limit}`);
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

  async getRiskStatus(): Promise<RiskStatus> {
    return this.request<RiskStatus>('/risk/status');
  }
  async getSystemReadiness(): Promise<SystemReadiness> {
    return this.request<SystemReadiness>('/system/readiness');
  }
  async killSwitch(reason = 'Manual pause from Risk Management'): Promise<{ ok: boolean; tradingPaused: boolean }> {
    return this.request('/kill-switch', { method:'POST', body:JSON.stringify({ reason }) });
  }
  async resumePaperTrading(): Promise<{ ok: boolean; tradingPaused: boolean }> {
    return this.request('/resume-trading', { method:'POST', body:JSON.stringify({ confirmation:'RESUME PAPER TRADING' }) });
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