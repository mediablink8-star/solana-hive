export interface Token {
  mint: string;
  symbol: string;
  name: string;
  price: number;
  liquidity: number | null;
  updated_at: string;
  volume24h?: number;
  priceChange24h?: number;
  holders?: number;
  holderCount?: number;
  marketCap?: number;
  fdv?: number;
  priceSol?: number;
  solUsd?: number;
  organicScore?: number;
  isVerified?: boolean;
  source?: string;
  marketDataStatus?: 'verified' | 'unverified' | 'awaiting_market_data';
  discoveryStatus?: string;
  dexId?: string;
  pairAddress?: string | null;
  txns24h?: { buys?: number; sells?: number };
  first_seen_at?: string;
  detected_at?: string;
  audit?: {
    mintAuthorityDisabled?: boolean;
    freezeAuthorityDisabled?: boolean;
    topHoldersPercentage?: number;
    devBalancePercentage?: number;
    devMints?: number;
    devMigrations?: number;
  };
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  status: 'idle' | 'analyzing' | 'communicating' | 'approving' | 'rejecting' | 'executing';
  currentTask?: string;
  latestFindings?: string;
  lastActivity: string;
}

export interface AgentDecision {
  id: number;
  mint: string;
  agent: string;
  findings: string;
  confidence: number;
  recommendation: 'BUY' | 'HOLD' | 'REJECT';
  created_at: string;
}

export interface AgentChat {
  id: number;
  agent: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'decision' | 'trade' | 'analysis';
  relatedMint: string | null;
  timestamp: string;
}

export interface Position {
  id: number;
  mint: string;
  symbol?: string;
  qty: number;
  entry_price: number;
  sol_invested: number;
  status: 'open' | 'closed';
  created_at: string;
  exit_price?: number;
  exit_qty?: number;
  current_price?: number;
  unrealized_pnl?: number;
  unrealized_pnl_pct?: number;
  realized_pnl?: number;
  market_value?: number;
  original_qty?: number;
  entry_fee?: number;
  exit_fee?: number;
  closed_at?: string;
  mark_status?: 'available' | 'unavailable' | 'stale';
}

export interface PortfolioConfig {
  id: number;
  balance: number;
  max_positions: number;
  max_alloc: number;
  stop_loss: number;
  take_profit: number;
  initial_balance?: number;
}

export interface Portfolio {
  config: PortfolioConfig;
  openPositions: Position[];
}

export interface PerformanceMetrics {
  totalRealizedPnl: number;
  totalUnrealizedPnl: number;
  netROI: number;
  winRate: number;
  avgProfit: number;
  avgLoss: number;
  maxDrawdown: number;
  profitFactor: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  feesPaid: number;
  slippageCost: number;
  unrealizedComplete?: boolean;
}

export interface AgentPerformance {
  agent: string;
  totalRecommendations: number;
  buyRecommendations: number;
  holdRecommendations: number;
  rejectRecommendations: number;
  successfulPredictions: number | null;
  failedPredictions: number | null;
  avgReturn: number | null;
  avgReturnAfterFees: number | null;
  accuracyByCondition: Record<string, number> | null;
  strategyPerformance: Record<string, number> | null;
  dataStatus?: 'measured' | 'not_measured';
}

export interface StrategyPerformance {
  name: string;
  totalTrades: number;
  winRate: number;
  avgReturn: number;
  maxDrawdown: number;
  profitFactor: number;
  sharpeRatio: number;
}

export interface ValidationStatus {
  start: string;
  tokens: number;
  now: string;
}

export interface ValidationReport {
  tokens: number;
  decisions: number;
  positions: number;
  generatedAt: string;
}

export interface Heartbeat {
  lastHeartbeat: string | null;
}

export interface Uptime {
  uptimeMs: number;
  start: string;
  now: string;
}

export interface PortfolioReconciliation {
  balance: number;
  ledger: LedgerEntry[];
  openCost?: number;
  openMarketValue?: number | null;
  unpricedPositions?: number;
  ledgerNet?: number;
  reconciled?: boolean;
}

export interface LedgerEntry {
  id: number;
  type: string;
  amount: number;
  balance: number;
  created_at: string;
}

export interface Snapshot {
  id: number;
  ts: string;
  balance: number;
  equity?: number;
  drawdown?: number;
  pnl?: number;
  unrealizedPnl?: number;
  tokens: number;
  positions: number;
  unpricedPositions?: number;
}

export interface WebSocketMessage {
  type: 'welcome' | 'token_discovered' | 'analysis_started' | 'analysis_complete' | 'decision_made' | 'trade_executed' | 'position_update' | 'risk_alert' | 'heartbeat';
  payload: any;
  timestamp: string;
}

export interface SpiderNode {
  id: string;
  name: string;
  role: string;
  position: [number, number, number];
  state: 'idle' | 'active' | 'thinking' | 'communicating' | 'approving' | 'rejecting' | 'executing';
  connections: string[];
  color: string;
  pulseIntensity: number;
}

export interface SpiderEdge {
  source: string;
  target: string;
  particles: Particle[];
  intensity: number;
}

export interface Particle {
  id: string;
  progress: number;
  speed: number;
  color: string;
  size: number;
}

export type TabId = 
  | 'command-center'
  | 'hive-network'
  | 'agent-hq'
  | 'live-chat'
  | 'token-scanner'
  | 'token-intelligence'
  | 'open-positions'
  | 'trade-history'
  | 'portfolio-analytics'
  | 'risk-management'
  | 'wallet'
  | 'strategy-lab'
  | 'system-logs'
  | 'validation-progress'
  | 'settings';

export interface TabConfig {
  id: TabId;
  label: string;
  icon: string;
  description: string;
}