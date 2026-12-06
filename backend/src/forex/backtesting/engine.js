import{calculateCommission,calculatePositionSize,calculateRequiredMargin,calculateUnrealizedPnl}from"../accounting.js";
import{fromScaled,toScaled}from"../decimal.js";
function number(v,label){const n=Number(v);if(!Number.isFinite(n))throw new TypeError(label+" must be finite");return n;}
function validateCandles(candles){
if(!Array.isArray(candles)||candles.length<3)throw new TypeError("At least three candles are required");
let last=-Infinity;
for(const candle of candles){
const time=Date.parse(candle.time||"");if(!Number.isFinite(time)||time<=last)throw new TypeError("Candles must have valid, strictly increasing timestamps");last=time;
if(candle.complete!==true)throw new TypeError("Incomplete candles cannot be used for backtesting");
for(const component of ["mid","bid","ask"]){const p=candle[component];if(!p)throw new TypeError("Every candle requires mid, bid and ask OHLC");const o=number(p.o,component+".o"),h=number(p.h,component+".h"),l=number(p.l,component+".l"),c=number(p.c,component+".c");if(Math.min(o,h,l,c)<=0||h<Math.max(o,c,l)||l>Math.min(o,c))throw new TypeError("Invalid OHLC values in "+component+" candle");}for(const key of ["o","h","l","c"])if(Number(candle.bid[key])>Number(candle.ask[key]))throw new TypeError("Crossed bid/ask candle");
}
}
function price(value,precision){return Number(value).toFixed(precision);}
function addMoney(a,b){return fromScaled(toScaled(a)+toScaled(b));}
function subtractMoney(a,b){return fromScaled(toScaled(a)-toScaled(b));}
function summarize(trades,initialBalance,finalBalance,equityCurve){
const wins=trades.filter(t=>Number(t.netPnl)>0),losses=trades.filter(t=>Number(t.netPnl)<0),grossProfit=wins.reduce((s,t)=>s+Number(t.netPnl),0),grossLoss=Math.abs(losses.reduce((s,t)=>s+Number(t.netPnl),0)),net=Number(finalBalance)-Number(initialBalance);
let peak=Number(initialBalance),maxDrawdown=0;for(const point of equityCurve){const value=Number(point.equity);peak=Math.max(peak,value);if(peak>0)maxDrawdown=Math.max(maxDrawdown,(peak-value)/peak);}
return{tradeCount:trades.length,winRatePct:trades.length?wins.length/trades.length*100:0,profitFactor:grossLoss?grossProfit/grossLoss:grossProfit?null:0,netProfit:net,expectancy:trades.length?net/trades.length:0,maxDrawdownPct:maxDrawdown*100,grossProfit,grossLoss};
}
export function runBacktest({candles,strategy,instrument,initialBalance="10000",accountCurrency="USD",riskPerTradePct="0.005",quoteToAccountRateAt=null,commissionPerMillion="35",slippagePips="0.2",maxLeverage=10,startIndex=0,endIndex=candles?.length-1}){
validateCandles(candles);if(!strategy||typeof strategy.evaluate!=="function")throw new TypeError("A deterministic strategy is required");if(!instrument)throw new TypeError("Instrument metadata is required");
const pip=Number(instrument.pipSize),slip=number(slippagePips,"slippagePips"),riskPct=number(riskPerTradePct,"riskPerTradePct"),leverage=number(maxLeverage,"maxLeverage");if(!(pip>0)||slip<0||slip>10||riskPct<0.001||riskPct>0.02||leverage<1||leverage>10||Number(commissionPerMillion)<0||!Number.isFinite(Number(commissionPerMillion)))throw new RangeError("Invalid pip size, risk, leverage, commission or slippage");
let balance=String(initialBalance);if(toScaled(balance)<=0n)throw new RangeError("Initial balance must be positive");
const trades=[],equityCurve=[];let position=null,sequence=0;
function conversionAt(index){if(instrument.quoteCurrency===accountCurrency)return"1";if(typeof quoteToAccountRateAt!=="function")throw new Error("Historical quote-to-account conversion series is required for "+instrument.quoteCurrency+"/"+accountCurrency);const rate=String(quoteToAccountRateAt(index,candles[index]));if(!(Number(rate)>0))throw new Error("Historical currency conversion is missing at candle "+index);return rate;}
function closePosition(index,rawExit,reason){
const fx=conversionAt(index),exitSide=position.side==="buy"?"sell":"buy",slipped=rawExit+(exitSide==="buy"?1:-1)*slip*pip,exitPrice=price(slipped,instrument.pricePrecision);
const gross=calculateUnrealizedPnl({side:position.side,units:position.units,entryPrice:position.entryPrice,markPrice:exitPrice,quoteToAccountRate:fx});
const exitFee=calculateCommission({units:position.units,commissionPerMillion,quoteToAccountRate:fx}),net= subtractMoney(gross,exitFee);
balance=addMoney(balance,net);
trades.push({id:++sequence,symbol:instrument.symbol,side:position.side,units:position.units,entryTime:position.entryTime,exitTime:candles[index].time,entryPrice:position.entryPrice,exitPrice,stopLoss:position.stopLoss,takeProfit:position.takeProfit,grossPnl:gross,entryCommission:position.entryCommission,exitCommission:exitFee,netPnl:subtractMoney(net,position.entryCommission),exitReason:reason,strategyId:strategy.id||"custom",strategyVersion:strategy.version||"unversioned"});
position=null;
}
const firstIndex=Number(startIndex),lastIndex=Math.min(candles.length-1,Number(endIndex));if(!Number.isInteger(firstIndex)||firstIndex<0||!Number.isInteger(lastIndex)||lastIndex<0||lastIndex>=candles.length||firstIndex>lastIndex)throw new RangeError("Invalid backtest window bounds");
const minIndex=Math.max(1,Number(strategy.minimumCandles||2)-1,firstIndex-1);
for(let signalIndex=minIndex;signalIndex<lastIndex;signalIndex++){
const executionIndex=signalIndex+1,candle=candles[executionIndex];
if(position){
const side=position.side,stopHit=side==="buy"?Number(candle.bid.l)<=Number(position.stopLoss):Number(candle.ask.h)>=Number(position.stopLoss);
const takeHit=side==="buy"?Number(candle.bid.h)>=Number(position.takeProfit):Number(candle.ask.l)<=Number(position.takeProfit);
if(stopHit){const raw=side==="buy"?Math.min(Number(candle.bid.o),Number(position.stopLoss)):Math.max(Number(candle.ask.o),Number(position.stopLoss));closePosition(executionIndex,raw,"stop_loss");}
else if(takeHit){const raw=side==="buy"?Math.max(Number(candle.bid.o),Number(position.takeProfit)):Math.min(Number(candle.ask.o),Number(position.takeProfit));closePosition(executionIndex,raw,"take_profit");}
}else{
const history=candles.slice(0,signalIndex+1),signal=strategy.evaluate(history);
if(signal&&["buy","sell"].includes(signal.side)&&Number(signal.stopDistance)>0&&Number(signal.takeProfitDistance)>0){
const fx=conversionAt(executionIndex),entryRaw=signal.side==="buy"?Number(candle.ask.o):Number(candle.bid.o),entry=price(entryRaw+(signal.side==="buy"?1:-1)*slip*pip,instrument.pricePrecision);
const stopDistance=Number(signal.stopDistance),takeDistance=Number(signal.takeProfitDistance),stop=price(Number(entry)+(signal.side==="buy"?-1:1)*stopDistance,instrument.pricePrecision),take=price(Number(entry)+(signal.side==="buy"?1:-1)*takeDistance,instrument.pricePrecision);
const stopPips=(stopDistance/pip).toFixed(4),riskAmount=fromScaled(toScaled(balance)*toScaled(riskPerTradePct)/100000000n);
const sizing=calculatePositionSize({riskAmount,stopPips,pipSize:instrument.pipSize,quoteToAccountRate:fx,minUnits:instrument.minUnits,stepUnits:instrument.stepUnits,contractSize:instrument.contractSize});
if(sizing.units>0){
const margin=calculateRequiredMargin({units:sizing.units,price:entry,quoteToAccountRate:fx,leverage:String(leverage)});
if(Number(margin)<=Number(balance)){
const entryFee=calculateCommission({units:sizing.units,commissionPerMillion,quoteToAccountRate:fx});
balance=subtractMoney(balance,entryFee);
position={side:signal.side,units:sizing.units,entryPrice:entry,stopLoss:stop,takeProfit:take,entryCommission:entryFee,entryTime:candle.time,margin,quoteToAccountRate:fx};
const side=position.side,stopHitNow=side==="buy"?Number(candle.bid.l)<=Number(position.stopLoss):Number(candle.ask.h)>=Number(position.stopLoss),takeHitNow=side==="buy"?Number(candle.bid.h)>=Number(position.takeProfit):Number(candle.ask.l)<=Number(position.takeProfit);
if(stopHitNow){const raw=side==="buy"?Math.min(Number(candle.bid.o),Number(position.stopLoss)):Math.max(Number(candle.ask.o),Number(position.stopLoss));closePosition(executionIndex,raw,"stop_loss");}
else if(takeHitNow){const raw=side==="buy"?Math.max(Number(candle.bid.o),Number(position.takeProfit)):Math.min(Number(candle.ask.o),Number(position.takeProfit));closePosition(executionIndex,raw,"take_profit");}
}
}
}
}
let equity=balance;if(position){const mark=position.side==="buy"?Number(candle.bid.c):Number(candle.ask.c),fx=conversionAt(executionIndex),pnl=calculateUnrealizedPnl({side:position.side,units:position.units,entryPrice:position.entryPrice,markPrice:price(mark,instrument.pricePrecision),quoteToAccountRate:fx});equity=addMoney(balance,pnl);}
equityCurve.push({time:candle.time,equity});
}
if(position){const i=lastIndex,c=candles[i],raw=position.side==="buy"?Number(c.bid.c):Number(c.ask.c);closePosition(i,raw,"end_of_test");equityCurve.push({time:c.time,equity:balance});}
return{ok:true,mode:"historical-backtest",strategy:{id:strategy.id||"custom",version:strategy.version||"unversioned",parameters:strategy.parameters||{}},instrument:instrument.symbol,initialBalance:String(initialBalance),finalBalance:balance,trades,equityCurve,metrics:summarize(trades,String(initialBalance),balance,equityCurve),assumptions:{entryAtNextCandleOpen:true,bidAskExecution:true,slippagePips:slip,commissionPerMillion:String(commissionPerMillion),stopFirstWhenStopAndTargetHitSameCandle:true,lookAheadBiasControls:"Strategy receives only candles up to the signal close; execution occurs at the next candle open."}};
}
