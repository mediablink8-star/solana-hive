export const SCALE=100000000n;
const PATTERN=/^-?(?:0|[1-9]\d*)(?:\.\d{1,8})?$/;
export function toScaled(value,field="value"){
const text=typeof value==="number"&&Number.isFinite(value)?String(value):String(value??"");
if(!PATTERN.test(text))throw new TypeError(field+" must be a finite decimal with at most 8 fractional digits");
const negative=text.startsWith("-"),unsigned=negative?text.slice(1):text,[whole,fraction=""]=unsigned.split(".");
const result=BigInt(whole)*SCALE+BigInt((fraction+"00000000").slice(0,8));return negative?-result:result;
}
export function fromScaled(value){const n=BigInt(value),negative=n<0n,abs=negative?-n:n,whole=abs/SCALE,fraction=String(abs%SCALE).padStart(8,"0").replace(/0+$/,"");return(negative?"-":"")+whole+(fraction?"."+fraction:"");}
export function mulScaled(a,b){return(BigInt(a)*BigInt(b))/SCALE;}
export function divScaled(a,b){if(BigInt(b)===0n)throw new RangeError("Division by zero");return(BigInt(a)*SCALE)/BigInt(b);}
export function roundDownToStep(units,step){const n=BigInt(units),s=BigInt(step);if(s<=0n)throw new RangeError("Step must be positive");return(n/s)*s;}
