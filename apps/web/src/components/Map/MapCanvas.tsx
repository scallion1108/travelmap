import {useFavoritesStore} from '../../stores/favorites-store';
import { tripPlaces } from '../../services/trip-catalog';
import { useEffect, useRef, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MapProvider } from '@travelmap/map-core';
import { MapLibreMapProvider } from '../../services/maplibre-provider';
import { useMapStore } from '../../stores/map-store';
import { usePlacesStore } from '../../stores/places-store';
import { seedPlaces } from '../../services/places';
import { MapSelectionPopup } from '../PlaceDetail/MapSelectionPopup';
import { useRouteStore } from '../../stores/route-store';
import { destinationDisplays } from '../../services/destination-display';
import { dayColor } from '../../services/trip-days';
import { routeInputKey } from '../../../../../packages/geo-utils/src/route-plan';
export function MapCanvas({retry}: {retry: number}) {
  const element = useRef<HTMLDivElement>(null);
  const [popupRoot]=useState(()=>document.createElement('div'));
  const provider = useRef<MapProvider | null>(null);
  const pendingFit=useRef(false);
  const region = useMapStore(s => s.region);
  const regionRevision = useMapStore(s => s.regionRevision);
  const theme = useMapStore(s => s.theme);
  const p = usePlacesStore();
  const favoriteTab=useFavoritesStore(s=>s.activeTab);
  const placePreview=(p.tab==='favorites'||p.tab==='routes')&&favoriteTab==='places';
  const routing=useRouteStore();
  const places=useMemo(()=>tripPlaces(p),[p.customPlaces,p.onlinePlaces,p.snapshotPlaces,p.favorites]);
  const poiState=useMemo(()=>({places,stops:placePreview?[]:p.stops,days:p.days,viewMode:p.routeViewMode,dayId:p.activeDayId,selectedId:p.selectedId,category:placePreview?'all' as const:p.category,favoritesOnly:placePreview,favorites:p.favorites}),[placePreview,places,p.stops,p.days,p.routeViewMode,p.activeDayId,p.selectedId,p.category,p.tab,p.favorites]);
  useEffect(()=>{if(!placePreview)return;const points=places.filter(place=>p.favorites.includes(place.id)).map(place=>place.coordinate);if(!points.length)return;provider.current?.fitBounds([[Math.min(...points.map(p=>p.longitude))-.01,Math.min(...points.map(p=>p.latitude))-.01],[Math.max(...points.map(p=>p.longitude))+.01,Math.max(...points.map(p=>p.latitude))+.01]]);},[placePreview,p.favorites]);
  const dayInputs=p.days.map(day=>({dayId:day.id,points:destinationDisplays(p.stops,places,day.id).map(d=>({id:d.id,name:d.place.name,coordinate:d.place.coordinate}))}));
  const routeKey=JSON.stringify([routing.hydrationRevision,p.tripId,p.activeDayId,dayInputs.map(d=>[d.dayId,routeInputKey(d.points,routing.strategy)])]);
  useEffect(()=>useRouteStore.getState().syncTrip(p.tripId,dayInputs,p.activeDayId),[routeKey]);
  const selectedDayId=p.routeViewMode==='overview'?null:p.activeDayId;
  const routeView=useMemo(()=>({selectedDayId,entries:p.days.map((day,i)=>({dayId:day.id,color:dayColor(day,i),route:routing.dailyRoutes[day.id]?.route??null,stale:routing.dailyRoutes[day.id]?.status!=='ready'}))}),[p.days,selectedDayId,routing.dailyRoutes]);
  useEffect(() => {
    if (!element.current) return;
    const state = useMapStore.getState();
    const instance = new MapLibreMapProvider({camera:state.setCamera,point:point=>usePlacesStore.getState().beginSelection(point),place:id=>usePlacesStore.getState().toggleFromMap(id),status:state.setStatus});
    provider.current = instance;
    try {
      instance.initializeMap(element.current);
      instance.setMapStyle(useMapStore.getState().theme);
      // The initial camera region is not an explicit user selection.
      if (state.regionRevision > 0) instance.showRegionBoundary(state.region);
      const saved=usePlacesStore.getState();
      instance.updatePlaces({places:tripPlaces(saved),stops:saved.stops,days:saved.days,viewMode:saved.routeViewMode,dayId:saved.activeDayId,selectedId:saved.selectedId,category:saved.category,favoritesOnly:saved.tab==='favorites',favorites:saved.favorites});
      instance.setTemporarySelection(saved.temporarySelection?.coordinate??null,popupRoot);
      instance.setDailyRoutes(routeView);
    } catch { state.setStatus('error','无法初始化地图。请启用浏览器硬件加速并检查 WebGL 支持。'); }
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element.current);
    return () => { observer.disconnect(); instance.destroy(); provider.current = null; };
  }, [retry]);
  useEffect(() => {
    if (regionRevision > 0) provider.current?.showRegionBoundary(region);
  }, [region, regionRevision]);
  useEffect(() => provider.current?.setMapStyle(theme), [theme]);
  useEffect(()=>provider.current?.updatePlaces(poiState),[poiState]);
  useEffect(()=>{const place=places.find(x=>x.id===p.focusId);if(place)provider.current?.flyTo({center:place.coordinate,zoom:10.5,bearing:0,pitch:0});},[p.focusId,p.focusRevision]);
  useEffect(()=>provider.current?.setTemporarySelection(p.temporarySelection?.coordinate??null,popupRoot),[p.temporarySelection,popupRoot]);
  useEffect(()=>provider.current?.setDailyRoutes(routeView),[routeView]);
  useEffect(()=>{if(p.viewRevision>0)pendingFit.current=true;},[p.viewRevision,p.tripId]);
  useEffect(()=>{
    if(!pendingFit.current)return;
    const days=Object.entries(routing.dailyRoutes).filter(([id])=>!selectedDayId||id===selectedDayId);
    if(!days.length||days.some(([,day])=>day.status==='loading'))return;
    provider.current?.fitRoutes(selectedDayId);pendingFit.current=false;
  },[routeView,p.viewRevision]);
  useEffect(()=>{if(routing.focusRevision>0)provider.current?.fitRoutes(selectedDayId);},[routing.focusRevision]);
  return <><div className="map-canvas" ref={element} onPointerDown={()=>{pendingFit.current=false;}} onWheel={()=>{pendingFit.current=false;}} aria-label="川滇藏交互式地图" data-testid="map-canvas"/>{p.temporarySelection&&createPortal(<MapSelectionPopup key={`${p.temporarySelection.coordinate.longitude},${p.temporarySelection.coordinate.latitude}`} point={p.temporarySelection.coordinate}/>,popupRoot)}</>;
}
