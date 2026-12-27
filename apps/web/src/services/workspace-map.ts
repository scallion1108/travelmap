import {createContext,useContext} from 'react';
import {LngLat,type Map as GLMap} from 'maplibre-gl';
import {regionCamera} from '@travelmap/geo-utils';
import {useMapStore} from '../stores/map-store';
import {usePlacesStore} from '../stores/places-store';
import {MapLibreMapProvider} from './maplibre-provider';

type Mode='plan'|'memories';
type Viewport={center:[number,number];zoom:number;bearing:number;pitch:number};

function viewport(map:GLMap):Viewport {
  const {lng,lat}=map.getCenter();
  return {center:[lng,lat],zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()};
}

function restore(map:GLMap,target:Viewport){
  const distance=map.getCenter().distanceTo(LngLat.convert(target.center));
  const zoom=Math.abs(map.getZoom()-target.zoom);
  if(distance<1&&zoom<0.001&&map.getPitch()===target.pitch&&map.getBearing()===target.bearing)return;
  // flyTo pulls back over long distances. Nearby adjustments only need a short ease.
  const point=map.project(target.center);
  const screens=Math.hypot(point.x-map.getContainer().clientWidth/2,point.y-map.getContainer().clientHeight/2)
    /Math.max(1,map.getContainer().clientWidth);
  if(screens<.7&&zoom<2)map.easeTo({...target,duration:420});
  else map.flyTo({...target,duration:Math.min(1500,800+Math.log2(1+screens)*100+zoom*45)});
}

// React owns the two layout slots. MapLibre owns a single movable container,
// including its canvas, controls, workers and cached tiles.
export class WorkspaceMap {
  private element=document.createElement('div');
  private positions:Partial<Record<Mode,Viewport>>={};
  private current?:Mode;
  private observer?:ResizeObserver;
  private restoring=false;
  private retry=0;
  memoryKey?:string;
  readonly provider=new MapLibreMapProvider({
    camera:useMapStore.getState().setCamera,
    point:point=>usePlacesStore.getState().beginSelection(point),
    place:id=>usePlacesStore.getState().toggleFromMap(id),
    relocate:(id,point)=>usePlacesStore.getState().relocateCustom(id,point),
    status:useMapStore.getState().setStatus,
  });

  enter(host:HTMLElement,mode:Mode,{retry=this.retry,inherit=false}={}){
    const el=this.element;
    const planning=mode==='plan';
    const reset=retry!==this.retry;
    this.retry=retry;
    if(reset){
      this.provider.destroy();
      delete this.positions.plan;
    }
    el.classList.add('workspace-canvas');
    if(planning)el.dataset.testid='map-canvas';
    else delete el.dataset.testid;
    host.appendChild(el);
    const fresh=!this.provider.canvasMap;
    this.current=mode;
    if(fresh){
      this.provider.setPlanning(planning);
      this.provider.initializeMap(el);
      this.provider.setMapStyle(useMapStore.getState().theme);
    }
    const map=this.provider.canvasMap!;
    map.stop();
    this.provider.setPlanning(planning);
    map.resize();
    this.observer=new ResizeObserver(()=>map.resize());
    this.observer.observe(host);
    let target=inherit?undefined:this.positions[mode];
    if(!fresh&&planning&&!target){
      const {center,zoom}=regionCamera('southwest');
      target={center:[center.longitude,center.latitude],zoom,bearing:0,pitch:0};
    }
    if(target){
      restore(map,target);
      if(map.isMoving()){
        this.restoring=true;
        map.once('moveend',()=>{this.restoring=false;});
      }
    }
    return {map,fresh,restored:!!target};
  }

  leave(mode:Mode){
    if(this.current!==mode)return;
    this.observer?.disconnect();
    const map=this.provider.canvasMap;
    if(map){
      // Rapid back-and-forth clicks must not replace a saved view with an
      // intermediate frame from an unfinished return flight.
      if(!this.restoring)this.positions[mode]=viewport(map);
      map.stop();
    }
    this.current=undefined;
    this.element.remove();
  }

  destroy(){
    this.observer?.disconnect();
    this.provider.destroy();
    this.positions={};
    this.memoryKey=undefined;
    this.restoring=false;
  }
}

export const MapContext=createContext<WorkspaceMap|null>(null);
export function useWorkspaceMap(){
  const map=useContext(MapContext);
  if(!map)throw new Error('缺少共享地图');
  return map;
}
