import{calculatePositionSize,calculatePipDistance}from"./accounting.js";
import{fromScaled,toScaled}from"./decimal.js";
import{normalizeQuote}from"./market-data.js";
export const DEFAULT_FOREX_RISK=Object.freeze({riskPerTradePct:"0.005",maxDailyLossPct:"0.02",maxDrawdownPct:"0.08",maxOpenPositions:3,maxQuoteAgeMs:30000,maxCurrencyExposureUnits:200000});
export function authorizeForexOrder({order,instrument,quote,account,openPositions=[],riskConfig={},now=Date.now()}){
const cfg={...DEFAULT_FOREX_RISK,...riskConfig},reject=reason=>({ok:false,approved:false,reason});
if(!order||!instrument||!account)return reject("Order, instrument and account are required");
if(account.tradingPaused===true)return reject("Forex paper trading is paused");
if(account.liveTradingEnabled===true||order.mode==="live")return reject("Live trading is disabled in this migration");
if(!["buy","sell"].includes(order.side))return reject("Order side must be buy or sell");
if(order.symbol!==instrument.symbol)return reject("Order instrument mismatch");
if(!Number.isSafeInteger(Number(order.units))||Number(order.units)<=0)return reject("Order units must be a positive integer");
if(openPositions.length>=Number(cfg.maxOpenPositions))return reject("Maximum open positions reached");
let q;try{q=normalizeQuote(quote,{now,maxAgeMs:Number(cfg.maxQuoteAgeMs)});}catch(e){return reject(e.message);}
if(q.symbol!==instrument.symbol)return reject("Quote instrument mismatch");
let equity,initial,daily,peak;try{equity=toScaled(account.equity,"equity");initial=toScaled(account.initialBalance??account.equity,"initialBalance");daily=toScaled(account.dailyRealizedPnl??"0","dailyRealizedPnl");peak=toScaled(account.peakEquity??account.equity,"peakEquity");}catch(e){return reject(e.message);}
if(equity<=0n||initial<=0n||peak<=0n)return reject("Account balances must be positive");
if(daily<=-(initial*toScaled(cfg.maxDailyLossPct)/100000000n))return reject("Daily loss limit reached");
if(peak-equity>=peak*toScaled(cfg.maxDrawdownPct)/100000000n)return reject("Maximum equity drawdown reached");
const entry=order.side==="buy"?q.ask:q.bid,stop=Number(order.stopLoss);
const accountCurrency=String(account.currency||"USD").toUpperCase();
const quoteToAccountRate=instrument.quoteCurrency===accountCurrency?"1":String(order.quoteToAccountRate||"");
if(!quoteToAccountRate)return reject("A verified "+instrument.quoteCurrency+" to "+accountCurrency+" conversion rate is required");
try{if(toScaled(quoteToAccountRate,"quoteToAccountRate")<=0n)return reject("Quote-to-account conversion rate must be positive");}catch(e){return reject(e.message);}
if(!Number.isFinite(stop)||stop<=0)return reject("A valid stop loss is mandatory");
if((order.side==="buy"&&stop>=entry)||(order.side==="sell"&&stop<=entry))return reject("Stop loss is on the wrong side of entry");
let pips,size;try{pips=calculatePipDistance({fromPrice:entry,toPrice:stop,pipSize:instrument.pipSize});size=calculatePositionSize({riskAmount:String(Number(equity)/100000000*Number(cfg.riskPerTradePct)),stopPips:pips,pipSize:instrument.pipSize,quoteToAccountRate,minUnits:instrument.minUnits,stepUnits:instrument.stepUnits,contractSize:instrument.contractSize});}catch(e){return reject(e.message);}
if(!size.units)return reject(size.reason||"Position size below minimum");
if(Number(order.units)>size.units)return reject("Requested units exceed deterministic risk-based size");
const exposure=new Map();for(const p of openPositions){const pair=String(p.symbol||"").split("/");if(pair.length!==2)continue;const qty=Number(p.units)*(p.side==="buy"?1:-1);exposure.set(pair[0],(exposure.get(pair[0])||0)+qty);exposure.set(pair[1],(exposure.get(pair[1])||0)-qty*Number(p.markPrice||1));}
const signed=Number(order.units)*(order.side==="buy"?1:-1);exposure.set(instrument.baseCurrency,(exposure.get(instrument.baseCurrency)||0)+signed);exposure.set(instrument.quoteCurrency,(exposure.get(instrument.quoteCurrency)||0)-signed*entry);
for(const [currency,amount]of exposure)if(Math.abs(amount)>Number(cfg.maxCurrencyExposureUnits))return reject("Currency exposure limit exceeded: "+currency);
const actualRisk=Number(size.riskPerUnit)*Number(order.units);
return{ok:true,approved:true,symbol:instrument.symbol,side:order.side,units:Number(order.units),maxApprovedUnits:size.units,entryReference:entry,stopLoss:stop,stopPips:Number(pips),estimatedRisk:String(actualRisk),riskPctOfEquity:actualRisk/(Number(equity)/100000000)*100,quoteTimestamp:q.timestamp,mode:"paper"};
}
