import type { Coordinate, Place, PlaceCategory, ReverseGeocodeResult } from '../../../packages/shared-types/src/index.ts';
import { gcj02ToWgs84Approx, inGcjBounds } from '../../../packages/geo-utils/src/gcj02.ts';

export class ApiError extends Error {
  status:number;code:string;
  constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code;}
}
const text=(v:unknown)=>typeof v==='string'?v:'';
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const array=(v:unknown)=>Array.isArray(v)?v:[];
function coordinate(value:unknown):Coordinate<'GCJ-02'>|null{
  if(typeof value!=='string'||!/^\d+(\.\d+)?,\d+(\.\d+)?$/.test(value))return null;
  const [longitude,latitude]=value.split(',').map(Number);
  return inGcjBounds(longitude,latitude)?{longitude,latitude,coordinateSystem:'GCJ-02'}:null;
}
function category(type:string):PlaceCategory{
  if(type.startsWith('10'))return 'hotel';if(type.startsWith('05'))return 'restaurant';if(type.startsWith('09'))return 'hospital';if(type.startsWith('15'))return 'transport';if(type.startsWith('11'))return 'nature';if(type.startsWith('14'))return 'culture';if(type.startsWith('0101'))return 'fuel';if(type.startsWith('0111'))return 'charging';return 'viewpoint';
}
export function normalizePoi(value:unknown):Place|null{
  const p=object(value),id=text(p.id),name=text(p.name),original=coordinate(p.location),adcode=text(p.adcode);
  if(!/^[A-Za-z0-9]{5,40}$/.test(id)||!name||!original||/^(71|81|82)/.test(adcode))return null;
  const now=new Date().toISOString();
  return {id:`amap-${id}`,name:name.slice(0,160),address:[p.pname,p.cityname,p.adname,p.address].map(text).filter((v,i,a)=>v&&a.indexOf(v)===i).join('')||'暂无地址',category:category(text(p.typecode)),source:'amap',sourceId:id,updatedAt:now,fetchedAt:now,coordinate:gcj02ToWgs84Approx(original),originalCoordinate:original,coordinateConversion:'gcj02-iterative-approx',coordinateRole:'representative',description:'高德地点资料；地图坐标经近似转换，入口及道路可达性请以实际情况为准。'};
}
export class AmapClient {
  private key:()=>string;private fetcher:typeof fetch;
  private active=0;
  constructor(key:()=>string,fetcher:typeof fetch=fetch){this.key=key;this.fetcher=fetcher;}
  configured(){return Boolean(this.key().trim());}
  async request(path:string,params:Record<string,string>,signal?:AbortSignal,version:'v3'|'v5'='v3'){
    const key=this.key().trim();if(!key)throw new ApiError(503,'NOT_CONFIGURED','在线地点服务尚未配置，可继续使用本地景点与地图选点。');
    if(this.active>=3)throw new ApiError(429,'BUSY','查询较多，请稍后重试。');
    const url=new URL(`https://restapi.amap.com/${version}/${path}`);url.search=new URLSearchParams({...params,key,output:'JSON'}).toString();
    this.active++;
    try {
      const response=await this.fetcher(url,{signal:AbortSignal.any([AbortSignal.timeout(10000),...(signal?[signal]:[])])});
      if(!response.ok)throw new ApiError(502,'UPSTREAM_HTTP','地点服务暂时不可用，请稍后重试。');
      const data=object(await response.json());
      if(data.status!=='1'){
        const code=text(data.infocode);
        if(['20800','20801','20802','20803','20011'].includes(code))throw new ApiError(422,'NO_ROUTE','此路段无法规划驾车路线，请改选道路入口或停车场。');
        if(['10003','10004','10010','10014','10019','10020','10021','10044'].includes(code))throw new ApiError(429,'QUOTA','高德查询额度或频率已达限制，请稍后重试或检查服务配额。');
        if(['10001','10002','10005','10006','10007','10008','10009','10012','10013','10041'].includes(code))throw new ApiError(503,'AUTH','高德服务权限或 Key 配置有误，请检查服务端配置。');
        throw new ApiError(502,'UPSTREAM','高德未能完成查询，请稍后重试。');
      }
      return data;
    }catch(error){if(error instanceof ApiError)throw error;if(signal?.aborted)throw new ApiError(499,'CANCELLED','查询已取消');throw new ApiError(502,'UNAVAILABLE','地点服务连接失败或超时，请重试。');}
    finally{this.active--;}
  }
  async search(query:string,signal?:AbortSignal){
    const data=await this.request('place/text',{keywords:query,offset:'10',page:'1',extensions:'base'},signal);
    return array(data.pois).map(normalizePoi).filter((p):p is Place=>Boolean(p));
  }
  async detail(id:string,signal?:AbortSignal){
    const data=await this.request('place/detail',{id,extensions:'base'},signal),place=array(data.pois).map(normalizePoi).find(Boolean);
    if(!place)throw new ApiError(404,'NOT_FOUND','该地点暂无可用资料。');return place;
  }
  async hotels(point:Coordinate<'WGS84'>,signal?:AbortSignal){
    const converted=await this.request('assistant/coordinate/convert',{locations:point.longitude.toFixed(6)+','+point.latitude.toFixed(6),coordsys:'gps'},signal);
    if(!coordinate(converted.locations))throw new ApiError(422,'UNSUPPORTED','暂时无法查询此处住宿。');
    const data=await this.request('place/around',{location:String(converted.locations),types:'100000',radius:'10000',sortrule:'distance',offset:'15',page:'1',extensions:'base'},signal);
    return array(data.pois).map(normalizePoi).filter((p):p is Place=>p?.category==='hotel');
  }
  async reverse(point:Coordinate<'WGS84'>,signal?:AbortSignal):Promise<ReverseGeocodeResult>{
    // Use the official forward conversion, keeping the user's original marker coordinate intact.
    const converted=await this.request('assistant/coordinate/convert',{locations:`${point.longitude.toFixed(6)},${point.latitude.toFixed(6)}`,coordsys:'gps'},signal);
    const gcj=coordinate(converted.locations);if(!gcj)throw new ApiError(422,'UNSUPPORTED','此位置暂无国内地址查询结果。');
    const data=await this.request('geocode/regeo',{location:`${gcj.longitude.toFixed(6)},${gcj.latitude.toFixed(6)}`,extensions:'all',radius:'1000',roadlevel:'0'},signal);
    const result=object(data.regeocode),address=text(result.formatted_address),component=object(result.addressComponent);
    if(/^(71|81|82)/.test(text(component.adcode)))throw new ApiError(422,'UNSUPPORTED','当前仅提供中国大陆地址查询。');
    return {coordinate:point,address,nearby:array(result.pois).slice(0,5).map(p=>({name:text(object(p).name),address:text(object(p).address)})).filter(p=>p.name),provider:'amap',updatedAt:new Date().toISOString()};
  }
}
