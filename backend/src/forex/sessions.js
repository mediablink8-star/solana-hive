function localParts(date,timeZone){const parts=new Intl.DateTimeFormat("en-US",{timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date),out=Object.fromEntries(parts.map(p=>[p.type,p.value]));return{weekday:out.weekday,hour:Number(out.hour),minute:Number(out.minute)};}
function inside(p,start,end){const t=p.hour*60+p.minute;return t>=start*60&&t<end*60;}
export function getForexSessionState(value=new Date()){
const date=value instanceof Date?value:new Date(value);if(!Number.isFinite(date.getTime()))throw new TypeError("A valid date is required");
const ny=localParts(date,"America/New_York"),london=localParts(date,"Europe/London");
const weekendClosed=ny.weekday==="Sat"||(ny.weekday==="Sun"&&ny.hour<17)||(ny.weekday==="Fri"&&ny.hour>=17);
const londonOpen=london.weekday!=="Sat"&&london.weekday!=="Sun"&&inside(london,8,17);
const newYorkOpen=ny.weekday!=="Sat"&&ny.weekday!=="Sun"&&inside(ny,8,17);
return{marketOpen:!weekendClosed,londonOpen,newYorkOpen,overlap:londonOpen&&newYorkOpen,checkedAt:date.toISOString(),timeBasis:"IANA local time zones; weekend close approximated at 17:00 New York"};
}
