import {useEffect,useRef} from 'react';
import {Camera,Route} from 'lucide-react';
import {Marker,type Map as GLMap} from 'maplibre-gl';
import {useMemories} from './store';
import type {MemoryRoute} from './model';
import './plan-stops.css';

function useStopUpload(route:MemoryRoute){
  const input=useRef<HTMLInputElement>(null);
  const index=useRef(0);
  function upload(i:number){
    const state=useMemories.getState();
    if(state.busy||state.locating.length)return;
    index.current=i;
    input.current?.click();
  }
  const picker=<input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,.heic,.heif"
    onChange={e=>{
      const files=Array.from(e.target.files??[]);
      e.target.value='';
      const state=useMemories.getState();
      if(!files.length||!state.data.albums.some(a=>a.id===state.albumId&&a.route===route))return;
      useMemories.setState({view:'map',focusStop:null,selectedId:null,hideRoute:false,date:'',filter:'all',page:0});
      void state.importFiles(files,route.stops[index.current]);
    }}/>;
  return {picker,upload};
}

export function PlanStops({route}:{route:MemoryRoute}){
  const s=useMemories();
  const {picker,upload}=useStopUpload(route);
  const visible=!s.hideRoute&&!s.date&&s.filter==='all'&&s.view==='map';
  function show(index:number|null){
    useMemories.setState({view:'map',focusStop:index,selectedId:null,hideRoute:false,filter:'all',date:'',page:0,
      fitRevision:s.fitRevision+Number(index===null)});
  }
  return <section className="plan-stops" aria-label="行程途经点">
    {picker}
    <header><Route size={16}/><strong>行程地点 · {route.stops.length}</strong>
      <button disabled={!!s.locating.length} onClick={()=>visible?useMemories.setState({hideRoute:true,focusStop:null}):show(null)}>
        {visible?'隐藏路线':'显示路线'}
      </button>
    </header>
    <div className="plan-stop-list">{route.stops.map((stop,i)=><div key={i} data-active={s.focusStop===i&&visible}>
      <button disabled={!!s.locating.length} onClick={()=>show(i)} title={stop.name}>
        <b>{i+1}</b><span>{stop.name}</span><small>第 {stop.day} 天</small>
      </button>
      <button disabled={s.busy||!!s.locating.length} title="在此上传照片" aria-label={`第 ${stop.day} 天 · 在${stop.name}上传照片`} onClick={()=>upload(i)}>
        <Camera size={17}/>
      </button>
    </div>)}</div>
  </section>;
}

export function PlanPins({map,route}:{map:GLMap;route:MemoryRoute}){
  const {upload,picker}=useStopUpload(route);
  const pick=useRef(upload);
  pick.current=upload;
  const photos=useMemories(s=>s.data.photos);
  useEffect(()=>{
    const layer='memory-plan-road';
    if(route.roads.length){
      map.addSource(layer,{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:route.roads}}});
      map.addLayer({id:layer,source:layer,type:'line',layout:{'line-join':'round','line-cap':'round'},
        paint:{'line-width':3,'line-opacity':.68,'line-color':'#176d60'}},'memory-points');
    }
    const occupied=new Set(photos.flatMap(p=>p.coordinate?[p.coordinate.longitude+','+p.coordinate.latitude]:[]));
    const markers=route.stops.map(({coordinate:c,name,day},i)=>{
      const el=document.createElement('button');
      el.className='memory-stop-pin';
      el.type='button';
      el.title='第 '+day+' 天 · '+name+' · 上传照片';
      el.setAttribute('aria-label',el.title);
      el.textContent=String(i+1);
      el.addEventListener('click',e=>{e.stopPropagation();pick.current(i);});
      const offset=occupied.has(c.longitude+','+c.latitude)?40:0;
      return new Marker({element:el,anchor:'bottom',offset:[offset,0]}).setLngLat([c.longitude,c.latitude]).addTo(map);
    });
    return ()=>{
      markers.forEach(m=>m.remove());
      if(map.getLayer(layer))map.removeLayer(layer);
      if(map.getSource(layer))map.removeSource(layer);
    };
  },[map,route,photos]);
  return picker;
}
