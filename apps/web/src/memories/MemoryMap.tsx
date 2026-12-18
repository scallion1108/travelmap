import {PlanPins} from './PlanStops';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LngLatBounds,Map as GLMap,Marker,NavigationControl} from 'maplibre-gl';
import {useWorkspaceMap} from '../services/workspace-map';
import {useMapStore} from '../stores/map-store';
import {Camera} from 'lucide-react';
import {baseMapStyle} from '../services/base-map-style';
import {chooseAlbum,useMemories} from './store';
import type {Photo} from './model';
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

export function usePhotoMap(){
  const host=useRef<HTMLDivElement>(null);
  const [map,setMap]=useState<GLMap|null>(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    const m=new GLMap({container:host.current!,style:baseMapStyle(),center:[99,29],zoom:5,
      maxZoom:18,renderWorldCopies:false});
    m.addControl(new NavigationControl());
    m.on('load',()=>{addLayers(m);setMap(m);});
    m.on('error',()=>setError('部分底图未加载，照片整理仍可使用。'));
    const resize=new ResizeObserver(()=>m.resize());
    resize.observe(host.current!);
    return()=>{resize.disconnect();m.remove();};
  },[]);

  return {host,map,error};
}

export function fitPhotos(map:GLMap,photos:Pick<Photo,'coordinate'>[],duration=600){
  const bounds=new LngLatBounds();
  for(const {coordinate:c} of photos){
    if(c)bounds.extend([c.longitude,c.latitude]);
  }
  if(bounds.isEmpty())return;
  map.resize();
  const {clientHeight:h,clientWidth:w}=map.getContainer();
  const edge=Math.min(92,Math.floor(h*0.24),Math.floor(w*0.22));
  const toolbar=map.getContainer().closest('.memory-display')?.querySelector<HTMLElement>('.floating-toolbar');
  const padding=toolbar?{
    top:Math.min(Math.floor(h*.39),toolbar.offsetTop+toolbar.offsetHeight+48),
    bottom:edge,left:edge,right:edge,
  }:edge;
  map.fitBounds(bounds,{padding,maxZoom:14,duration});
}

export function MemoryMap({active}:{active:boolean}){
  const workspace=useWorkspaceMap();
  const host=useRef<HTMLDivElement>(null);
  const [ready,setReady]=useState<GLMap|null>(null);
  const map=active?ready:null;
  const error=useMapStore(state=>state.error);
  const entering=useRef(false);
  useLayoutEffect(()=>{
    if(!active||!host.current)return;
    const {data,locating}=useMemories.getState();
    const inherit=!locating.length&&!data.photos.some(photo=>photo.coordinate);
    const {map:shared,fresh,restored}=workspace.enter(host.current,'memories',{inherit});
    entering.current=!fresh&&!restored;
    function connect(){
      if(!shared.getSource('memories'))addLayers(shared);
      setReady(shared);
    }
    if(workspace.provider.ready)connect();
    else shared.on('style.load',connect);
    return ()=>{
      shared.off('style.load',connect);
      setReady(null);
      workspace.leave('memories');
    };
  },[active,workspace]);
  const s=useMemories();
  const overview=s.view==='overview';
  const view=useMemo(()=>memoryView(s.data,s.albumId,s.onlyAlbum,s.filter,s.date,!overview),
    [s.data,s.albumId,s.onlyAlbum,s.filter,s.date,overview]);
  const locating=s.locating.length>0;
  const route=!overview&&!s.hideRoute&&!locating&&s.filter==='all'&&!s.date?view.album?.route:undefined;
  const target=route?.stops[s.focusStop??-1];
  useEffect(()=>{
    if(!map||!locating)return;
    const listener=map.on('click',e=>{
      useMemories.setState({temporary:{longitude:e.lngLat.lng,latitude:e.lngLat.lat,coordinateSystem:'WGS84'}});
    });
    return ()=>listener.unsubscribe();
  },[map,locating]);

  // Reframe only on navigation or an explicit request. Editing metadata should
  // leave a manually panned map in place.
  const viewKey=JSON.stringify([s.fitRevision,s.albumId,s.date,s.filter]);
  useEffect(()=>{
    if(!map||!s.loaded||workspace.memoryKey===viewKey)return;
    workspace.memoryKey=viewKey;
    const box=map.getContainer();
    const inherit=!route&&entering.current&&view.points.length>0&&view.points.every(p=>{
      const c=p.coordinate!,point=map.project([c.longitude,c.latitude]);
      return point.x>50&&point.y>50&&point.x<box.clientWidth-50&&point.y<box.clientHeight-50;
    });
    if(!inherit)fitPhotos(map,route?[...view.timeline,...route.stops]:view.timeline,entering.current?1100:overview?900:600);
    entering.current=false;
  },[map,s.loaded,workspace,viewKey]);

  useEffect(()=>{
    if(!map||!target)return;
    const {longitude,latitude}=target.coordinate;
    map.flyTo({center:[longitude,latitude],zoom:Math.max(13,map.getZoom()),duration:650});
  },[map,s.focusStop,!!target,s.albumId]);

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
  const lastFocused=useRef<string|null>(null);
  useEffect(()=>{
    if(!map)return;
    if(s.selectedId&&s.selectedId!==lastFocused.current)focus(s.selectedId);
    lastFocused.current=s.selectedId;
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
      {map&&route&&<PlanPins map={map} route={route}/>}
      {map&&<MemoryPins map={map} view={view} selectedId={s.selectedId} select={select} locating={locating} returning={overview && !s.date && s.filter==='all'}/>}
      {error&&<p className="memory-map-note">{error}</p>}
      {!view.album?.route&&!s.data.photos.length&&<div className="memory-map-empty">
        <Camera size={28}/><h3>导入照片，点亮地图</h3><p>自动识别拍摄位置，也可手动标点。</p>
      </div>}
      <details className="memory-legend">
        <summary>{view.album?<><i style={{background:view.album.color}}/>{view.album.name}</>:'相册图例 · '+s.data.albums.length}</summary>
        <button onClick={()=>chooseAlbum(null)} aria-pressed={!view.album}>全部旅行记忆</button>
        {s.data.albums.map(a=><button key={a.id} onClick={()=>chooseAlbum(a.id,true)} aria-pressed={a.id===s.albumId}>
          <i style={{background:a.color}}/>{a.name}
        </button>)}
        <small>叠放数字表示照片数量<br/>起 / 终 · 分段起点与终点<br/>实线 · 同日　虚线 · 跨日<br/>箭头指向下一处拍摄地</small>
      </details>
    </div>
    {!!view.timeline.length&&!locating&&<MemoryTimeline view={view} selectedId={s.selectedId} select={select}/>}
  </div>;
}

