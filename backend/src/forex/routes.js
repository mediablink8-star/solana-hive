import{Router}from"express";
import{getInstrument,listInstruments}from"./instruments.js";
import{normalizeQuote}from"./market-data.js";
import{authorizeForexOrder}from"./risk.js";
export function mountForexRoutes(app,{requireApiKey}){
if(!app||typeof app.use!=="function")throw new TypeError("Express app required");
if(typeof requireApiKey!=="function")throw new TypeError("Authenticated API middleware required");
const router=Router();
router.get("/status",(_req,res)=>res.json({market:"forex",mode:"paper-only",liveTradingEnabled:false,tradingEnabled:false,providerConfigured:false,note:"No external market-data provider or persistent paper account is configured. No orders can be placed."}));
router.get("/instruments",(_req,res)=>res.json({instruments:listInstruments()}));
router.post("/quotes/validate",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});try{const quote=normalizeQuote(req.body);if(quote.symbol!==instrument.symbol)return res.status(400).json({error:"Quote instrument mismatch"});return res.json({ok:true,quote});}catch(e){return res.status(400).json({error:e.message});}});
router.post("/risk/preview",(req,res)=>{const instrument=getInstrument(req.body?.symbol);if(!instrument)return res.status(400).json({error:"Unsupported forex instrument"});const result=authorizeForexOrder({order:req.body?.order,instrument,quote:req.body?.quote,account:req.body?.account,openPositions:req.body?.openPositions||[],riskConfig:req.body?.riskConfig||{}});if(!result.ok)return res.status(422).json(result);return res.json(result);});
app.use("/forex",requireApiKey,router);
}
