import { useEffect, useState } from 'react';
import { Search, X, MapPin, Mountain, ArrowUpRight } from 'lucide-react';
import type { Place } from '@travelmap/shared-types';
import { regions } from '@travelmap/geo-utils';
import { LocalPlaceProvider } from '../../services/places';
import { onlinePlaces } from '../../services/online-places';

export function PlaceSearch({places,onRegion,onPlace}:{places:Place[];onRegion:(id:string)=>void;onPlace:(place:Place)=>void}){
  const [query,setQuery]=useState(''),[open,setOpen]=useState(false),[configured,setConfigured]=useState<boolean|null>(null);
  const [remote,setRemote]=useState<Place[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const q=query.trim(),regionResults=regions.filter(r=>r.name.includes(q)),local=q?new LocalPlaceProvider(places).searchPlaces(q).slice(0,8):[];
  const close=()=>{setOpen(false);setQuery('');setRemote([]);};
  const choosePlace=(place:Place)=>{onPlace(place);close();};
  const chooseRegion=(id:string)=>{onRegion(id);close();};
  useEffect(()=>{if(!open)return;const c=new AbortController();setConfigured(null);setError('');onlinePlaces.status(c.signal).then(result=>{if(!c.signal.aborted)setConfigured(result.configured);}).catch(()=>{if(!c.signal.aborted){setConfigured(false);setError('在线服务连接失败，可继续搜索本机地点。');}});return()=>c.abort();},[open,retry]);
  useEffect(()=>{
    const c=new AbortController();setRemote([]);setLoading(false);
    if(!open||!configured||q.length<2||q.length>80)return()=>c.abort();
    setError('');setLoading(true);
    const timer=setTimeout(()=>{void onlinePlaces.searchPlaces(q,c.signal).then(places=>{if(!c.signal.aborted)setRemote(places);}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'查询失败。');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});},450);
    return()=>{clearTimeout(timer);c.abort();};
  },[q,open,configured,retry]);
  useEffect(()=>{const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[]);
  const remoteOnly=remote.filter(p=>!local.some(l=>l.id===p.id));
  return <div className="search-wrap"><div className="search-box"><Search size={20}/><input aria-label="搜索区域或景点" placeholder="搜索区域、景点或地点…" value={query} maxLength={80} onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){if(regionResults[0])chooseRegion(regionResults[0].id);else if(local[0])choosePlace(local[0]);else if(remoteOnly[0])choosePlace(remoteOnly[0]);}}}/>{query?<button className="icon-button" aria-label="清除搜索" onClick={()=>setQuery('')}><X size={16}/></button>:<span className="search-key">↵</span>}</div>
    {open&&<div className="popover search-results" aria-label="地点搜索结果"><div className="search-caption">区域 · 本机地点 · 高德在线<button aria-label="关闭搜索" onClick={()=>setOpen(false)}><X size={14}/></button></div>
      {regionResults.map(r=><button key={r.id} onClick={()=>chooseRegion(r.id)}><MapPin size={16}/>{r.name}<small>区域</small><ArrowUpRight size={14}/></button>)}
      {local.map(p=><button key={p.id} onClick={()=>choosePlace(p)}><Mountain size={16}/>{p.name}<small>本机 · {p.address}</small></button>)}
      {remoteOnly.map(p=><button key={p.id} onClick={()=>choosePlace(p)}><MapPin size={16}/>{p.name}<small>高德 · {p.address}</small></button>)}
      {loading&&<p aria-live="polite">正在查询高德地点…</p>}
      {error?<div className="online-search-message" aria-live="polite"><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>重试在线查询</button></div>:configured===false?<div className="online-search-message"><p>在线服务尚未配置，当前显示本机结果。</p><button onClick={()=>setRetry(n=>n+1)}>重新检测服务</button></div>:q.length===1?<p>输入至少 2 个字符查询在线地点。</p>:q&&!loading&&!local.length&&!regionResults.length&&!remoteOnly.length&&configured===true?<p>未找到相关地点，可更换关键词或点击地图选点。</p>:null}
      {configured&&<p className="online-source">在线资料 © 高德地图 · 最多显示 10 条 · 地图位置为近似转换坐标</p>}
    </div>}
  </div>;
}
