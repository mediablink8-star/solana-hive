import{calculateCommission,calculatePipDistance,calculateRequiredMargin,calculateUnrealizedPnl}from"../accounting.js";
import{fromScaled,mulScaled,toScaled}from"../decimal.js";
import{normalizeQuote}from"../market-data.js";
const idempotency=new Map();
export function resetPaperBrokerForTests(){idempotency.clear();}
export function executePaperOrder({order,instrument,quote,riskApproval,account,executionConfig={},now=Date.now()}){
const reject=reason=>({accepted:false,status:"rejected",reason});
if(!order||!instrument||!account)return reject("Order, instrument and account are required");
if(order.mode==="live"||account.liveTradingEnabled===true)return reject("Live execution is disabled");
if(!riskApproval?.ok||riskApproval.approved!==true)return reject("Independent risk authorization is required");
if(riskApproval.symbol!==instrument.symbol||riskApproval.side!==order.side||riskApproval.units!==Number(order.units))return reject("Risk authorization does not match order");
const key=String(order.idempotencyKey||"").trim();if(key.length<12)return reject("Idempotency key of at least 12 characters required");
if(idempotency.has(key))return{...idempotency.get(key),duplicate:true};
let q;try{q=normalizeQuote(quote,{now,maxAgeMs:Number(executionConfig.maxQuoteAgeMs??30000)});}catch(e){return reject(e.message);}
if(q.symbol!==instrument.symbol)return reject("Quote instrument mismatch");
const marketEntry=order.side==="buy"?q.ask:q.bid;
if(riskApproval.quoteTimestamp!==q.timestamp||toScaled(riskApproval.entryReference)!==toScaled(marketEntry))return reject("Market quote changed after risk authorization");
const accountCurrency=String(account.currency||"USD").toUpperCase();
const conversion=instrument.quoteCurrency===accountCurrency?"1":String(order.quoteToAccountRate||q.quoteToAccountRate||"");
if(!conversion||conversion!==riskApproval.quoteToAccountRate)return reject("Quote-to-account conversion does not match risk authorization");
if(!["buy","sell"].includes(order.side)||!Number.isSafeInteger(Number(order.units))||Number(order.units)<=0)return reject("Invalid order side or units");
const entry=marketEntry,slipPips=Number(executionConfig.slippagePips??0.2);
if(!Number.isFinite(slipPips)||slipPips<0||slipPips>10)return reject("Slippage outside permitted simulation range");
const slip=slipPips*Number(instrument.pipSize),fill=order.side==="buy"?entry+slip:entry-slip,stop=Number(order.stopLoss),take=order.takeProfit==null?null:Number(order.takeProfit);
if(!Number.isFinite(stop)||(order.side==="buy"?stop>=fill:stop<=fill))return reject("Invalid or missing stop loss");
if(take!==null&&(!Number.isFinite(take)||(order.side==="buy"?take<=fill:take>=fill)))return reject("Take-profit on wrong side of entry");
let actualRisk;
try{const stopPips=calculatePipDistance({fromPrice:fill,toPrice:stop,pipSize:instrument.pipSize});const perUnit=mulScaled(mulScaled(toScaled(instrument.pipSize),toScaled(stopPips)),toScaled(conversion));actualRisk=fromScaled(perUnit*BigInt(order.units));if(toScaled(actualRisk)>toScaled(riskApproval.maxRiskAmount))return reject("Simulated slippage increased stop risk beyond the approved risk budget");}catch(e){return reject(e.message);}
let margin,commission;try{const fx=conversion;margin=calculateRequiredMargin({units:Number(order.units),price:String(fill),quoteToAccountRate:fx,leverage:String(Math.min(Number(account.leverage??1),Number(executionConfig.maxLeverage??10)))});commission=calculateCommission({units:Number(order.units),commissionPerMillion:String(executionConfig.commissionPerMillion??"0"),quoteToAccountRate:fx});}catch(e){return reject(e.message);}
if(Number(margin)+Number(commission)>Number(account.freeMargin??account.equity))return reject("Insufficient free margin");
const result=Object.freeze({accepted:true,status:"filled",mode:"paper",orderId:"paper-"+key,idempotencyKey:key,symbol:instrument.symbol,side:order.side,units:Number(order.units),requestedPrice:entry,fillPrice:fill,bid:q.bid,ask:q.ask,spread:q.spread,slippagePips:slipPips,estimatedRisk:actualRisk,commission,requiredMargin:margin,stopLoss:stop,takeProfit:take,quoteTimestamp:q.timestamp,quoteSource:q.source,filledAt:new Date(now).toISOString()});
idempotency.set(key,result);return result;
}

export function executePaperClose({position,instrument,quote,units,account,executionConfig={},idempotencyKey,now=Date.now()}){
const reject=reason=>({accepted:false,status:"rejected",reason});
if(!position||position.status!=="open"||!instrument||!account)return reject("An open paper position, instrument and account are required");
if(position.symbol!==instrument.symbol)return reject("Position instrument mismatch");
const qty=Number(units??position.units);if(!Number.isSafeInteger(qty)||qty<=0||qty>Number(position.units))return reject("Close units must be a positive integer no greater than the open position");
const key=String(idempotencyKey||"").trim();if(key.length<12)return reject("Close idempotency key of at least 12 characters is required");
if(idempotency.has(key))return{...idempotency.get(key),duplicate:true};
let q;try{q=normalizeQuote(quote,{now,maxAgeMs:Number(executionConfig.maxQuoteAgeMs??30000)});}catch(e){return reject(e.message);}
if(q.symbol!==instrument.symbol)return reject("Quote instrument mismatch");
const accountCurrency=String(account.currency||"USD").toUpperCase(),conversion=instrument.quoteCurrency===accountCurrency?"1":String(q.quoteToAccountRate||position.quoteToAccountRate||"");
if(!conversion)return reject("A current quote-to-account conversion rate is required for position close");
const closeSide=position.side==="buy"?"sell":"buy",raw=closeSide==="buy"?q.ask:q.bid,slipPips=Number(executionConfig.slippagePips??0.2);
if(!Number.isFinite(slipPips)||slipPips<0||slipPips>10)return reject("Slippage outside permitted simulation range");
const fill=raw+(closeSide==="buy"?1:-1)*slipPips*Number(instrument.pipSize),fillPrice=Number(fill).toFixed(instrument.pricePrecision);
let grossPnl,commission,marginRelease;
try{
grossPnl=calculateUnrealizedPnl({side:position.side,units:qty,entryPrice:String(position.entryPrice),markPrice:fillPrice,quoteToAccountRate:conversion});
commission=calculateCommission({units:qty,commissionPerMillion:String(executionConfig.commissionPerMillion??"0"),quoteToAccountRate:conversion});
marginRelease=fromScaled(toScaled(position.margin||"0")*BigInt(qty)/BigInt(position.units));
}catch(e){return reject(e.message);}
const netPnl=fromScaled(toScaled(grossPnl)-toScaled(commission));
const result=Object.freeze({accepted:true,status:"closed",mode:"paper",idempotencyKey:key,positionId:position.id,symbol:instrument.symbol,side:closeSide,positionSide:position.side,units:qty,fillPrice,bid:q.bid,ask:q.ask,slippagePips:slipPips,grossPnl,commission,netPnl,marginRelease,quoteTimestamp:q.timestamp,quoteSource:q.source,closedAt:new Date(now).toISOString()});
idempotency.set(key,result);return result;
}
