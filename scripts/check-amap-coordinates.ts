// Manual live verification only; never run as part of the automated test suite.
import { mkdirSync,writeFileSync } from 'node:fs';
import { readServerEnv } from '../apps/api/src/config.ts';
import { gcj02ToWgs84Approx,wgs84ToGcj02Approx } from '../packages/geo-utils/src/gcj02.ts';
const {key}=readServerEnv();if(!key)throw new Error('未配置 AMAP_WEB_SERVICE_KEY');
const checks=[];
for(const [name,longitude,latitude] of [['北京参考点',116.404,39.915],['成都参考点',104.066541,30.657376],['梅里参考点',98.68333,28.43833]] as const){
  const wgs={longitude,latitude,coordinateSystem:'WGS84' as const};
  const url=new URL('https://restapi.amap.com/v3/assistant/coordinate/convert');url.search=new URLSearchParams({key,coordsys:'gps',locations:`${longitude},${latitude}`,output:'JSON'}).toString();
  let data;try{const response=await fetch(url,{signal:AbortSignal.timeout(10000)});data=await response.json();}catch{throw new Error('官方坐标参考请求失败');}
  if(data.status!=='1'||typeof data.locations!=='string')throw new Error('官方坐标参考不可用');
  const [lng,lat]=data.locations.split(',').map(Number),official={longitude:lng,latitude:lat,coordinateSystem:'GCJ-02' as const},inverse=gcj02ToWgs84Approx(official),forward=wgs84ToGcj02Approx(wgs);
  const meters=(a:{longitude:number;latitude:number},b:{longitude:number;latitude:number})=>Math.hypot((a.longitude-b.longitude)*111320*Math.cos(latitude*Math.PI/180),(a.latitude-b.latitude)*111320);
  checks.push({name,wgs84:wgs,officialGcj02:official,inverseErrorMeters:meters(inverse,wgs),forwardErrorMeters:meters(forward,official)});
}
if(checks.some(c=>!Number.isFinite(c.inverseErrorMeters)||c.inverseErrorMeters>10))throw new Error('坐标校验超过 10m 门限，需检查转换实现');
const directory=new URL('../data/coordinate-checks/',import.meta.url);mkdirSync(directory,{recursive:true});
writeFileSync(new URL('amap-reference.json',directory),JSON.stringify({provider:'amap-official-gps-convert',checkedAt:new Date().toISOString(),checks},null,2));
console.log(JSON.stringify(checks.map(c=>({name:c.name,inverseErrorMeters:Number(c.inverseErrorMeters.toFixed(3)),forwardErrorMeters:Number(c.forwardErrorMeters.toFixed(3))})),null,2));
