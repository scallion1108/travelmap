import {useEffect,useMemo,useRef,useState} from 'react';
import {Map as GLMap,Marker,NavigationControl} from 'maplibre-gl';
import {Camera} from 'lucide-react';
import {baseMapStyle} from '../services/base-map-style';
import {chooseAlbum,useMemories} from './store';
import {memoryView} from './memory-view';
import {MemoryPins} from './MemoryPins';
import {MemoryTimeline} from './MemoryTimeline';
import './memory-map.css';

function addLayers(map:GLMap){
  const empty={type:'FeatureCollection' as const,features:[]};
  map.addSource('memories',{type:'geojson',data:empty,cluster:true,clusterRadius:74,maxzoom:19,clusterMaxZoom:18});
  map.addLayer({id:'memory-points',type:'circle',source:'memories',
    paint:{'circle-radius':14,'circle-color':'#287363','circle-opacity':0.12}});
}

export function MemoryMap(){
  const host=useRef<HTMLDivElement>(null);
  const [map,setMap]=useState<GLMap|null>(null);
  const [error,setError]=useState('');
  const s=useMemories();
  const view=useMemo(()=>memoryView(s.data,s.albumId,s.onlyAlbum,s.filter,s.date),
    [s.data,s.albumId,s.onlyAlbum,s.filter,s.date]);
  const locating=s.locating.length>0;

  useEffect(()=>{
    const m=new GLMap({container:host.current!,style:baseMapStyle(),center:[99,29],zoom:5,
      maxZoom:18,renderWorldCopies:false});
    m.addControl(new NavigationControl());
    m.on('load',()=>{addLayers(m);setMap(m);});
    m.on('error',()=>setError('部分底图未加载，照片整理仍可使用。'));
    m.on('click',e=>{
      if(useMemories.getState().locating.length)
        useMemories.setState({temporary:{longitude:e.lngLat.lng,latitude:e.lngLat.lat,coordinateSystem:'WGS84'}});
    });
    const resize=new ResizeObserver(()=>m.resize());
    resize.observe(host.current!);
    return()=>{resize.disconnect();m.remove();};
  },[]);


  // Reframe only on navigation or an explicit request. Editing metadata should
  // leave a manually panned map in place.
  useEffect(()=>{
    if(!map)return;
    const points=view.timeline.flatMap(p=>p.coordinate?[p.coordinate]:[]);
    if(!points.length)return;
    map.resize();
    const lng=points.map(p=>p.longitude),lat=points.map(p=>p.latitude);
    const {clientHeight:h,clientWidth:w}=map.getContainer();
    const padding=Math.min(92,Math.floor(h*0.24),Math.floor(w*0.22));
    map.fitBounds([[Math.min(...lng),Math.min(...lat)],[Math.max(...lng),Math.max(...lat)]],
      {padding,maxZoom:14,duration:600});
  },[map,s.loaded,s.fitRevision,s.albumId,s.date,s.filter]);

  function focus(id:string){
    const point=s.data.photos.find(p=>p.id===id)?.coordinate;
    if(!point||!map)return;
    map.resize();
    map.flyTo({center:[point.longitude,point.latitude],zoom:Math.max(12,map.getZoom()),duration:600});
  }
  function select(id:string){
    if(s.selectedId===id)focus(id);
    else useMemories.setState({selectedId:id});
  }
  useEffect(()=>{
    if(map&&s.selectedId)focus(s.selectedId);
  },[s.selectedId,map]);

  useEffect(()=>{
    if(!map||!s.temporary)return;
    const marker=new Marker({draggable:true,color:'#2874d6'})
      .setLngLat([s.temporary.longitude,s.temporary.latitude]).addTo(map);
    const el=marker.getElement();
    el.setAttribute('aria-label','照片临时位置');
    el.dataset.longitude=String(s.temporary.longitude);
    el.dataset.latitude=String(s.temporary.latitude);
    el.style.zIndex='8';
    marker.on('dragend',()=>{
      const p=marker.getLngLat();
      useMemories.setState({temporary:{longitude:p.lng,latitude:p.lat,coordinateSystem:'WGS84'}});
    });
    return()=>{marker.remove();};
  },[map,s.temporary]);

  return <div className="memory-map" data-ready={!!map}>
    <div className="memory-stage">
      <div ref={host} className="memory-map-canvas"/>
      {map&&<MemoryPins map={map} view={view} selectedId={s.selectedId} select={select} locating={locating}/>}
      {error&&<p className="memory-map-note">{error}</p>}
      {!s.data.photos.length&&<div className="memory-map-empty">
        <Camera size={28}/><h3>让照片带你回到那一天</h3><p>导入照片后，带 GPS 的照片会自动出现在地图上。</p>
      </div>}
      <details className="memory-legend">
        <summary>{view.album?<><i style={{background:view.album.color}}/>{view.album.name}</>:'相册图例 · '+s.data.albums.length}</summary>
        <button onClick={()=>chooseAlbum(null)} aria-pressed={!view.album}>全部旅行记忆</button>
        {s.data.albums.map(a=><button key={a.id} onClick={()=>chooseAlbum(a.id)} aria-pressed={a.id===s.albumId}>
          <i style={{background:a.color}}/>{a.name}
        </button>)}
        <small>叠放数字表示照片数量<br/>起 / 终 · 分段起点与终点<br/>实线 · 同日　虚线 · 跨日<br/>箭头指向下一处拍摄地</small>
      </details>
    </div>
    {!!view.timeline.length&&!locating&&<MemoryTimeline view={view} selectedId={s.selectedId} select={select}/>}
  </div>;
}

