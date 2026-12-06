import{runBacktest}from"./engine.js";
import{createEmaTrendStrategy}from"../strategies/ema-trend.js";
const DEFAULT_GRID=[
{fastPeriod:10,slowPeriod:40,atrPeriod:14,stopAtrMultiple:1.5,rewardRisk:1.5},
{fastPeriod:10,slowPeriod:40,atrPeriod:14,stopAtrMultiple:2,rewardRisk:2},
{fastPeriod:10,slowPeriod:50,atrPeriod:14,stopAtrMultiple:1.5,rewardRisk:2},
{fastPeriod:20,slowPeriod:40,atrPeriod:14,stopAtrMultiple:1.5,rewardRisk:2},
{fastPeriod:20,slowPeriod:50,atrPeriod:14,stopAtrMultiple:1.5,rewardRisk:2},
{fastPeriod:20,slowPeriod:50,atrPeriod:14,stopAtrMultiple:2,rewardRisk:1.5},
{fastPeriod:20,slowPeriod:60,atrPeriod:14,stopAtrMultiple:1.5,rewardRisk:2},
{fastPeriod:30,slowPeriod:60,atrPeriod:14,stopAtrMultiple:2,rewardRisk:2}
];
function score(metrics){const pf=metrics.profitFactor==null?0:Math.min(metrics.profitFactor,5);return metrics.netProfit/10000+pf*0.1-metrics.maxDrawdownPct/100;}
export function runWalkForward({candles,instrument,accountCurrency="USD",initialBalance="10000",riskPerTradePct="0.005",commissionPerMillion="35",slippagePips="0.2",trainCandles=500,testCandles=100,stepCandles=100,parameterGrid=DEFAULT_GRID,strategyFactory=createEmaTrendStrategy,minTrainingTrades=5,minOutOfSampleTrades=30,minProfitFactor=1.1,maxDrawdownPct=10,minPositiveFoldRatio=0.6,quoteToAccountRateAt=null}={}){
if(!Array.isArray(candles)||!instrument)throw new TypeError("Historical candles and instrument are required");
for(const [name,value]of Object.entries({trainCandles,testCandles,stepCandles}))if(!Number.isInteger(value)||value<20)throw new RangeError(name+" must be an integer of at least 20");
if(!Array.isArray(parameterGrid)||!parameterGrid.length||typeof strategyFactory!=="function")throw new TypeError("A non-empty strategy parameter grid and factory are required");
if(candles.length<trainCandles+testCandles)throw new RangeError("Insufficient candles for one complete train/test fold");
const folds=[];
for(let trainEnd=trainCandles;trainEnd+testCandles<=candles.length;trainEnd+=stepCandles){
const trainData=candles.slice(0,trainEnd);let selected=null;
for(const parameters of parameterGrid){
let strategy,training;try{strategy=strategyFactory(parameters);training=runBacktest({candles:trainData,strategy,instrument,accountCurrency,initialBalance,riskPerTradePct,commissionPerMillion,slippagePips,quoteToAccountRateAt});}catch{continue;}
if(training.metrics.tradeCount<minTrainingTrades)continue;
const candidate={parameters,trainingMetrics:training.metrics,score:score(training.metrics)};
if(!selected||candidate.score>selected.score)selected=candidate;
}
if(!selected){
const parameters=parameterGrid[0],strategy=strategyFactory(parameters);
const training=runBacktest({candles:trainData,strategy,instrument,accountCurrency,initialBalance,riskPerTradePct,commissionPerMillion,slippagePips,quoteToAccountRateAt});
selected={parameters,trainingMetrics:training.metrics,score:score(training.metrics),trainingSelection:"fallback-insufficient-training-trades"};
}
const testEnd=trainEnd+testCandles-1,testData=candles.slice(0,testEnd+1),strategy=strategyFactory(selected.parameters);
const test=runBacktest({candles:testData,strategy,instrument,accountCurrency,initialBalance,riskPerTradePct,commissionPerMillion,slippagePips,quoteToAccountRateAt,startIndex:trainEnd,endIndex:testEnd});
folds.push({fold:folds.length+1,training:{startIndex:0,endExclusive:trainEnd,metrics:selected.trainingMetrics},outOfSample:{startIndex:trainEnd,endInclusive:testEnd,metrics:test.metrics,trades:test.trades},selectedParameters:selected.parameters,trainingSelection:selected.trainingSelection||"best-training-score"});
}
const trades=folds.flatMap(f=>f.outOfSample.trades),netProfit=trades.reduce((sum,t)=>sum+Number(t.netPnl),0),positive=trades.filter(t=>Number(t.netPnl)>0),negative=trades.filter(t=>Number(t.netPnl)<0),grossPositive=positive.reduce((sum,t)=>sum+Number(t.netPnl),0),grossNegative=Math.abs(negative.reduce((sum,t)=>sum+Number(t.netPnl),0)),positiveFolds=folds.filter(f=>f.outOfSample.metrics.netProfit>0).length;
const profitFactor=grossNegative?grossPositive/grossNegative:grossPositive?null:0,maxObservedDrawdown=folds.reduce((max,f)=>Math.max(max,f.outOfSample.metrics.maxDrawdownPct),0),positiveFoldRatio=folds.length?positiveFolds/folds.length:0;
const metrics={folds:folds.length,tradeCount:trades.length,netProfit,expectancy:trades.length?netProfit/trades.length:0,profitFactor,maxDrawdownPct:maxObservedDrawdown,positiveFolds,positiveFoldRatio};
const promotionEligible=folds.length>=3&&trades.length>=minOutOfSampleTrades&&netProfit>0&&profitFactor!==null&&profitFactor>=minProfitFactor&&maxObservedDrawdown<=maxDrawdownPct&&positiveFoldRatio>=minPositiveFoldRatio;
return{ok:true,mode:"walk-forward-research",instrument:instrument.symbol,accountCurrency,initialBalance:String(initialBalance),trainingMethod:"expanding-window; parameter selection uses only each fold's training segment; test entries begin at the first candle after the training boundary",transactionCosts:{commissionPerMillion:String(commissionPerMillion),slippagePips:String(slippagePips),bidAskExecution:true},metrics,thresholds:{minOutOfSampleTrades,minProfitFactor,maxDrawdownPct,minPositiveFoldRatio},promotionEligible,warning:"This is a research gate, not proof of future profitability. Review fold-level trades, regime coverage, data quality and parameter stability before manually enabling FOREX_STRATEGY_APPROVED.",folds};
}
export{DEFAULT_GRID as DEFAULT_FOREX_PARAMETER_GRID};
