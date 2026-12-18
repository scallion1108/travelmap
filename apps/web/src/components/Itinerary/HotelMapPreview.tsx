import {useEffect,useLayoutEffect,useRef} from 'react';
import {Marker,LngLatBounds} from 'maplibre-gl';
import type {Place} from '@travelmap/shared-types';
import {useWorkspaceMap} from '../../services/workspace-map';

type Location=Pick<Place,'coordinate'|'name'>;
export function HotelMapPreview({items,selected,revision,choose,stops,origin,pick}:{
  items:Place[];selected?:Place;revision:number;choose:(place:Place)=>void;
  stops:Location[];origin?:Location;pick?:(point:Place['coordinate'])=>void;
}){
  const {provider}=useWorkspaceMap();
  const map=provider.canvasMap;
  const onPick=useRef(choose);
  onPick.current=choose;
  const focused=!!(origin||selected&&revision>0||items.length||pick);
  useLayoutEffect(()=>provider.previewHotels({pick,focused}),[provider,pick,focused]);
  useEffect(()=>{
    if(!map||!pick)return;
    const container=map.getContainer();
    container.classList.add('hotel-picking');
    return ()=>container.classList.remove('hotel-picking');
  },[map,pick]);
  useEffect(()=>{
    if(!map||!origin)return;
    const el=document.createElement('span');
    el.className='hotel-search-center';
    el.setAttribute('role','img');
    el.setAttribute('aria-label','住宿搜索中心 · '+origin.name);
    const {longitude,latitude}=origin.coordinate;
    const marker=new Marker({element:el}).setLngLat([longitude,latitude]).addTo(map);
    return ()=>{marker.remove();};
  },[map,origin]);
  useEffect(()=>{
    if(!map)return;
    const hotels=selected&&!items.some(v=>v.id===selected.id)?[...items,selected]:items;
    const markers=hotels.map((v,i)=>{
      const active=v.id===selected?.id;
      const el=document.createElement('button');
      el.type='button';
      el.className='hotel-map-pin';
      el.setAttribute('aria-label','在地图上选择 '+v.name);
      el.setAttribute('aria-pressed',String(active));
      el.title=v.name;
      el.textContent=active?v.name:String(i+1);
      el.addEventListener('click',e=>{
        e.stopPropagation();
        onPick.current(v);
        document.querySelector('.hotel-results button:nth-child('+(i+1)+')')?.scrollIntoView({block:'nearest'});
      });
      return new Marker({element:el,anchor:'bottom'}).setLngLat([v.coordinate.longitude,v.coordinate.latitude]).addTo(map);
    });
    return ()=>markers.forEach(m=>m.remove());
  },[items,selected,map]);
  useEffect(()=>{
    if(!map||map.getContainer().dataset.mode!=='plan')return;
    const points=origin?[origin,...items]:items.length?items:stops;
    if(!points.length)return;
    const bounds=new LngLatBounds();
    points.forEach(({coordinate:c})=>bounds.extend([c.longitude,c.latitude]));
    const pad=Math.min(90,map.getContainer().clientHeight*.22,map.getContainer().clientWidth*.22);
    map.fitBounds(bounds,{padding:pad,maxZoom:15,duration:550});
  },[items,map,origin,stops]);
  useEffect(()=>{
    // Opening a booked day should show its itinerary. Zoom in only on explicit hotel selection.
    if(!map||!selected||!revision||map.getContainer().dataset.mode!=='plan')return;
    const {longitude,latitude}=selected.coordinate;
    map.easeTo({center:[longitude,latitude],zoom:15.2,duration:600,offset:[0,20]});
  },[selected,revision,map]);
  return null;
}
