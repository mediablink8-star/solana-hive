export const DEFAULT_MAX_QUOTE_AGE_MS=30000;
export function normalizeQuote(input,{now=Date.now(),maxAgeMs=DEFAULT_MAX_QUOTE_AGE_MS}={}){
if(!input||typeof input!=="object"||Array.isArray(input))throw new TypeError("Quote must be an object");
const symbol=String(input.symbol||"").trim().toUpperCase(),bid=Number(input.bid),ask=Number(input.ask),timestamp=Date.parse(input.timestamp||""),source=String(input.source||"").trim();
if(!symbol)throw new TypeError("Quote symbol is required");
if(!Number.isFinite(bid)||bid<=0||!Number.isFinite(ask)||ask<=0)throw new TypeError("Quote bid and ask must be positive finite prices");
if(ask<bid)throw new TypeError("Crossed quote rejected: ask is below bid");
if(!Number.isFinite(timestamp))throw new TypeError("Quote timestamp must be valid");
if(timestamp>now+5000)throw new TypeError("Future-dated quote rejected");
if(now-timestamp>maxAgeMs)throw new TypeError("Stale quote rejected");
if(!source)throw new TypeError("Quote source is required");
const quoteToAccountRate=input.quoteToAccountRate==null?null:String(input.quoteToAccountRate);\nif(quoteToAccountRate!==null&&(!Number.isFinite(Number(quoteToAccountRate))||Number(quoteToAccountRate)<=0))throw new TypeError("Quote-to-account conversion rate must be positive");\nreturn Object.freeze({symbol,bid,ask,mid:(bid+ask)/2,spread:ask-bid,timestamp:new Date(timestamp).toISOString(),source,quoteToAccountRate});
}
export function createMarketDataProvider({getQuote}){if(typeof getQuote!=="function")throw new TypeError("A getQuote provider function is required");return Object.freeze({async getQuote(symbol,options={}){const raw=await getQuote(String(symbol).toUpperCase(),options);return normalizeQuote({...raw,symbol:String(symbol).toUpperCase()},options);}});}
