function ema(values,period){
if(!Number.isInteger(period)||period<2||values.length<period)return[];
const seed=values.slice(0,period).reduce((a,b)=>a+b,0)/period,alpha=2/(period+1),out=Array(period-1).fill(null);let value=seed;out.push(value);
for(let i=period;i<values.length;i++){value=values[i]*alpha+value*(1-alpha);out.push(value);}return out;
}
function atr(candles,period){
if(candles.length<period+1)return null;const ranges=[];
for(let i=candles.length-period;i<candles.length;i++){const c=candles[i].mid,p=candles[i-1].mid; ranges.push(Math.max(Number(c.h)-Number(c.l),Math.abs(Number(c.h)-Number(p.c)),Math.abs(Number(c.l)-Number(p.c))));}
return ranges.reduce((a,b)=>a+b,0)/ranges.length;
}
export function createEmaTrendStrategy({fastPeriod=20,slowPeriod=50,atrPeriod=14,stopAtrMultiple=1.5,rewardRisk=2}={}){
if(!Number.isInteger(fastPeriod)||!Number.isInteger(slowPeriod)||fastPeriod<2||slowPeriod<=fastPeriod)throw new RangeError("EMA periods must satisfy 2 <= fastPeriod < slowPeriod");
if(!Number.isInteger(atrPeriod)||atrPeriod<2||!(stopAtrMultiple>0)||!(rewardRisk>0))throw new RangeError("ATR and risk/reward parameters must be positive");
return Object.freeze({id:"ema-trend",version:"1.0.0",minimumCandles:Math.max(slowPeriod,atrPeriod+1)+1,parameters:{fastPeriod,slowPeriod,atrPeriod,stopAtrMultiple,rewardRisk},
evaluate(history){
if(!Array.isArray(history)||history.length<this.minimumCandles)return null;
const closes=history.map(c=>Number(c.mid.c)),fast=ema(closes,fastPeriod),slow=ema(closes,slowPeriod),range=atr(history,atrPeriod);
if(range===null||fast.length<2||slow.length<2)return null;
const i=history.length-1,previous=i-1;
let side=null;if(fast[previous]<=slow[previous]&&fast[i]>slow[i])side="buy";else if(fast[previous]>=slow[previous]&&fast[i]<slow[i])side="sell";
if(!side)return null;const stopDistance=range*stopAtrMultiple;
return{side,stopDistance,takeProfitDistance:stopDistance*rewardRisk,reason:"EMA crossover with ATR-based risk levels"};
}});
}
