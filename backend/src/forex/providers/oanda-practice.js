const REST_BASE="https://api-fxpractice.oanda.com";
const ALLOWED_GRANULARITIES=new Set(["M1","M5","M15","M30","H1","H4","D"]);
const PAIR_PATTERN=/^[A-Z]{3}\/[A-Z]{3}$/;
export function createOandaPracticeProvider({accessToken,accountId,fetchImpl=globalThis.fetch}={}){
const configured=typeof accessToken==="string"&&accessToken.length>0&&typeof accountId==="string"&&accountId.length>0;
if(typeof fetchImpl!=="function")throw new TypeError("Fetch implementation is required");
async function request(path,params={}){
if(!configured)throw new Error("OANDA practice credentials are not configured");
const url=new URL(REST_BASE+path);for(const [k,v]of Object.entries(params))if(v!==undefined&&v!==null)url.searchParams.set(k,String(v));
const response=await fetchImpl(url.toString(),{method:"GET",headers:{Authorization:"Bearer "+accessToken,Accept:"application/json"}});
if(!response.ok)throw new Error("OANDA practice API request failed with HTTP "+response.status);
return response.json();
}
return Object.freeze({
configured,
async getQuote(symbol){
const pair=String(symbol||"").toUpperCase();if(!PAIR_PATTERN.test(pair))throw new TypeError("Invalid FX pair");
const code=pair.replace("/","_"),data=await request("/v3/accounts/"+encodeURIComponent(accountId)+"/pricing",{instruments:code,includeHomeConversions:"true"});
const item=(data.prices||[]).find(x=>x.instrument===code);
if(!item||!(item.tradeable===true||item.status==="tradeable"))throw new Error("OANDA has no tradeable price for "+pair);
const bids=(item.bids||[]).map(x=>Number(x.price)).filter(Number.isFinite),asks=(item.asks||[]).map(x=>Number(x.price)).filter(Number.isFinite);
if(!bids.length||!asks.length)throw new Error("OANDA returned an incomplete bid/ask quote");
const quoteCurrency=pair.split("/")[1],conversion=(data.homeConversions||[]).find(x=>x.currency===quoteCurrency);
return{symbol:pair,bid:String(Math.max(...bids)),ask:String(Math.min(...asks)),timestamp:item.time,source:"oanda-practice",quoteToAccountRate:conversion?.accountLoss||null};
},
async getCandles(symbol,{granularity="M5",count=500,price="MBA"}={}){
const pair=String(symbol||"").toUpperCase();if(!PAIR_PATTERN.test(pair))throw new TypeError("Invalid FX pair");
if(!ALLOWED_GRANULARITIES.has(granularity))throw new TypeError("Unsupported candle granularity");
const n=Number(count);if(!Number.isInteger(n)||n<1||n>5000)throw new RangeError("Candle count must be between 1 and 5000");
if(typeof price!=="string"||!/^(M|B|A|MB|MA|BA|MBA)$/.test(price))throw new TypeError("Invalid candle price component");
const code=pair.replace("/","_"),data=await request("/v3/accounts/"+encodeURIComponent(accountId)+"/instruments/"+code+"/candles",{granularity,count:n,price});
const candles=(data.candles||[]).map(c=>{
const out={time:c.time,volume:Number(c.volume),complete:c.complete};
for(const component of ["mid","bid","ask"])if(c[component])out[component]=Object.fromEntries(["o","h","l","c"].map(k=>[k,String(c[component][k])]));
return out;
});
return{symbol:pair,granularity,candles,source:"oanda-practice"};
}
});
}
