import {useEffect,useLayoutEffect,useMemo,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {Marker,type Map as GLMap,type GeoJSONSource} from 'maplibre-gl';
import {X} from 'lucide-react';
import type {Photo} from './model';
import {routesForPins,type MemoryView} from './memory-view';
import {MemoryDirections} from './MemoryDirections';
import {PhotoImage} from './PhotoImage';

type Group={key:string; center:[number,number]; photos:Photo[]};
// Only reuse groups for the exact same immutable photo view. This lets the
// last visible frames travel with the camera before MapLibre finishes flying.
const settledGroups=new WeakMap<MemoryView,Group[]>();
const sourceViews=new WeakMap<GeoJSONSource,MemoryView>();
type Props={map:GLMap;view:MemoryView;selectedId:string|null;select:(id:string)=>void;locating:boolean;returning?:boolean};

function pinPosition(group:Group,selectedId:string|null):[number,number]{
  const photo=group.photos.length===1?group.photos[0]:group.photos.find(p=>p.id===selectedId);
  return photo?[photo.coordinate!.longitude,photo.coordinate!.latitude]:group.center;
}

function PhotoPin({map,group,view,selectedId,open}:Pick<Props,'map'|'view'|'selectedId'>&{group:Group;open:()=>void}){
  const [element]=useState(()=>document.createElement('div'));
  const {photos}=group;
  const selected=photos.find(p=>p.id===selectedId);
  const cover=selected??photos[0];
  const active=view.active.has(photos[0].id);
  const dimmed=!active&&!selected;
  const stacked=photos.length>1;
  const focus=!!view.album&&active;
  const frames=[cover,...photos.slice(0,3).filter(p=>p!==cover)].slice(0,3);
  const tags=photos.flatMap(p=>view.endpoints.get(p.id)??[]);
  const start=tags.some(t=>t.kind==='起'),end=tags.some(t=>t.kind==='终');
  const dates=photos.flatMap(p=>view.dayLabels.get(p.id)??[]);
  const label=dates.find(d=>d.day===cover.capturedAt.slice(0,10))??dates[0];
  const description=tags.map(t=>[t.album,t.day,t.kind+'点'].filter(Boolean).join(' · ')).join(' / ');
  const [lng,lat]=pinPosition(group,selectedId);

  useLayoutEffect(()=>{
    const marker=new Marker({element}).setLngLat([lng,lat]).addTo(map);
    return ()=>{marker.remove();};
  },[element,map,lng,lat]);
  useLayoutEffect(()=>{
    element.classList.add('memory-marker');
    element.style.zIndex=selected?'5':dimmed?'1':focus?'3':'2';
  },[element,selected,dimmed,focus]);
  return createPortal(
    <button className={['memory-pin',stacked&&'stacked',focus&&'focused',selected&&'selected',dimmed&&'dimmed'].filter(Boolean).join(' ')}
      aria-label={stacked?photos.length+' 张照片':cover.title}
      aria-pressed={!!selected} data-longitude={lng} data-latitude={lat}
      style={{'--album-color':view.album?.color??'#257963'} as CSSProperties}
      title={[cover.title,stacked?photos.length+' 张照片':'',description].filter(Boolean).join('\n')}
      onClick={e=>{e.stopPropagation();open();}}>
      {frames.map((p,i)=><span key={p.id} className={'pin-frame frame-'+i}><PhotoImage id={p.id} alt=""/></span>)}
      {stacked&&<span className="pin-count">{photos.length}</span>}
      {tags.length>0&&<span className={'pin-endpoint '+(start&&end?'loop':start?'start':'end')} aria-label={description}>
        {start&&end?'起终':start?'起':'终'}
      </span>}
      {label&&<span className="memory-day-label">
        {view.album&&<span>Day {label.number}</span>}
        <time dateTime={label.day}>{label.day.slice(5).replace('-','/')}</time>
        {dates.length>1&&<span className="memory-day-more">+{dates.length-1}</span>}
      </span>}
    </button>,element);
}

export function MemoryPins({map,view,selectedId,select,locating,returning}:Props){
  const [snapshot,setSnapshot]=useState<{view:MemoryView;groups:Group[]}|null>(()=>{
    const groups=settledGroups.get(view);
    return groups?{view,groups}:null;
  });
  // Keep the previous album's geographic markers on screen during the zoom out.
  const keepPins=returning&&snapshot?.view.album&&view.points.length>0;
  const groups=snapshot&&(snapshot.view===view||keepPins)?snapshot.groups:null;
  const overlay=useMemo(()=>{
    if(!groups)return null;
    const centers=new Map<string,[number,number]>();
    for(const group of groups){
      if(group.photos.length<2)continue;
      const center=pinPosition(group,selectedId);
      for(const photo of group.photos)centers.set(photo.id,center);
    }
    return routesForPins(view,centers);
  },[view,groups,selectedId]);
  const [opened,setOpened]=useState<Group|null>(null);
  useEffect(()=>{
    setOpened(null);
    if(!returning||!view.points.length)setSnapshot(previous=>previous?.view===view?previous:null);
    const source=map.getSource('memories') as GeoJSONSource;
    const points=view.points;
    if(sourceViews.get(source)!==view){
      source.setData({type:'FeatureCollection',features:points.map((p,index)=>({
        type:'Feature',geometry:{type:'Point',coordinates:[p.coordinate!.longitude,p.coordinate!.latitude]},
        properties:{id:p.id,index}
      }))});
      sourceViews.set(source,view);
    }
    if(!points.length)return;
    let revision=0,last:string|undefined,frame=0;
    const leaves=new Map<number,Promise<Photo[]>>();
    async function refresh(){
      if(!map.isSourceLoaded('memories')||map.isMoving())return;
      const unique=new Map<string,{center:[number,number];cluster?:number;index:number}>();
      for(const f of map.queryRenderedFeatures({layers:['memory-points']})){
        if(f.geometry.type!=='Point')continue;
        const {cluster_id:cluster,id,index}=f.properties;
        if(cluster===undefined&&points[index]?.id!==id)continue;
        unique.set(cluster===undefined?id:'c'+cluster,{center:f.geometry.coordinates as [number,number],cluster,index});
      }
      const signature=[...unique.keys()].sort().join('|');
      if(signature===last)return;
      last=signature;
      const run=++revision;
      try {
        const result=await Promise.all([...unique].map(async ([key,{center,cluster,index}])=>{
          if(cluster===undefined)return {key,center,photos:[points[index]]};
          // Source order places current-album photos first, including mixed clusters.
          if(!leaves.has(cluster))leaves.set(cluster,source.getClusterLeaves(cluster,points.length,0).then(features=>
            features.map(f=>f.properties!.index as number).sort((a,b)=>a-b).map(i=>points[i]).filter(Boolean)
          ));
          return {key,center,photos:await leaves.get(cluster)!};
        }));
        if(run===revision){
          const groups=result.filter(g=>g.photos.length);
          settledGroups.set(view,groups);
          setSnapshot({view,groups});
        }
      } catch {
        // A zoom or a new import can retire a cluster before its leaves arrive.
        if(run===revision)last=undefined;
      }
    }
    function schedule(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>void refresh());
    }
    function changed(e:{sourceId?:string}){if(e.sourceId==='memories')schedule();}
    map.on('sourcedata',changed);
    map.on('moveend',schedule);
    map.on('idle',schedule);
    schedule();
    return ()=>{
      ++revision;
      cancelAnimationFrame(frame);
      map.off('sourcedata',changed);
      map.off('moveend',schedule);
      map.off('idle',schedule);
    };
  },[map,view,returning]);
  useEffect(()=>{setOpened(null);},[selectedId,locating]);
  return <>
    <MemoryDirections map={map} lines={overlay?.lines??[]}/>
    {!!overlay?.lines.length&&<span className="memory-map-caption">连线仅表示照片顺序，不代表实际行驶轨迹</span>}
    {overlay&&groups?.map(group=><PhotoPin key={group.key} group={group} map={map} view={overlay} selectedId={selectedId}
      open={()=>{if(!locating)group.photos.length===1?select(group.photos[0].id):setOpened(group);}}/>)}
    {opened&&!locating&&<section className="memory-cluster" aria-label="照片组">
      <header><strong>附近的照片 · {opened.photos.length}</strong>
        <button aria-label="关闭照片组" onClick={()=>setOpened(null)}><X size={16}/></button></header>
      {opened.photos.map(p=><button className="cluster-photo" key={p.id} aria-label={p.title}
        aria-pressed={p.id===selectedId} onClick={()=>{setOpened(null);select(p.id);}}>
        <PhotoImage id={p.id} alt=""/>
        <span><strong>{p.title}</strong><small>{p.capturedAt.replace('T',' ').slice(0,16)||'时间未知'}</small></span>
        {view.album&&view.active.has(p.id)&&<i style={{background:view.album.color}} title={view.album.name}/>}
      </button>)}
    </section>}
  </>;
}
