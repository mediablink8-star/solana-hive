import crypto from"node:crypto";
import{getInstrument,listInstruments}from"./instruments.js";
import{normalizeQuote}from"./market-data.js";
import{authorizeForexOrder}from"./risk.js";
import{executePaperClose,executePaperOrder}from"./execution/paper-broker.js";
import{calculateUnrealizedPnl}from"./accounting.js";
import{getForexSessionState}from"./sessions.js";
import{fromScaled,toScaled}from"./decimal.js";
function maxBig(a,b){return a>b?a:b;}
export function createForexPaperTradingService({store,marketDataProvider,enabled=false,riskConfig={},executionConfig={},clock=()=>Date.now()}={}){
if(!store||typeof store.transact!=="function"||typeof store.getState!=="function")throw new TypeError("Forex paper store is required");
const provider=marketDataProvider,ready=store.storageConfirmed===true&&provider?.configured===true,active=enabled===true&&ready&&typeof provider?.streamQuotes==="function";
const latestQuotes=new Map();
function reject(reason){return{ok:false,reason};}
async function refreshState(state,now=Date.now()){
const today=new Date(now).toISOString().slice(0,10);
if(state.account.dailyPnlDate!==today){state.account.dailyPnlDate=today;state.account.dailyRealizedPnl="0";}
let unrealized=0n;
for(const position of state.positions.filter(p=>p.status==="open")){
const instrument=getInstrument(position.symbol);if(!instrument)throw new Error("Open position references an unsupported instrument");
const cached=latestQuotes.get(instrument.symbol),raw=cached&&now-Date.parse(cached.timestamp)<=30000?cached:await provider.getQuote(instrument.symbol),quote=normalizeQuote(raw,{now});
const conversion=instrument.quoteCurrency===String(state.account.currency||"USD").toUpperCase()?"1":String(quote.quoteToAccountRate||"");
if(!conversion)throw new Error("Missing current conversion rate for "+instrument.quoteCurrency+" to "+state.account.currency);
const mark=position.side==="buy"?quote.bid:quote.ask;
const pnl=calculateUnrealizedPnl({side:position.side,units:position.units,entryPrice:position.entryPrice,markPrice:String(mark),quoteToAccountRate:conversion});
unrealized+=toScaled(pnl);position.markPrice=String(mark);position.quoteToAccountRate=conversion;position.markedAt=quote.timestamp;
}
state.account.equity=fromScaled(toScaled(state.account.balance)+unrealized);
state.account.dailyNetPnl=fromScaled(toScaled(state.account.dailyRealizedPnl)+unrealized);
state.account.peakEquity=fromScaled(maxBig(toScaled(state.account.peakEquity),toScaled(state.account.equity)));
state.account.freeMargin=fromScaled(toScaled(state.account.equity)-toScaled(state.account.marginUsed));
return{unrealizedPnl:fromScaled(unrealized),equity:state.account.equity};
}
async function refreshAccount(){
if(!store.storageConfirmed)return reject("Forex paper storage is not operator-confirmed");
const now=clock(),tx=await store.transact(state=>refreshState(state,now));
return{ok:true,account:tx.state.account,positions:tx.state.positions.filter(p=>p.status==="open")};
}
async function setTradingPaused(paused){
if(paused!==true&&paused!==false)return reject("paused must be a boolean");
if(!paused&&!active)return reject("Paper trading cannot resume: enable FOREX_PAPER_TRADING_ENABLED and FOREX_STRATEGY_APPROVED, confirm persistent storage, configure OANDA practice data and its price stream");
const tx=await store.transact(state=>{state.account.tradingPaused=paused;return{ok:true,paused};});
return tx.result;
}
async function previewOrder(input){
if(!active)return reject("Paper trading preview requires configured practice data, streaming and confirmed storage");
const instrument=getInstrument(input?.symbol);if(!instrument)return reject("Unsupported forex instrument");
const now=clock();let raw;try{raw=await provider.getQuote(instrument.symbol);}catch(e){return reject("Market-data provider error: "+e.message);}
let quote;try{quote=normalizeQuote(raw,{now});}catch(e){return reject(e.message);}
const tx=await store.transact(async state=>{
if(state.account.tradingPaused)return reject("Forex paper trading is paused by the kill switch");
await refreshState(state,now);
const order={...input,symbol:instrument.symbol,units:instrument.minUnits,mode:"paper",quoteToAccountRate:input.quoteToAccountRate||quote.quoteToAccountRate||undefined};
const risk=authorizeForexOrder({order,instrument,quote,account:state.account,openPositions:state.positions.filter(p=>p.status==="open"),riskConfig,now});
if(!risk.ok)return reject(risk.reason);
return{ok:true,...risk,quote,accountCurrency:state.account.currency};
});
return tx.result;
}
async function placeOrder(input){
if(!active)return reject("Autonomous paper execution is disabled by configuration or storage/provider readiness");
const instrument=getInstrument(input?.symbol);if(!instrument)return reject("Unsupported forex instrument");const now=clock();if(!getForexSessionState(new Date(now)).marketOpen)return reject("Forex market is closed");
const key=String(input?.idempotencyKey||"").trim();if(key.length<12)return reject("A stable idempotencyKey of at least 12 characters is required");
let raw;try{raw=await provider.getQuote(instrument.symbol);}catch(e){return reject("Market-data provider error: "+e.message);}
let quote;try{quote=normalizeQuote(raw,{now});}catch(e){return reject(e.message);}
const tx=await store.transact(async state=>{
const duplicate=state.orders.find(o=>o.idempotencyKey===key);if(duplicate)return{ok:true,duplicate:true,order:duplicate};
if(state.account.tradingPaused)return reject("Forex paper trading is paused by the kill switch");
await refreshState(state,now);
const order={...input,symbol:instrument.symbol,mode:"paper",quoteToAccountRate:input.quoteToAccountRate||quote.quoteToAccountRate||undefined};
const risk=authorizeForexOrder({order,instrument,quote,account:state.account,openPositions:state.positions.filter(p=>p.status==="open"),riskConfig,now});
if(!risk.ok)return reject(risk.reason);
const fill=executePaperOrder({order,instrument,quote,riskApproval:risk,account:state.account,executionConfig,now});
if(!fill.accepted)return reject(fill.reason);
const fee=toScaled(fill.commission),margin=toScaled(fill.requiredMargin);
state.account.balance=fromScaled(toScaled(state.account.balance)-fee);state.account.marginUsed=fromScaled(toScaled(state.account.marginUsed)+margin);
state.account.dailyRealizedPnl=fromScaled(toScaled(state.account.dailyRealizedPnl)-fee);
const position={id:crypto.randomUUID(),orderId:fill.orderId,symbol:instrument.symbol,side:fill.side,units:fill.units,entryPrice:String(fill.fillPrice),stopLoss:String(fill.stopLoss),takeProfit:fill.takeProfit==null?null:String(fill.takeProfit),margin:fill.requiredMargin,entryCommission:fill.commission,quoteToAccountRate:risk.quoteToAccountRate,markPrice:String(fill.fillPrice),status:"open",openedAt:fill.filledAt,markedAt:fill.quoteTimestamp};
const storedOrder={...fill,idempotencyKey:key,positionId:position.id};
state.positions.push(position);state.orders.push(storedOrder);
state.ledger.push({id:crypto.randomUUID(),type:"entry",positionId:position.id,orderId:fill.orderId,commission:fill.commission,amount:"-"+fill.commission,createdAt:fill.filledAt});
await refreshState(state,now);
return{ok:true,order:storedOrder,position,risk,account:state.account};
});
return tx.result;
}
async function closePosition({positionId,units,idempotencyKey,quoteOverride=null}){
if(!store.storageConfirmed||!provider?.configured)return reject("Paper close requires confirmed storage and OANDA practice market data");
const now=clock(),key=String(idempotencyKey||"").trim();if(key.length<12)return reject("A stable close idempotencyKey is required");
const before=store.getState(),existing=before.orders.find(o=>o.idempotencyKey===key);if(existing)return{ok:true,duplicate:true,order:existing};const candidate=before.positions.find(p=>p.id===positionId&&p.status==="open");if(!candidate)return reject("Open paper position not found");
const instrument=getInstrument(candidate.symbol);let raw;try{raw=quoteOverride||await provider.getQuote(instrument.symbol);}catch(e){return reject("Market-data provider error: "+e.message);}
let quote;try{quote=normalizeQuote(raw,{now});}catch(e){return reject(e.message);}
const tx=await store.transact(async state=>{
const duplicate=state.orders.find(o=>o.idempotencyKey===key);if(duplicate)return{ok:true,duplicate:true,order:duplicate};
const position=state.positions.find(p=>p.id===positionId&&p.status==="open");if(!position)return reject("Open paper position no longer exists");
const fill=executePaperClose({position,instrument,quote,units,account:state.account,executionConfig,idempotencyKey:key,now});
if(!fill.accepted)return reject(fill.reason);
const oldUnits=Number(position.units),closedUnits=fill.units;
position.units=oldUnits-closedUnits;position.margin=fromScaled(toScaled(position.margin)-toScaled(fill.marginRelease));
position.lastExitPrice=fill.fillPrice;position.updatedAt=fill.closedAt;
if(position.units===0){position.status="closed";position.closedAt=fill.closedAt;}
state.account.balance=fromScaled(toScaled(state.account.balance)+toScaled(fill.netPnl));
state.account.dailyRealizedPnl=fromScaled(toScaled(state.account.dailyRealizedPnl)+toScaled(fill.netPnl));
state.account.marginUsed=fromScaled(toScaled(state.account.marginUsed)-toScaled(fill.marginRelease));
const storedOrder={...fill,idempotencyKey:key};state.orders.push(storedOrder);
state.ledger.push({id:crypto.randomUUID(),type:"exit",positionId,orderId:fill.orderId||null,grossPnl:fill.grossPnl,commission:fill.commission,netPnl:fill.netPnl,units:closedUnits,createdAt:fill.closedAt});
await refreshState(state,now);
return{ok:true,order:storedOrder,position,account:state.account};
});
return tx.result;
}
async function monitorOpenPositions(){
if(!ready)return reject("Paper monitor requires confirmed storage and OANDA practice data");
const now=clock(),snapshot=store.getState(),results=[];
if(!snapshot.positions.some(p=>p.status==="open"))return{ok:true,results};
for(const position of snapshot.positions.filter(p=>p.status==="open")){
const instrument=getInstrument(position.symbol);let quote;
try{quote=normalizeQuote(await provider.getQuote(position.symbol),{now});}catch(e){results.push({positionId:position.id,ok:false,reason:e.message});continue;}
const mark=position.side==="buy"?quote.bid:quote.ask;
const stop=position.side==="buy"?Number(mark)<=Number(position.stopLoss):Number(mark)>=Number(position.stopLoss);
const take=position.takeProfit!=null&&(position.side==="buy"?Number(mark)>=Number(position.takeProfit):Number(mark)<=Number(position.takeProfit));
if(stop||take){
const result=await closePosition({positionId:position.id,units:position.units,idempotencyKey:"auto-exit-"+position.id+"-"+quote.timestamp});
results.push({positionId:position.id,trigger:stop?"stop_loss":"take_profit",...result});
}
}
await refreshAccount();return{ok:true,results};
}
function startMonitor({intervalMs=5000}={}){
if(!ready)return()=>{};
let stopped=false,controller=null,lastRefresh=0;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function runStream(){
const symbols=listInstruments().map(x=>x.symbol);
while(!stopped){
controller=new AbortController();
try{
for await(const raw of provider.streamQuotes(symbols,{signal:controller.signal})){
if(stopped)break;
const now=clock();let quote;try{quote=normalizeQuote(raw,{now});}catch{continue;}
latestQuotes.set(quote.symbol,quote);
const open=store.getState().positions.filter(p=>p.status==="open"&&p.symbol===quote.symbol);
for(const position of open){
const mark=position.side==="buy"?quote.bid:quote.ask;
const stop=position.side==="buy"?Number(mark)<=Number(position.stopLoss):Number(mark)>=Number(position.stopLoss);
const take=position.takeProfit!=null&&(position.side==="buy"?Number(mark)>=Number(position.takeProfit):Number(mark)<=Number(position.takeProfit));
if(stop||take)await closePosition({positionId:position.id,units:position.units,idempotencyKey:"auto-exit-"+position.id+"-"+quote.timestamp,quoteOverride:quote});
}
if(store.getState().positions.some(p=>p.status==="open")&&now-lastRefresh>=Math.max(1000,intervalMs)){await refreshAccount();lastRefresh=now;}
}
}catch{}
if(!stopped)await wait(1000);
}
}
async function runPolling(){while(!stopped){try{await monitorOpenPositions();}catch{}await wait(Math.max(1000,intervalMs));}}
if(typeof provider.streamQuotes!=="function")runPolling().catch(()=>{});else runStream().catch(()=>{if(!stopped)runPolling().catch(()=>{});});
return()=>{stopped=true;controller?.abort();};
}
return Object.freeze({active,storageConfirmed:store.storageConfirmed,getState:()=>store.getState(),refreshAccount,setTradingPaused,previewOrder,placeOrder,closePosition,monitorOpenPositions,startMonitor});
}
