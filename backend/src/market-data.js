import { normalizeRugCheckReport } from "./security.js";

const RUGCHECK_BASE = "https://api.rugcheck.xyz/v1";
const GECKO_BASE = "https://api.geckoterminal.com/api/v2";
const SECURITY_TTL_MS = 10 * 60 * 1000;
const CHART_TTL_MS = 60 * 1000;
const POOL_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const TIMEFRAMES = Object.freeze({
  "1m": { timeframe: "minute", aggregate: 1 },
  "5m": { timeframe: "minute", aggregate: 5 },
  "15m": { timeframe: "minute", aggregate: 15 },
  "1h": { timeframe: "hour", aggregate: 1 },
  "4h": { timeframe: "hour", aggregate: 4 },
  "1d": { timeframe: "day", aggregate: 1 },
});

export class ProviderError extends Error {
  constructor(code, status = 502) {
    super(code);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
  }
}

export function isValidSolanaMint(value) {
  if (typeof value !== "string" || value.length < 32 || value.length > 44 || !/^[1-9A-HJ-NP-Za-km-z]+$/.test(value)) return false;
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let decoded = 0n;
  for (const char of value) decoded = decoded * 58n + BigInt(alphabet.indexOf(char));
  let bytes = 0;
  while (decoded > 0n) { decoded >>= 8n; bytes++; }
  for (const char of value) { if (char !== "1") break; bytes++; }
  return bytes === 32;
}

export function normalizeGeckoCandles(rows) {
  if (!Array.isArray(rows)) throw new ProviderError("malformed_response");
  const candles = new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [timestamp, open, high, low, close, volume] = row.map(Number);
    if (![timestamp, open, high, low, close, volume].every(Number.isFinite) || timestamp <= 0 || open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume < 0 || high < Math.max(open, close, low) || low > Math.min(open, close, high)) continue;
    const time = Math.floor(timestamp);
    candles.set(time, { time, open, high, low, close, volume });
  }
  return [...candles.values()].sort((a, b) => a.time - b.time);
}

function numeric(value) { const result = Number(value); return Number.isFinite(result) && result >= 0 ? result : 0; }
function cachePut(cache, key, value, now) {
  cache.delete(key);
  cache.set(key, { value, at: now });
  while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
}

export function createMarketData({ fetchImpl = globalThis.fetch, now = Date.now, timeoutMs = 8000 } = {}) {
  const securityCache = new Map();
  const chartCache = new Map();
  const poolCache = new Map();

  async function getJson(url) {
    let response;
    try { response = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": "SolanaHive/1.0" }, signal: AbortSignal.timeout(timeoutMs) }); }
    catch (error) {
      throw new ProviderError(error?.name === "TimeoutError" || error?.name === "AbortError" ? "provider_timeout" : "provider_unavailable", 503);
    }
    if (!response.ok) {
      if (response.status === 404) throw new ProviderError("report_or_pool_not_found", 404);
      if (response.status === 429) throw new ProviderError("provider_rate_limited", 503);
      throw new ProviderError("provider_unavailable", 503);
    }
    try { return await response.json(); }
    catch { throw new ProviderError("malformed_response", 502); }
  }

  async function getSecurity(mint) {
    if (!isValidSolanaMint(mint)) throw new ProviderError("invalid_mint", 400);
    const cached = securityCache.get(mint);
    const currentTime = now();
    if (cached && currentTime - cached.at < SECURITY_TTL_MS) return cached.value;
    try {
      const report = await getJson(`${RUGCHECK_BASE}/tokens/${encodeURIComponent(mint)}/report`);
      if (!report || typeof report !== "object" || Array.isArray(report) || typeof report.mint !== "string") throw new ProviderError("malformed_response", 502);
      if (report.mint !== mint) throw new ProviderError("mint_mismatch", 502);
      const normalized = normalizeRugCheckReport(report, new Date(currentTime).toISOString());
      if (!Array.isArray(report.risks) || !report.token || typeof report.token !== "object") throw new ProviderError("malformed_response", 502);
      cachePut(securityCache, mint, normalized, currentTime);
      return normalized;
    } catch (error) {
      if (cached) return { ...cached.value, status: "stale", lastError: error.code || "provider_unavailable" };
      return { status: "unavailable", source: "RugCheck", mint, error: error.code || "provider_unavailable" };
    }
  }

  async function resolvePool(mint) {
    const cached = poolCache.get(mint);
    if (cached && now() - cached.at < POOL_TTL_MS) return cached.value;
    const payload = await getJson(`${GECKO_BASE}/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`);
    const pools = payload?.data;
    if (!Array.isArray(pools)) throw new ProviderError("malformed_response", 502);
    const candidates = pools.map(item => {
      const attrs = item?.attributes || {};
      const relationships = item?.relationships || {};
      const base = relationships.base_token?.data?.id?.split("_").at(-1);
      const quote = relationships.quote_token?.data?.id?.split("_").at(-1);
      if (base !== mint && quote !== mint) return null;
      const liquidity = numeric(attrs.reserve_in_usd);
      const volume = numeric(attrs.volume_usd?.h24);
      if (!attrs.address || liquidity <= 0) return null;
      return { address: attrs.address, name: typeof attrs.name === "string" ? attrs.name : null, liquidity, volume, tokenSide: base === mint ? "base" : "quote" };
    }).filter(Boolean).sort((a, b) => b.liquidity - a.liquidity || b.volume - a.volume);
    const pool = candidates[0] || null;
    if (pool) cachePut(poolCache, mint, pool, now());
    return pool;
  }

  async function getChart(mint, timeframe) {
    if (!isValidSolanaMint(mint)) throw new ProviderError("invalid_mint", 400);
    const mapping = TIMEFRAMES[timeframe];
    if (!mapping) throw new ProviderError("invalid_timeframe", 400);
    const key = `${mint}:${timeframe}`;
    const cached = chartCache.get(key);
    const currentTime = now();
    if (cached && currentTime - cached.at < CHART_TTL_MS) return cached.value;
    try {
      const pool = await resolvePool(mint);
      if (!pool) {
        const empty = { mint, timeframe, candles: [], unavailable: true, source: "GeckoTerminal", updatedAt: new Date(currentTime).toISOString() };
        return cached ? { ...cached.value, stale: true, unavailable: false } : empty;
      }
      const url = new URL(`${GECKO_BASE}/networks/solana/pools/${encodeURIComponent(pool.address)}/ohlcv/${mapping.timeframe}`);
      url.searchParams.set("aggregate", String(mapping.aggregate));
      url.searchParams.set("limit", "500");
      url.searchParams.set("currency", "usd");
      url.searchParams.set("token", pool.tokenSide);
      const payload = await getJson(url.toString());
      const candles = normalizeGeckoCandles(payload?.data?.attributes?.ohlcv_list);
      const response = { mint, timeframe, candles, source: "GeckoTerminal", poolName: pool.name || undefined, poolAddress: pool.address, updatedAt: new Date(currentTime).toISOString(), unavailable: candles.length === 0 };
      cachePut(chartCache, key, response, currentTime);
      return response;
    } catch (error) {
      if (cached) return { ...cached.value, stale: true, lastError: error.code || "provider_unavailable" };
      if (error.code === "report_or_pool_not_found") return { mint, timeframe, candles: [], source: "GeckoTerminal", unavailable: true, updatedAt: new Date(currentTime).toISOString() };
      throw error;
    }
  }

  return { getSecurity, getChart };
}

export { TIMEFRAMES as GECKO_TIMEFRAMES };
