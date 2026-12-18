import {useEffect,useRef,useState} from 'react';
import {ExternalLink,ClipboardPaste} from 'lucide-react';
import type {Place} from '@travelmap/shared-types';
import {hotelQuery,hotelUrl} from '../../services/hotels';
import {parseHotelPrice,selectedPrice,type HotelPrice} from '../../../../../extensions/flight-reader/hotel-price.js';

export function HotelQuote({hotel,checkin,checkout,rooms,apply,editRevision}:{
  hotel:Place;checkin:string;checkout:string;rooms:number;editRevision:number;
  apply:(value:number,basis:HotelPrice['basis'])=>void;
}){
  const [paste,toggle]=useState(false);
  const [raw,setRaw]=useState('');
  const [message,setMessage]=useState('');
  const [linked,setLinked]=useState(()=>document.documentElement.dataset.travelmapHotels==='1');
  const request=useRef('');
  const timer=useRef<number|undefined>(undefined);
  const q=hotelQuery(hotel,checkin,checkout,rooms);
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
  const valid=checkin>=today&&checkout>checkin&&Number.isInteger(rooms)&&rooms>0&&rooms<=99;
  function cancel(){
    clearTimeout(timer.current);
    if(request.current)window.dispatchEvent(new CustomEvent('travelmap:cancel-hotel',{detail:request.current}));
    request.current='';
  }
  useEffect(()=>{
    setMessage('');
    const receive=(e:MessageEvent)=>{
      const d=e.data;
      if(e.source!==window||e.origin!==location.origin||!request.current||d?.type!=='travelmap:hotel-price'||d.id!==request.current)return;
      if(d.failed){cancel();setLinked(false);setMessage('助手连接中断，请刷新网页或粘贴报价。');return;}
      if(d.status){
        const reasons:Record<string,string>={city:'城市未匹配',dates:'日期未匹配',rooms:'房间数未匹配',unmatched:'暂未识别到唯一匹配的酒店报价',verify:'携程需要登录或验证'};
        setMessage((reasons[d.status]??'正在核对房价')+'，暂未带入价格。');return;
      }
      if(typeof d.value!=='number'||selectedPrice(String(d.value))!==d.value||!['night','total'].includes(d.basis))return;
      apply(d.value,d.basis);
      setMessage(d.estimate?'携程起价 · 按每间每晚估算，保存住宿后计入预算':'已带入携程报价 · 保存住宿后计入预算');
      cancel();
    };
    window.addEventListener('message',receive);
    return ()=>{window.removeEventListener('message',receive);cancel();};
  },[editRevision]);
  const quote=parseHotelPrice(raw),value=selectedPrice(raw);
  function accept(rate:number,basis:HotelPrice['basis']){
    cancel();apply(rate,basis);toggle(false);setRaw('');setMessage('已带入报价 · 保存住宿后计入预算');
  }
  return <div className="hotel-quote">
    <button type="button" disabled={!valid} data-hotel-query={linked&&valid?JSON.stringify(q):undefined}
      onClick={e=>{
        if(!linked){window.open(hotelUrl(q),'_blank','noopener,noreferrer');toggle(true);return;}
        const id=e.currentTarget.dataset.hotelRequest;
        if(!id){setLinked(false);setMessage('请刷新页面后重试。');return;}
        clearTimeout(timer.current);request.current=id;
        setMessage('等待携程报价 · 正在按酒店全名搜索并核对入住信息…');
        timer.current=window.setTimeout(()=>{cancel();setMessage('查价已结束，可重新查询或粘贴报价。');},300000);
      }}><ExternalLink size={15}/>携程查价</button>
    <button type="button" aria-expanded={paste} onClick={()=>toggle(!paste)}><ClipboardPaste size={15}/>粘贴报价</button>
    {!valid?<small>{!checkin?'请先设置行程出发日期':checkin<today?'入住日期已过，请更改行程日期':'请检查日期和房间数'}</small>:
      !linked?<small>自动带回房价需携程助手 0.4.3，当前可粘贴报价。</small>:
      !document.documentElement.dataset.travelmapHotelVersion&&<small>请重新加载 0.4.3 助手并刷新页面，启用自动搜索。</small>}
    {message&&<small role="status">{message}</small>}
    {paste&&<>
      <textarea aria-label="携程房价" placeholder="粘贴单条房价，如每间每晚 ¥360 或整段总价 ¥1,280" value={raw} maxLength={900} onChange={e=>setRaw(e.target.value)}/>
      {quote?<button type="button" onClick={()=>accept(quote.value,quote.basis)}>带入{quote.basis==='night'?'每间每晚':'整段总价'} ¥{quote.value}</button>:
        value?<>{(['night','total'] as const).map(k=><button type="button" key={k} onClick={()=>accept(value,k)}>{k==='night'?'每间每晚':'整段总价'} ¥{value}</button>)}</>:
        raw.trim()&&<small>未能确认计价方式，请只粘贴一个房价数字。</small>}
    </>}
  </div>;
}
