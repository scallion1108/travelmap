import {useEffect,useMemo,useRef,useState} from 'react';
import {Map as GLMap,LngLatBounds,MercatorCoordinate} from 'maplibre-gl';
import {baseMapStyle} from '../services/base-map-style';
import {ReplayTrail} from './ReplayTrail';
import type {Track} from './replay-track';
import type {Photo} from './model';
import {cameraMotion,distance,ease,type Shot} from './storyboard';

type Props={timeline:Photo[];track:Track;share:number;index:number;shots:Shot[];overview:'intro'|'end'|null};
export function ReplayMap({timeline,track,share,index,shots,overview}:Props){
  const host=useRef<HTMLDivElement>(null);
  const [map,setMap]=useState<GLMap|null>(null);
  const [failed,setFailed]=useState(false);
  const bounds=useMemo(()=>{
    const box=new LngLatBounds();
    for(const {coordinate:p} of timeline)if(p)box.extend([p.longitude,p.latitude]);
    return box;
  },[timeline]);
  const anchor=useMemo(()=>{
    for(let i=index;i>=0;i--)if(track.at[i]>=0)return shots[i].group;
    return -1;
  },[index,shots,track]);
  const previous=useRef(-1);
  const [arrived,setArrived]=useState(-1);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion=useMemo(()=>reduced||overview||index<0?{ms:0,power:2}:shots[index].motion,[reduced,overview,index,shots]);

  useEffect(()=>{
    let m:GLMap;
    try{
      m=new GLMap({container:host.current!,style:baseMapStyle(),interactive:false,renderWorldCopies:false,
        bounds,fitBoundsOptions:{padding:55,maxZoom:12},maxZoom:17});
    }catch{setFailed(true);return;}
    m.on('error',()=>setFailed(true));
    const resize=new ResizeObserver(()=>m.resize());
    resize.observe(host.current!);
    setMap(m);
    return ()=>{resize.disconnect();m.remove();};
  },[bounds]);

  useEffect(()=>{
    if(!map)return;
    const onArrival=()=>setArrived(anchor);
    function move(m:GLMap,resize:boolean){
      const w=host.current!.clientWidth,h=host.current!.clientHeight;
      if(!w||!h)return;
      m.off('moveend',onArrival);
      m.stop();
      const vertical=window.matchMedia('(max-width:720px)').matches;
      const padding={left:vertical?0:Math.round(w*share),top:vertical?Math.round(h*.58):0,right:0,bottom:0};
      const instant=reduced||resize;
      if(overview||anchor<0){
        setArrived(-1);
        const pad=overview?{left:0,right:0,top:0,bottom:0}:padding;
        // Fit the target viewport, independent of the padding still in effect during the transition.
        const a=MercatorCoordinate.fromLngLat(bounds.getNorthWest()),b=MercatorCoordinate.fromLngLat(bounds.getSouthEast());
        const center=new MercatorCoordinate((a.x+b.x)/2,(a.y+b.y)/2).toLngLat();
        const scale=Math.min(Math.max(1,w-pad.left-140)/(b.x-a.x),Math.max(1,h-pad.top-140)/(b.y-a.y));
        const zoom=Math.min(12,Math.log2(scale/512));
        m.easeTo({center,zoom,padding:pad,duration:instant||overview==='intro'?0:overview?2200:1200,easing:t=>ease(t,3)});
        previous.current=-1;
        return;
      }
      const dest=track.stops[track.at[anchor]].position;
      const from=previous.current>=0?track.stops[track.at[previous.current]].position:null;
      previous.current=anchor;
      const meters=from?distance(from,dest):0;
      const motion=from?cameraMotion(meters):{ms:1500,power:3};
      const resizeSplit=Math.abs((m.getPadding().left??0)-padding.left)>1;
      const duration=instant?0:Math.max(resizeSplit?1200:0,motion.ms);
      const center:[number,number]=[dest.longitude,dest.latitude];
      const easing=(t:number)=>ease(t,resizeSplit?3:motion.power);
      const room=Math.max(48,Math.min(w-padding.left,h-padding.top)*.39);
      const scale=40075017*Math.cos(dest.latitude*Math.PI/180)*room/(512*meters);
      const zoom=from&&!meters?m.getZoom():meters?Math.min(15,Math.max(8,Math.log2(scale))):11;
      const camera={center,zoom,padding,duration,easing};
      // Wait for the actual camera, including split changes and interrupted seeks.
      // A fixed percentage of flight time can reveal a pin while it is still moving.
      if(duration)setArrived(-1);
      m.once('moveend',onArrival);
      if(meters>=30000&&duration)m.flyTo({...camera,curve:1.8});
      else m.easeTo(camera);
      if(!m.isMoving()){m.off('moveend',onArrival);onArrival();}
    }
    move(map,false);
    const resize=()=>move(map,true);
    map.on('resize',resize);
    return ()=>{map.off('resize',resize);map.off('moveend',onArrival);map.stop();};
  },[map,anchor,overview,bounds,track,share,reduced]);
  return <div className="replay-map" aria-label="回放地图" data-anchor={anchor}
    data-legs={track.legs.filter(leg=>overview||leg.end<=index).length}>
    <div className="replay-canvas" ref={host}/>
    {map&&<ReplayTrail map={map} track={track} timeline={timeline} index={index} overview={overview} motion={motion}
      pendingFrom={arrived===anchor?-1:anchor}/>}
    {failed&&<small>部分底图未加载</small>}
  </div>;
}
