import{Router}from"express";
import{getInstrument,listInstruments}from"./instruments.js";
import{normalizeQuote}from"./market-data.js";
import{authorizeForexOrder}from"./risk.js";
export function mountForexRoutes(app,{requireApiKey,marketDataProvider=null}){
if(!app||typeof app.use!=="function")throw new TypeError("Express app required");
if(typeof requireApiKey!=="function")throw new TypeError("Authenticated API middleware required");
const router=Router();
router.get("/status",(_req,res)=>res.json({market:"forex",mode:"paper-only",liveTradingEnabled:false,tradingEnabled:false,providerConfigured:Boolean(marketDataProvider?.configured),note:"Only OANDA practice market data is supported. Persistent paper-account integration is not configured; no orders can be placed."}));
router.get("/instruments",(_req,res)=>res.json({instruments:listInstruments()}));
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
router.post("/quotes/validate",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});try{const quote=normalizeQuote(req.body);if(quote.symbol!==instrument.symbol)return res.status(400).json({error:"Quote instrument mismatch"});return res.json({ok:true,quote});}catch(e){return res.status(400).json({error:e.message});}});
router.post("/risk/preview",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});const result=authorizeForexOrder({order:req.body?.order,instrument,quote:req.body?.quote,account:req.body?.account,openPositions:req.body?.openPositions||[],riskConfig:req.body?.riskConfig||{}});if(!result.ok)return res.status(422).json(result);return res.json(result);});
app.use("/forex",requireApiKey,router);
}
