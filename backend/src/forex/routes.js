import{Router}from"express";
import{getInstrument,listInstruments}from"./instruments.js";
import{normalizeQuote}from"./market-data.js";
import{authorizeForexOrder}from"./risk.js";
import{createEmaTrendStrategy}from"./strategies/ema-trend.js";
import{runBacktest}from"./backtesting/engine.js";
import{runWalkForward}from"./backtesting/walk-forward.js";
import{getForexSessionState}from"./sessions.js";
export function mountForexRoutes(app,{requireApiKey,marketDataProvider=null,paperService=null,startAgentCycle=null}){
if(!app||typeof app.use!=="function")throw new TypeError("Express app required");
if(typeof requireApiKey!=="function")throw new TypeError("Authenticated API middleware required");
const router=Router();
router.get("/status",(_req,res)=>{const account=paperService?.getState().account;return res.json({market:"forex",activeTradingMarket:String(process.env.ACTIVE_TRADING_MARKET||"forex").toLowerCase(),mode:"paper-only",liveTradingEnabled:false,tradingEnabled:Boolean(paperService?.active&&account?.tradingPaused===false),paperServiceEnabled:Boolean(paperService?.active),strategyApproved:process.env.FOREX_STRATEGY_APPROVED==="true",autonomyEnabled:process.env.FOREX_AUTONOMY_ENABLED==="true",storageConfirmed:Boolean(paperService?.storageConfirmed),providerConfigured:Boolean(marketDataProvider?.configured),tradingPaused:account?.tradingPaused??true,note:"Only OANDA practice data and explicitly enabled, operator-confirmed paper execution are supported. Live execution is unavailable."});});
router.get("/instruments",(_req,res)=>res.json({instruments:listInstruments()}));
router.get("/sessions",(_req,res)=>res.json(getForexSessionState()));
router.post("/walk-forward",async(req,res)=>{
if(!marketDataProvider?.configured||typeof marketDataProvider.getCandles!=="function")return res.status(503).json({error:"OANDA practice historical data is not configured"});
const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});
const granularity=String(req.body?.granularity||"H1"),count=Number(req.body?.count||5000),accountCurrency=String(req.body?.accountCurrency||"USD").toUpperCase();
if(instrument.quoteCurrency!==accountCurrency)return res.status(422).json({error:"Historical quote-to-account conversion series is required for this account currency."});
try{
const history=await marketDataProvider.getCandles(instrument.symbol,{granularity,count,price:"MBA"}),complete=history.candles.filter(x=>x.complete===true);
const result=runWalkForward({candles:complete,instrument,accountCurrency,initialBalance:String(req.body?.initialBalance??"10000"),riskPerTradePct:String(req.body?.riskPerTradePct??"0.005"),commissionPerMillion:String(req.body?.commissionPerMillion??"35"),slippagePips:String(req.body?.slippagePips??"0.2"),trainCandles:Number(req.body?.trainCandles??500),testCandles:Number(req.body?.testCandles??100),stepCandles:Number(req.body?.stepCandles??100)});
return res.json({...result,data:{provider:"oanda-practice",granularity,requestedCandles:history.candles.length,completeCandles:complete.length}});
}catch(e){return res.status(422).json({error:"Walk-forward validation could not be completed",detail:e.message});}
});
router.post("/backtest",async(req,res)=>{
if(!marketDataProvider?.configured||typeof marketDataProvider.getCandles!=="function")return res.status(503).json({error:"OANDA practice historical data is not configured"});
const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});
const granularity=String(req.body?.granularity||"H1"),count=Number(req.body?.count||2000),accountCurrency=String(req.body?.accountCurrency||"USD").toUpperCase();
if(instrument.quoteCurrency!==accountCurrency)return res.status(422).json({error:"Historical quote-to-account conversion series is required for this account currency. This endpoint currently backtests pairs quoted in the account currency only."});
const riskPct=Number(req.body?.riskPerTradePct??0.005);if(!Number.isFinite(riskPct)||riskPct<0.001||riskPct>0.02)return res.status(400).json({error:"Backtest risk per trade must be between 0.1% and 2%"});
try{
const history=await marketDataProvider.getCandles(instrument.symbol,{granularity,count,price:"MBA"});
const complete=history.candles.filter(x=>x.complete===true);
const strategy=createEmaTrendStrategy({fastPeriod:Number(req.body?.strategy?.fastPeriod??20),slowPeriod:Number(req.body?.strategy?.slowPeriod??50),atrPeriod:Number(req.body?.strategy?.atrPeriod??14),stopAtrMultiple:Number(req.body?.strategy?.stopAtrMultiple??1.5),rewardRisk:Number(req.body?.strategy?.rewardRisk??2)});
const result=runBacktest({candles:complete,strategy,instrument,initialBalance:String(req.body?.initialBalance??"10000"),accountCurrency,riskPerTradePct:String(riskPct),commissionPerMillion:String(req.body?.commissionPerMillion??"35"),slippagePips:String(req.body?.slippagePips??"0.2"),maxLeverage:10});
return res.json({...result,data:{provider:"oanda-practice",granularity,requestedCandles:history.candles.length,completeCandles:complete.length}});
}catch(e){return res.status(422).json({error:"Backtest could not be completed",detail:e.message});}
});
router.get("/quote",async(req,res)=>{
if(!marketDataProvider?.configured)return res.status(503).json({error:"OANDA practice market data is not configured"});
const instrument=getInstrument(req.query?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});
try{const raw=await marketDataProvider.getQuote(instrument.symbol);const quote=normalizeQuote(raw);return res.json({quote});}catch(e){return res.status(502).json({error:"Market-data provider error",detail:e.message});}
});
router.get("/candles",async(req,res)=>{
if(!marketDataProvider?.configured||typeof marketDataProvider.getCandles!=="function")return res.status(503).json({error:"OANDA practice historical data is not configured"});
const instrument=getInstrument(req.query?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});
try{const result=await marketDataProvider.getCandles(instrument.symbol,{granularity:req.query?.granularity||"M5",count:req.query?.count||500,price:req.query?.price||"MBA"});return res.json(result);}catch(e){return res.status(502).json({error:"Historical market-data provider error",detail:e.message});}
});
router.post("/agent-cycle",async(req,res)=>{
if(typeof startAgentCycle!=="function")return res.status(503).json({error:"Forex agent orchestration is unavailable"});
try{const cycle=await startAgentCycle(req.body?.symbol||"EUR/USD");return res.status(202).json({ok:true,id:cycle.id,symbol:cycle.symbol,status:cycle.status,phase:cycle.phase,market:cycle.market});}
catch(e){return res.status(e.status||500).json({error:e.message});}
});
router.get("/paper/status",(_req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
const state=paperService.getState();return res.json({mode:"paper",liveTradingEnabled:false,serviceEnabled:paperService.active,storageConfirmed:paperService.storageConfirmed,account:state.account,openPositions:state.positions.filter(p=>p.status==="open"),openPositionCount:state.positions.filter(p=>p.status==="open").length});
});
router.get("/paper/orders",(_req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
return res.json(paperService.getState().orders.slice(-500).reverse());
});
router.post("/paper/resume",async(_req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
try{const result=await paperService.setTradingPaused(false);return result.ok?res.json(result):res.status(423).json(result);}catch(e){return res.status(503).json({error:e.message});}
});
router.post("/paper/kill-switch",async(_req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
try{const result=await paperService.setTradingPaused(true);return result.ok?res.json(result):res.status(503).json(result);}catch(e){return res.status(503).json({error:e.message});}
});
router.post("/paper/orders",async(req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
try{const result=await paperService.placeOrder(req.body||{});return result.ok?res.status(201).json(result):res.status(422).json(result);}catch(e){return res.status(503).json({error:e.message});}
});
router.post("/paper/positions/:id/close",async(req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
try{const result=await paperService.closePosition({positionId:req.params.id,units:req.body?.units,idempotencyKey:req.body?.idempotencyKey});return result.ok?res.json(result):res.status(422).json(result);}catch(e){return res.status(503).json({error:e.message});}
});
router.post("/paper/monitor",async(_req,res)=>{
if(!paperService)return res.status(503).json({error:"Paper service is unavailable"});
try{const result=await paperService.monitorOpenPositions();return result.ok?res.json(result):res.status(503).json(result);}catch(e){return res.status(503).json({error:e.message});}
});
router.post("/quotes/validate",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});try{const quote=normalizeQuote(req.body);if(quote.symbol!==instrument.symbol)return res.status(400).json({error:"Quote instrument mismatch"});return res.json({ok:true,quote});}catch(e){return res.status(400).json({error:e.message});}});
router.post("/risk/preview",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});const result=authorizeForexOrder({order:req.body?.order,instrument,quote:req.body?.quote,account:req.body?.account,openPositions:req.body?.openPositions||[],riskConfig:req.body?.riskConfig||{}});if(!result.ok)return res.status(422).json(result);return res.json(result);});
app.use("/forex",requireApiKey,router);
}
