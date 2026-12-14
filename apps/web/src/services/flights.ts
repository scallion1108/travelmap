import type {Flight} from '../../../../extensions/flight-reader/parser.js';
import airports from './airports.json';
import {validStartDate,dayDate} from './trip-days';

export const cities:Record<string,string> = {
  ...Object.fromEntries(Object.entries(airports).map(([code,[name]])=>[code,name.replace('/','·')])),
  'sha-airport':'上海·虹桥','ctu-airport':'成都·双流',
  sha:'上海',bjs:'北京',can:'广州',szx:'深圳',hgh:'杭州',nkg:'南京',wuh:'武汉',xiy:'西安',
  ctu:'成都',ckg:'重庆',kmg:'昆明',ljg:'丽江',dlu:'大理',dig:'迪庆',lxa:'拉萨',lzy:'林芝',
  jhg:'西双版纳',tcz:'腾冲',lum:'芒市',kgt:'康定',dcy:'稻城',xnn:'西宁',
  cgo:'郑州',csx:'长沙',tao:'青岛',xmn:'厦门',foc:'福州',tna:'济南',hfe:'合肥',kwe:'贵阳',
  urc:'乌鲁木齐',lhw:'兰州',syx:'三亚',hak:'海口',tsn:'天津',hrb:'哈尔滨',she:'沈阳',ngb:'宁波'
};
export type Query = {origin:string;destination:string;date:string};
export type Quote = Query & Flight & {captured:number; source:'page'|'paste'};
const metro:Record<string,string>={pvg:'sha','sha-airport':'sha',pek:'bjs',pkx:'bjs',tfu:'ctu','ctu-airport':'ctu'};
export const cityCode=(code:string)=>metro[code]??code;
export const displayCode=(code:string)=>code.split('-')[0].toUpperCase();
const important=['sha','bjs','can','szx','ctu','kmg','ljg','dlu','dig','lxa','ckg','hgh','xiy','wuh'];
const catalog=Object.entries(airports).map(([iata,[full,english]])=>{
  const code=['sha','ctu'].includes(iata)?iata+'-airport':iata;
  const name=full.replace('/','');
  const search=[iata,name,cities[code],english].join(' ').toLowerCase();
  return {code,name,search};
});
for(const [code,english] of Object.entries({sha:'shanghai',ctu:'chengdu',bjs:'beijing'})){
  catalog.push({code,name:cities[code]+' · 全部机场',search:[code,cities[code],english].join(' ')});
}
export function findAirports(input:string){
  const term=input.trim().toLowerCase().replace(/国际|机场/g,'');
  if(!term)return important.map(code=>catalog.find(v=>v.code===code)!);
  return catalog.filter(v=>v.search.includes(term)).sort((a,b)=>{
    const rank=(code:string)=>Number(displayCode(code).toLowerCase()===term)*2+Number(['sha','ctu','bjs'].includes(code));
    return rank(b.code)-rank(a.code);
  });
}
export function matchesAirport(code:string,name:string){
  return !metro[code]||name.includes(cities[code].split('·')[1]);
}
export const ctripUrl = (q:Query) =>
  'https://flights.ctrip.com/online/list/oneway-'+cityCode(q.origin)+'-'+cityCode(q.destination)+'?depdate='+q.date;
export const quoteId = (q:Quote) => [cityCode(q.origin),cityCode(q.destination),q.date,q.number,q.depart].join('|');

export function isQuote(row:Quote) {
  return row && [row.origin,row.destination,row.number,row.depart,row.arrive].every(s=>typeof s==='string')
    && (row.airline===undefined||typeof row.airline==='string'&&row.airline.length<=20)
    && row.origin!==row.destination && Object.hasOwn(cities,row.origin) && Object.hasOwn(cities,row.destination)
    && validStartDate(row.date) && Number.isFinite(row.captured) && ['page','paste'].includes(row.source)
    && [row.from,row.to].every(s=>typeof s==='string' && s.length<30)
    && /^[A-Z0-9]{2}\d{3,4}$/.test(row.number)
    && [row.depart,row.arrive].every(t=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t))
    && typeof row.overnight==='boolean' && Number.isInteger(row.price) && row.price>0 && row.price<100000;
}
export function readSaved(key:string):Quote[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter(isQuote) : [];
  } catch { return []; }
}

export function restoreFlights(value:unknown):Quote[]{
  if(!Array.isArray(value))return [];
  const unique=new Map<string,Quote>();
  for(const row of value){
    if(!isQuote(row))continue;
    const {origin,destination,date,number,depart,arrive,overnight,price,from,to,captured,source,airline}=row;
    unique.set(quoteId(row),{origin,destination,date,number,depart,arrive,overnight,price,from,to,captured,source,airline});
  }
  return [...unique.values()].sort((a,b)=>(a.date+a.depart).localeCompare(b.date+b.depart));
}

const airlines:Record<string,string>={
  MU:'东方航空',CA:'中国国航',CZ:'南方航空',HU:'海南航空',JD:'首都航空','9C':'春秋航空','3U':'四川航空',
  HO:'吉祥航空',FM:'上海航空',MF:'厦门航空',ZH:'深圳航空',SC:'山东航空',G5:'华夏航空',EU:'成都航空',
  '8L':'祥鹏航空',TV:'西藏航空',PN:'西部航空',KN:'联合航空',KY:'昆明航空',GS:'天津航空',GJ:'长龙航空',
  BK:'奥凯航空',QW:'青岛航空',AQ:'九元航空',JR:'幸福航空',A6:'红土航空',Y8:'金鹏航空',DR:'瑞丽航空'
};
export const carrier=(row:Flight)=>airlines[row.number.slice(0,2)]||row.airline||row.number.slice(0,2);
export const emptyFilters={airline:'',depart:'',arrive:'',min:'',max:''};
export function matchesFilters(row:Quote,f:typeof emptyFilters){
  const period=(time:string,slot:string)=>slot===''||Math.floor(Number(time.slice(0,2))/6)===Number(slot);
  return (!f.airline||row.number.slice(0,2)===f.airline)&&period(row.depart,f.depart)&&period(row.arrive,f.arrive)
    &&(!f.min||row.price>=Number(f.min))&&(!f.max||row.price<=Number(f.max));
}
export type FareDay={date:string;price:number};
export function weekOf(date:string){
  return validStartDate(date)?Array.from({length:7},(_,i)=>dayDate(date,i-3)):[];
}
export type TripMode='single'|'round'|'open';
export function returnLeg(mode:TripMode,out:Query,back:Query){
  return {origin:mode==='open'?back.origin:out.destination,destination:out.origin,date:back.date};
}
