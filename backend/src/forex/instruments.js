export const FOREX_INSTRUMENTS=Object.freeze({
"EUR/USD":Object.freeze({symbol:"EUR/USD",baseCurrency:"EUR",quoteCurrency:"USD",pipSize:"0.0001",pricePrecision:5,contractSize:100000,minUnits:1000,stepUnits:1000}),
"GBP/USD":Object.freeze({symbol:"GBP/USD",baseCurrency:"GBP",quoteCurrency:"USD",pipSize:"0.0001",pricePrecision:5,contractSize:100000,minUnits:1000,stepUnits:1000}),
"USD/JPY":Object.freeze({symbol:"USD/JPY",baseCurrency:"USD",quoteCurrency:"JPY",pipSize:"0.01",pricePrecision:3,contractSize:100000,minUnits:1000,stepUnits:1000}),
"AUD/USD":Object.freeze({symbol:"AUD/USD",baseCurrency:"AUD",quoteCurrency:"USD",pipSize:"0.0001",pricePrecision:5,contractSize:100000,minUnits:1000,stepUnits:1000})
});
export function getInstrument(symbol){return FOREX_INSTRUMENTS[String(symbol||"").trim().toUpperCase()]||null;}
export function listInstruments(){return Object.values(FOREX_INSTRUMENTS).map(x=>({...x}));}
