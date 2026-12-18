import {useEffect,useMemo,useRef,useState} from 'react';
import {MapPin} from 'lucide-react';
import type {Place} from '@travelmap/shared-types';
import {routeDistance} from '../../../../../packages/geo-utils/src/route-plan';
import {routeStops} from '../../services/journey';
import {onlinePlaces} from '../../services/online-places';
import {usePlacesStore} from '../../stores/places-store';
import {HotelMapPreview} from './HotelMapPreview';

type Point=Place['coordinate'];
type Center={id:string;name:string;coordinate:Point;label:string};

export function HotelSearch({places,hotel,revision,choose}:{
  places:Place[];hotel?:Place;revision:number;choose:(place?:Place)=>void;
}){
  const {days,stops,activeDayId,readOnly}=usePlacesStore();
  const {options,preferred}=useMemo(()=>{
    const route=routeStops({days,stops},activeDayId);
    const last=route.reduce((end,s,i)=>s.role==='lodging'?end:i,-1);
    const options=route.flatMap((s,i)=>{
      const place=places.find(v=>v.id===s.placeId);
      if(!place)return [];
      const role=i===last?'终点':i===0&&('carried' in s||s.role!=='lodging')?'起点':s.role==='lodging'?'住宿':'途经点';
      return [{id:'stop-'+i,name:place.name,coordinate:place.coordinate,label:(i+1)+' · '+role+' · '+place.name}];
    });
    return {options,preferred:options.find(v=>v.id==='stop-'+last)??options.at(-1)};
  },[days,stops,activeDayId,places]);
  const [origin,setOrigin]=useState<Center>();
  const [nearby,setNearby]=useState(false);
  const [picking,setPicking]=useState(false);
  const [results,setResults]=useState<Place[]>([]),[query,setQuery]=useState(''),[message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null);
  const region=useRef<HTMLDivElement>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  useEffect(()=>setPicking(false),[revision]);
  function beginPick(){
    controller.current?.abort();
    setMessage('');
    setPicking(true);
  }
  useEffect(()=>{
    if(!picking)return;
    const cancel=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!region.current?.closest('[hidden]')){e.preventDefault();setPicking(false);}
    };
    window.addEventListener('keydown',cancel,true);
    return ()=>window.removeEventListener('keydown',cancel,true);
  },[picking]);
  const center=origin??preferred;
  const distance=(v:Place,from?:Center)=>from?routeDistance(v.coordinate,from.coordinate):0;
  async function search(near?:Center){
    setPicking(false);
    controller.current?.abort();
    const current=new AbortController();controller.current=current;
    setNearby(!!near);
    if(near){
      const booked=hotel&&stops.some(s=>s.placeId===hotel.id&&s.role==='lodging'&&s.dayId===activeDayId);
      if(hotel&&!booked&&origin!==near)choose(undefined);
      setOrigin(near);setQuery('');
    }
    setMessage('正在查询…');setResults([]);
    try{
      const items=near?await onlinePlaces.hotels(near.coordinate,current.signal):await onlinePlaces.searchPlaces(query.trim(),current.signal);
      if(current.signal.aborted)return;
      const from=near??center;
      const matches=items.filter(v=>v.category==='hotel').sort((a,b)=>distance(a,from)-distance(b,from));
      setResults(matches);setMessage(matches.length?'':'未找到住宿，请换个地点或关键词。');
    }catch(e){if(!current.signal.aborted)setMessage(e instanceof Error?e.message:'查询失败');}
  }
  function pick(coordinate:Point){
    const {longitude,latitude}=coordinate;
    void search({id:'custom',coordinate,name:'地图选点',label:'自选 · '+longitude.toFixed(4)+', '+latitude.toFixed(4)});
  }
  return <>
    <HotelMapPreview items={results} selected={hotel} revision={revision} choose={choose}
      stops={options} origin={nearby?origin:undefined} pick={picking?pick:undefined}/>
    {!readOnly&&<>
      <div className="hotel-origin" ref={region}>
        <label htmlFor="hotel-origin"><MapPin size={15}/>查找附近住宿</label>
        <div>
          <select id="hotel-origin" value={picking?'pick':center?.id??''} onChange={e=>{
            const id=e.target.value;
            if(id==='pick'){beginPick();return;}
            const next=id==='custom'?origin:options.find(v=>v.id===id);
            if(next)void search(next);
          }}>
            {!center&&<option value="" disabled>当天暂无行程地点</option>}
            {options.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
            {origin?.id==='custom'&&<option value="custom">{origin.label}</option>}
            <option value="pick">在地图上选点</option>
          </select>
          {picking?<button type="button" onClick={()=>setPicking(false)}>取消</button>:
            center?<button type="button" aria-label={'查找「'+center.name+'」附近住宿'} onClick={()=>search(center)}>查附近</button>:
            <button type="button" onClick={beginPick}>地图选点</button>}
        </div>
        {picking&&<small role="status">点击地图任意位置查找附近住宿，按 Esc 取消</small>}
      </div>
      <div className="hotel-search"><input aria-label="酒店名称" placeholder="城市或酒店名称" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(query.trim().length>=2)void search();}}}/>
        <button type="button" disabled={query.trim().length<2} onClick={()=>search()}>搜索</button></div>
      {message&&<small role="status">{message}</small>}
      {!!results.length&&<div className="hotel-results">{results.map((v,i)=><button type="button" key={v.id} aria-pressed={hotel?.id===v.id} onClick={()=>{setPicking(false);choose(v);}}>
        <span>{i+1}</span><b>{v.name}</b><small>{center?'直线 '+(distance(v,center)/1000).toFixed(1)+' km · ':''}{v.address}</small>
      </button>)}</div>}
    </>}
  </>;
}
