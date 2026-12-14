import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Coordinate } from '../../../packages/shared-types/src/index.ts';
import { AmapClient, ApiError } from './amap.ts';
import { DrivingService,validateRouteInput } from './driving.ts';

async function readJson(req:IncomingMessage){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new ApiError(415,'CONTENT_TYPE','请使用 JSON 提交路线地点。');
  let size=0;const chunks:Buffer[]=[];
  for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>32768)throw new ApiError(413,'BODY_SIZE','路线请求过大。');chunks.push(Buffer.from(chunk));}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new ApiError(400,'JSON','路线请求 JSON 无效。');}
}

export function createApiHandler(client:AmapClient){
  let windowStart=0,requests=0;
  const driving=new DrivingService(client);
  return async(req:IncomingMessage,res:ServerResponse,next?:()=>void)=>{
    const url=new URL(req.url??'/', 'http://localhost');
    if(!url.pathname.startsWith('/api/')){if(next)next();else{res.statusCode=404;res.end();}return;}
    const send=(status:number,value:unknown)=>{if(res.destroyed)return;res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(value));};
    const controller=new AbortController();const cancel=()=>{if(!res.writableEnded)controller.abort();};res.on('close',cancel);
    try{
      const isDriving=url.pathname==='/api/routes/driving';
      if(req.method!==(isDriving?'POST':'GET'))throw new ApiError(405,'METHOD',isDriving?'路线接口请使用 POST。':'此接口仅支持 GET 请求。');
      if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw new ApiError(403,'ORIGIN','不允许跨站查询。');
      if(req.headers['sec-fetch-site']==='cross-site')throw new ApiError(403,'ORIGIN','不允许跨站查询。');
      if(url.pathname==='/api/places/status'){send(200,{configured:client.configured(),provider:'amap'});return;}
      const now=Date.now();if(now-windowStart>60000){windowStart=now;requests=0;}if(++requests>60)throw new ApiError(429,'RATE_LIMIT','查询过于频繁，请稍后重试。');
      if(isDriving){
        const {points,strategy,dayId}=validateRouteInput(await readJson(req));
        send(200,await driving.calculate(points,strategy,AbortSignal.any([controller.signal,AbortSignal.timeout(55000)]),dayId));
      }else if(url.pathname==='/api/places/search'){
        const q=(url.searchParams.get('q')??'').trim();if(q.length<2||q.length>80)throw new ApiError(400,'QUERY','请输入 2–80 个字符的地点名称。');
        send(200,{places:await client.search(q,controller.signal)});
      }else if(url.pathname==='/api/places/reverse'||url.pathname==='/api/places/hotels'){
        const lng=url.searchParams.get('longitude'),lat=url.searchParams.get('latitude');
        if(!lng||!lat||!/^[-+]?\d+(\.\d+)?$/.test(lng)||!/^[-+]?\d+(\.\d+)?$/.test(lat)||url.searchParams.get('coordinateSystem')!=='WGS84')throw new ApiError(400,'COORDINATE','请传入有效 WGS84 经纬度。');
        const point:Coordinate<'WGS84'>={longitude:Number(lng),latitude:Number(lat),coordinateSystem:'WGS84'};
        if(Math.abs(point.longitude)>180||Math.abs(point.latitude)>90)throw new ApiError(400,'COORDINATE','经纬度超出范围。');
        if(url.pathname==='/api/places/hotels')send(200,{places:await client.hotels(point,controller.signal)});
        else send(200,await client.reverse(point,controller.signal));
      }else if(url.pathname.startsWith('/api/places/amap-')){
        const id=url.pathname.slice('/api/places/amap-'.length);if(!/^[a-zA-Z0-9]{5,40}$/.test(id))throw new ApiError(400,'ID','地点 ID 无效。');
        send(200,{place:await client.detail(id,controller.signal)});
      }else throw new ApiError(404,'NOT_FOUND','接口不存在。');
    }catch(error){const known=error instanceof ApiError?error:new ApiError(500,'INTERNAL','地点查询暂时不可用。');send(known.status,{error:{code:known.code,message:known.message}});}
    finally{res.off('close',cancel);}
  };
}
