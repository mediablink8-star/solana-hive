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

export interface OpenBotMessage {
  id: string;
  agentId: string;
  text: string;
  status: 'queued' | 'sending' | 'completed' | 'failed';
  answer: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OpenBotBridgeHealth {
  configured: boolean;
  connected: boolean;
  lastSeenAt: string | null;
}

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

export interface RiskStatus {
  totalExposurePct: number;
  positionCount: number;
  maxPositions: number;
  maxAllocPct: number;
  stopLossPct: number;
  takeProfitPct: number;
  breached: boolean;
  breachedRules: string[];
  canOpenTrade: boolean;
  tradingPaused: boolean;
  maxRiskPerTrade: number | null;
  dailyLossLimitSol: number | null;
  dailyNetPnl: number | null;
  weeklyLossLimitSol: number | null;
  weeklyNetPnl: number | null;
  openExposure: number;
  maxExposure: number;
  blockedReasons: string[];
}

export interface SystemReadiness {
  paperTradingOnly: boolean;
  liveExecutionEnabled: boolean;
  agentRuntime: string;
  externalAgentBridgeConfigured: boolean;
  durableStorageConfirmed: boolean;
}

export interface RugCheckSecurityReport {
  status: 'ok' | 'stale' | 'unavailable';
  error?: string;
  lastError?: string;
  checkedAt?: string;
  rawScore?: number;
  normalizedScore?: number;
  tokenProgram?: string;
  mintAuthorityDisabled?: boolean | null;
  freezeAuthorityDisabled?: boolean | null;
  topHoldersPercentage?: number;
  holderCount?: number;
  liquidityUsd?: number;
  insiderNetworksDetected?: number;
  tokenMetaMutable?: boolean | null;
  creatorTokenCount?: number;
  tokenExtensions?: string[];
  markets?: Array<{ marketType?: string; lpLockedPct?: number }>;
  risks?: Array<{ name: string; level: 'danger' | 'warn' | 'info'; description?: string }>;
}

export interface TokenChartResponse {
  mint: string;
  timeframe: string;
  candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
  fallback?: boolean;
  stale?: boolean;
  source?: string;
  poolName?: string;
  poolAddress?: string;
  updatedAt?: string;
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

  async getOpenBotHealth(): Promise<OpenBotBridgeHealth> {
    return this.request<OpenBotBridgeHealth>('/openbot/health');
  }

  async getOpenBotStatus(chatKey: string): Promise<OpenBotBridgeHealth> {
    return this.request<OpenBotBridgeHealth>('/openbot/status', { headers: { 'X-OpenBot-Chat-Key': chatKey } });
  }

  async getOpenBotMessages(chatKey: string, limit = 50): Promise<OpenBotMessage[]> {
    return this.request<OpenBotMessage[]>(`/openbot/messages?limit=${limit}`, { headers: { 'X-OpenBot-Chat-Key': chatKey } });
  }

  async sendOpenBotMessage(chatKey: string, text: string, requestId: string): Promise<OpenBotMessage> {
    return this.request<OpenBotMessage>('/openbot/messages', {
      method: 'POST',
      headers: { 'X-OpenBot-Chat-Key': chatKey },
      body: JSON.stringify({ text, requestId }),
    });
  }

  // Decisions
  async getDecisions(limit = 200): Promise<AgentDecision[]> {
    return this.request<AgentDecision[]>(`/decisions?limit=${limit}`);
  }

  async runAnalysisCycle(mint: string) {
    return this.request<{ ok: boolean; queued: boolean; status: string; cycleId: string; mint: string; agents: number }>('/analysis-cycle', {
      method: 'POST',
      body: JSON.stringify({ mint }),
    });
  }

  async getOpenBotDecisionCycle(cycleId: string) {
    return this.request<{
      id: string; mint: string; status: string; phase: string;
      agents: Array<{ id: string; name: string; role: string; status: string; recommendation: string | null }>;
      votes?: Array<{ agent: string; role: string; recommendation: string; confidence: number; findings: string }>;
      finalVote?: { recommendation: string; confidence: number; findings: string };
      trade?: { executed: boolean; status: string; reason?: string; amount?: number };
      error?: string;
    }>('/openbot/decision-cycles/' + encodeURIComponent(cycleId));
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

  async getSystemReadiness(): Promise<{
    paperTradingOnly: boolean;
    liveExecutionEnabled: boolean;
    agentRuntime: string;
    externalAgentBridgeConfigured: boolean;
    durableStorageConfirmed: boolean;
  }> {
    try {
      const [health, agents] = await Promise.all([
        this.request<{ status: string; time: string; durableStorageConfirmed?: boolean }>('/health'),
        this.request<{ id: string; name: string; role: string; status: string }[]>('/agents'),
      ]);
      let bridgeReady = false;
      try {
        const bridge = await this.getOpenBotHealth();
        bridgeReady = bridge.configured && bridge.connected;
      } catch {
        bridgeReady = false;
      }
      return {
        paperTradingOnly: true,
        liveExecutionEnabled: false,
        agentRuntime: agents.length > 0 ? 'BACKEND_REGISTRY' : 'NOT_CONFIGURED',
        externalAgentBridgeConfigured: bridgeReady,
        durableStorageConfirmed: health.durableStorageConfirmed === true,
      };
    } catch {
      return {
        paperTradingOnly: true,
        liveExecutionEnabled: false,
        agentRuntime: 'UNKNOWN',
        externalAgentBridgeConfigured: false,
        durableStorageConfirmed: false,
      };
    }
  }

  async getRiskStatus(): Promise<RiskStatus> {
    try {
      const [portfolio, config] = await Promise.all([
        this.request<{ config: { initial_balance: number; max_positions: number; max_alloc: number; stop_loss: number; take_profit: number }; openPositions: any[] }>('/portfolio'),
        this.request<{ initial_balance: number; max_positions: number; max_alloc: number; stop_loss: number; take_profit: number }>('/portfolio/config'),
      ]);
      
      const initialCapital = config.initial_balance || 0;
      const deployed = portfolio.config.initial_balance * config.max_alloc; // approximate
      const exposurePct = initialCapital > 0 ? deployed / initialCapital * 100 : 0;
      const openExposure = deployed;
      const maxExposure = initialCapital;
      
      return {
        totalExposurePct: exposurePct,
        positionCount: portfolio.openPositions.length,
        maxPositions: config.max_positions,
        maxAllocPct: config.max_alloc * 100,
        stopLossPct: config.stop_loss * 100,
        takeProfitPct: config.take_profit * 100,
        breached: false,
        breachedRules: [],
        canOpenTrade: true,
        tradingPaused: false,
        maxRiskPerTrade: initialCapital * 0.005,
        dailyLossLimitSol: initialCapital * 0.02,
        dailyNetPnl: 0,
        weeklyLossLimitSol: initialCapital * 0.05,
        weeklyNetPnl: 0,
        openExposure,
        maxExposure,
        blockedReasons: [],
      };
    } catch {
      return {
        totalExposurePct: 0,
        positionCount: 0,
        maxPositions: 5,
        maxAllocPct: 10,
        stopLossPct: 15,
        takeProfitPct: 30,
        breached: false,
        breachedRules: [],
        canOpenTrade: true,
        tradingPaused: false,
        maxRiskPerTrade: null,
        dailyLossLimitSol: null,
        dailyNetPnl: null,
        weeklyLossLimitSol: null,
        weeklyNetPnl: null,
        openExposure: 0,
        maxExposure: 0,
        blockedReasons: [],
      };
    }
  }

  async resumePaperTrading(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('/resume-paper-trading', { method: 'POST' });
  }

  async killSwitch(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('/kill-switch', { method: 'POST' });
  }

  async getTokenSecurity(mint: string): Promise<{ security: RugCheckSecurityReport }> {
    return this.request<{ security: RugCheckSecurityReport }>(`/score/${mint}/security`);
  }

  async getTokenChart(mint: string, timeframe: string): Promise<TokenChartResponse> {
    return this.request<TokenChartResponse>(`/chart/${mint}?tf=${timeframe}`);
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