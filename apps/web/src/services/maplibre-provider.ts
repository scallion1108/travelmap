import {baseMapStyle} from './base-map-style';
import { DailyRouteLayers } from './daily-route-layers';
import {FlightLayers,flightOnDay,type FlightView} from './flight-layers';
import { Map, Marker, NavigationControl, ScaleControl, AttributionControl, type StyleSpecification, type GeoJSONSource } from 'maplibre-gl';
import type { MapProvider } from '@travelmap/map-core';
import type { Camera, Coordinate, MapTheme, POIMapState, DrivingRoute, RouteMapView } from '@travelmap/shared-types';
import type { FeatureCollection,LineString,Point } from 'geojson';
import { assertWgs84, regionCamera } from '@travelmap/geo-utils';
import { boundaryBounds, getRegionBoundaries } from './region-boundaries';
import { POILayers } from './poi-layers';
import {stopDay} from './trip-days';
import { MapPointPopup } from '../components/Map/MapPointPopup';

type HotelPreview={pick?:(point:Coordinate<'WGS84'>)=>void;focused:boolean};

export class MapLibreMapProvider implements MapProvider {
  private map?: Map;
  private planning=true;
  private hotelPreview?:HotelPreview;
  previewHotels(preview:HotelPreview){
    this.hotelPreview=preview;
    this.poiLayers?.setActive(false);
    return ()=>{
      if(this.hotelPreview!==preview)return;
      this.hotelPreview=undefined;
      this.poiLayers?.setActive(this.planning);
    };
  }
  get ready(){return this.styleReady;}
  get canvasMap(){return this.map;}
  setPlanning(active:boolean){
    this.planning=active;
    const map=this.map;
    if(!map)return;
    map.getContainer().dataset.mode=active?'plan':'memories';
    if(!this.styleReady)return;
    this.poiLayers?.setActive(active&&!this.hotelPreview);
    // Retain the sources and their worker caches while switching modules.
    for(const {id} of map.getStyle().layers){
      if(id==='basemap'||id==='background')continue;
      const show=id==='memory-points'?!active:active;
      if((map.getLayoutProperty(id,'visibility')!=='none')!==show)
        map.setLayoutProperty(id,'visibility',show?'visible':'none');
    }
  }
  private theme: MapTheme = 'light';
  private regionId: string | null = null;
  private styleReady = false;
  private poiLayers?: POILayers;
  private poiState?: POIMapState;
  private pointPopup?: MapPointPopup;
  private routeView:RouteMapView={entries:[],selectedDayId:null};
  private dailyLayers?:DailyRouteLayers;
  private flights?:FlightLayers;
  private flightView:FlightView={legs:[],selected:null,transfers:[]};
  private fitPending=false;
  private loadingTimer?: ReturnType<typeof setTimeout>;
  constructor(private events: {
    camera: (camera: Camera) => void;
    point: (point: Coordinate<'WGS84'>) => void;
    place: (id: string) => void;
    relocate:(id:string,point:Coordinate<'WGS84'>)=>void;
    status: (status: 'loading' | 'ready' | 'error', message?: string) => void;
  }) {}
  initializeMap(container: HTMLElement) {
    const camera = regionCamera('southwest');
    const style = baseMapStyle();
    const map = new Map({container, style, center:[camera.center.longitude,camera.center.latitude], zoom:camera.zoom, minZoom:0, maxZoom:18, attributionControl:false, renderWorldCopies:false, fadeDuration:150});
    this.map = map;
    map.getContainer().dataset.mode=this.planning?'plan':'memories';
    map.addControl(new NavigationControl({visualizePitch:true}), 'bottom-right');
    map.addControl(new ScaleControl({unit:'metric'}), 'bottom-left');
    map.addControl(new AttributionControl({compact:false}), 'bottom-right');
    map.on('style.load', () => {
      this.styleReady = true;
      this.setMapStyle(this.theme);
      if (this.regionId !== null) this.showRegionBoundary(this.regionId);
      this.poiLayers = new POILayers(map,this.events.place,this.events.relocate);
      if(this.poiState)this.poiLayers.update(this.poiState);
      this.dailyLayers=new DailyRouteLayers(map);this.dailyLayers.update(this.routeView);
      this.flights=new FlightLayers(map);this.flights.update(this.flightView);
      if(this.fitPending&&this.planning)this.fitRoutes(this.routeView.selectedDayId);
      this.setPlanning(this.planning);
    });
    let hadTileError = false;
    this.loadingTimer = setTimeout(() => this.events.status('error', '地图加载时间较长，请检查网络后重试。'), 20000);
    map.on('idle', () => { if (map.areTilesLoaded() && !hadTileError) { clearTimeout(this.loadingTimer); this.events.status('ready'); } });
    map.on('error', () => { hadTileError = true; clearTimeout(this.loadingTimer); this.events.status('error', '部分地图瓦片未能加载，请检查网络后重试。'); });
    map.on('moveend', () => {
      if(!this.planning)return;
      const c = map.getCenter();
      this.events.camera({center:{longitude:c.lng,latitude:c.lat,coordinateSystem:'WGS84'},zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()});
    });
    map.on('click', e => {
      if(!this.planning)return;
      const target=e.originalEvent.target;
      if(target instanceof Element && target.closest('.map-selection-popup,.place-detail,.map-legend'))return;
      const point={longitude:e.lngLat.lng,latitude:e.lngLat.lat,coordinateSystem:'WGS84' as const};
      if(this.hotelPreview){
        this.hotelPreview.pick?.(point);
        return;
      }
      if(!this.poiLayers?.handleClick(e))this.events.point(point);
    });
    this.events.status('loading');
  }
  flyTo(camera: Partial<Camera>) {
    if (camera.center) assertWgs84(camera.center);
    const offset: [number,number]=this.map && this.map.getContainer().clientWidth<600 ? [0,-120] : [-120,0];
    this.map?.flyTo({center: camera.center ? [camera.center.longitude,camera.center.latitude] : undefined, zoom:camera.zoom, bearing:camera.bearing, pitch:camera.pitch, offset, duration:700});
  }
  fitBounds(bounds: [[number, number], [number, number]]) { this.map?.fitBounds(bounds,{padding:60}); }
  updatePlaces(state: POIMapState) {this.poiState=state;this.poiLayers?.update(state);}
  setDailyRoutes(view:RouteMapView){this.routeView=view;this.dailyLayers?.update(view);}
  setDrivingRoute(route:DrivingRoute|null,stale:boolean){this.setDailyRoutes({entries:route?[{dayId:route.dayId,color:'#2874d6',route,stale}]:[],selectedDayId:route?.dayId??null});}
  setFlights(view:FlightView){this.flightView=view;this.flights?.update(view);}
  fitRoutes(dayId:string|null){
    // A delayed driving response must not move the map away from the hotel search.
    if(this.hotelPreview?.focused)return;
    this.fitPending=!this.dailyLayers;
    const arcs=this.flightView.legs.filter(leg=>flightOnDay(leg,dayId)).flatMap(leg=>leg.geometry);
    const roads=this.flightView.transfers.filter(t=>!dayId||t.dayId===dayId).flatMap(t=>t.geometry);
    // Single stops and unavailable road segments still have real coordinates.
    const ids=new Set(this.poiState?.stops.filter(s=>!dayId||stopDay(s)===dayId).map(s=>s.placeId));
    const points=this.poiState?.places.filter(p=>ids.has(p.id))
      .map(({coordinate:c}):[number,number]=>[c.longitude,c.latitude])??[];
    this.dailyLayers?.fit(dayId,arcs.concat(roads,points));
  }
  fitRoute(){this.fitRoutes(this.routeView.selectedDayId);}
  setPointPopup(point:Coordinate<'WGS84'>|null,content:HTMLElement,mode:'selection'|'custom'){
    if(!point){this.pointPopup?.destroy();this.pointPopup=undefined;return;}
    assertWgs84(point);if(!this.map)return;
    this.pointPopup??=new MapPointPopup(this.map,point,content);
    this.pointPopup.update(point,mode);
  }
  showRegionBoundary(regionId: string) {
    this.regionId = regionId;
    const map = this.map;
    if (!map || !this.styleReady) return;
    this.events.status('loading');
    const data = getRegionBoundaries(regionId);
    const source = map.getSource('region-boundary') as GeoJSONSource | undefined;
    if (source) source.setData(data);
    else {
      map.addSource('region-boundary', {type:'geojson', data,
        attribution:'<a href="https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM1/" target="_blank" rel="noopener noreferrer">边界：geoBoundaries / Wikimedia · 2019</a>'});
      const before=map.getLayer('driving-route-halo')?'driving-route-halo':map.getLayer('poi-clusters')?'poi-clusters':undefined;
      map.addLayer({id:'region-fill',type:'fill',source:'region-boundary',paint:{'fill-color':'#357ce5','fill-opacity':0.075}},before);
      map.addLayer({id:'region-outline-halo',type:'line',source:'region-boundary',paint:{'line-color':'#ffffff','line-width':5,'line-opacity':0.8}},before);
      map.addLayer({id:'region-outline',type:'line',source:'region-boundary',paint:{'line-color':'#2874d6','line-width':2.3,'line-opacity':0.95}},before);
    }
    const bounds = boundaryBounds(data);
    if (bounds&&this.planning) {
      const narrow = map.getContainer().clientWidth < 600;
      map.fitBounds(bounds, {padding:{top:150,bottom:narrow ? 170 : 140,left:narrow ? 40 : 65,right:narrow ? 65 : 80},maxZoom:8,bearing:0,pitch:0,duration:700});
    }
  }
  setMapStyle(theme: MapTheme) {
    this.theme = theme;
    if (!this.map?.getLayer('basemap')) return;
    this.map.setPaintProperty('basemap','raster-saturation',theme === 'light' ? -0.65 : 0);
    this.map.setPaintProperty('basemap','raster-contrast',theme === 'light' ? -0.08 : 0);
  }
  resize() { this.map?.resize(); }
  destroy() { clearTimeout(this.loadingTimer);this.flights?.destroy();this.flights=undefined;this.dailyLayers?.destroy();this.dailyLayers=undefined;this.pointPopup?.destroy();this.pointPopup=undefined; this.poiLayers?.destroy();this.poiLayers=undefined;this.map?.remove(); this.map = undefined; this.styleReady = false; }
}
