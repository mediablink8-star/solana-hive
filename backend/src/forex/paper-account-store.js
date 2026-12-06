import{closeSync,existsSync,fsyncSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync}from"node:fs";
import path from"node:path";
import crypto from"node:crypto";
function freshState({initialBalance="10000",currency="USD"}={}){
return{schemaVersion:1,mode:"paper",account:{currency:String(currency||"USD").toUpperCase(),initialBalance:String(initialBalance),balance:String(initialBalance),equity:String(initialBalance),peakEquity:String(initialBalance),dailyRealizedPnl:"0",dailyNetPnl:"0",dailyPnlDate:new Date().toISOString().slice(0,10),marginUsed:"0",freeMargin:String(initialBalance),leverage:10,tradingPaused:true,liveTradingEnabled:false},positions:[],orders:[],ledger:[]};
}
function validateState(state){
if(!state||state.schemaVersion!==1||state.mode!=="paper"||state.account?.liveTradingEnabled!==false||!Array.isArray(state.positions)||!Array.isArray(state.orders)||!Array.isArray(state.ledger))throw new Error("Forex paper account file failed schema or safety validation");
if(!/^[A-Z]{3}$/.test(String(state.account.currency||"")))throw new Error("Forex paper account currency must be an ISO 4217 code");\nfor(const key of ["initialBalance","balance","equity","peakEquity","dailyRealizedPnl","dailyNetPnl","marginUsed","freeMargin"])if(typeof state.account[key]!=="string"||!Number.isFinite(Number(state.account[key])))throw new Error("Forex paper account contains invalid "+key);\nif(Number(state.account.initialBalance)<=0||Number(state.account.leverage)<=0||typeof state.account.tradingPaused!=="boolean")throw new Error("Forex paper account risk configuration is invalid");
return state;
}
export function createForexPaperStore({filePath,operatorConfirmed=false,initialBalance="10000",currency="USD"}={}){
if(typeof filePath!=="string"||!filePath)throw new TypeError("Forex paper store filePath is required");
const target=path.resolve(filePath),directory=path.dirname(target);mkdirSync(directory,{recursive:true});
let writable=false;const probe=target+"."+crypto.randomUUID()+".probe";
try{writeFileSync(probe,"forex-paper-storage-probe",{flag:"wx",mode:0o600});writable=readFileSync(probe,"utf8")==="forex-paper-storage-probe";unlinkSync(probe);}catch{try{if(existsSync(probe))unlinkSync(probe);}catch{}}
const storageConfirmed=operatorConfirmed===true&&writable;
let state=validateState(existsSync(target)?JSON.parse(readFileSync(target,"utf8")):freshState({initialBalance,currency}));
let queue=Promise.resolve();
function snapshot(){return JSON.parse(JSON.stringify(state));}
function persist(next){
const temp=target+"."+crypto.randomUUID()+".tmp";
try{writeFileSync(temp,JSON.stringify(next,null,2),{flag:"wx",mode:0o600});const handle=openSync(temp,"r");fsyncSync(handle);closeSync(handle);renameSync(temp,target);const dirHandle=openSync(directory,"r");fsyncSync(dirHandle);closeSync(dirHandle);}
catch(error){try{unlinkSync(temp);}catch{}throw error;}
}
function transact(mutator){
if(typeof mutator!=="function")return Promise.reject(new TypeError("A transaction callback is required"));
const task=queue.then(async()=>{
if(!storageConfirmed)throw new Error("Forex paper storage is not operator-confirmed; writes are disabled");
const draft=snapshot(),result=await mutator(draft);validateState(draft);persist(draft);state=draft;return{result,state:snapshot()};
});
queue=task.catch(()=>{});return task;
}
return Object.freeze({filePath:target,storageConfirmed,getState:snapshot,transact});
}
