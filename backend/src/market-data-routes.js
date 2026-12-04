import { ProviderError } from "./market-data.js";

export function mountMarketDataRoutes(app, marketData) {
  app.get("/score/:mint/security", async (req, res) => {
    try { return res.json({ security: await marketData.getSecurity(req.params.mint) }); }
    catch (error) {
      if (error instanceof ProviderError) return res.status(error.status).json({ error: error.code });
      return res.status(503).json({ security: { status:"unavailable", mint:req.params.mint, error:"provider_unavailable" } });
    }
  });
  app.get("/chart/:mint", async (req, res) => {
    const timeframe = String(req.query.tf || "5m");
    try { return res.json(await marketData.getChart(req.params.mint, timeframe)); }
    catch (error) {
      if (error instanceof ProviderError) return res.status(error.status).json({ error: error.code });
      return res.status(503).json({ mint:req.params.mint, timeframe, candles:[], unavailable:true, error:"provider_unavailable" });
    }
  });
}
