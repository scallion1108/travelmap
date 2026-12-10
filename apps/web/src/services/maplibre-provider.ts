import { DailyRouteLayers } from './daily-route-layers';
import { Map, Marker, NavigationControl, ScaleControl, AttributionControl, type StyleSpecification, type GeoJSONSource } from 'maplibre-gl';
import type { MapProvider } from '@travelmap/map-core';
import type { Camera, Coordinate, MapTheme, POIMapState, DrivingRoute, RouteMapView } from '@travelmap/shared-types';
import type { FeatureCollection,LineString,Point } from 'geojson';
import { assertWgs84, regionCamera } from '@travelmap/geo-utils';
import { boundaryBounds, getRegionBoundaries } from './region-boundaries';
import { POILayers } from './poi-layers';
import { TemporarySelectionMarker } from '../components/Map/TemporarySelectionMarker';

export class MapLibreMapProvider implements MapProvider {
  private map?: Map;
  private theme: MapTheme = 'light';
  private regionId: string | null = null;
  private styleReady = false;
  private poiLayers?: POILayers;
  private poiState?: POIMapState;
  private temporaryMarker?: TemporarySelectionMarker;
  private routeView:RouteMapView={entries:[],selectedDayId:null};
  private dailyLayers?:DailyRouteLayers;
  private loadingTimer?: ReturnType<typeof setTimeout>;
  constructor(private events: {
    camera: (camera: Camera) => void;
    point: (point: Coordinate<'WGS84'>) => void;
    place: (id: string) => void;
    status: (status: 'loading' | 'ready' | 'error', message?: string) => void;
  }) {}
  initializeMap(container: HTMLElement) {
    const camera = regionCamera('southwest');
    const customAttribution = import.meta.env.VITE_MAP_ATTRIBUTION as string | undefined;
    // Attribution environment value is plain text, never arbitrary HTML.
    const escaped = customAttribution?.replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]!));
    const style: StyleSpecification = {
      version: 8, sources: { basemap: { type: 'raster', tiles: [import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
        attribution: `${escaped && escaped !== '© OpenStreetMap contributors' ? escaped + ' · ' : ''}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>` } },
      layers: [{id:'background', type:'background', paint:{'background-color':'#eaf0e9'}}, {id:'basemap', type:'raster', source:'basemap', paint:{'raster-saturation':-0.65, 'raster-contrast':-0.08}}],
    };
    const map = new Map({container, style, center:[camera.center.longitude,camera.center.latitude], zoom:camera.zoom, minZoom:2, maxZoom:18, attributionControl:false, renderWorldCopies:false, fadeDuration:150});
    this.map = map;
    map.addControl(new NavigationControl({visualizePitch:true}), 'bottom-right');
    map.addControl(new ScaleControl({unit:'metric'}), 'bottom-left');
    map.addControl(new AttributionControl({compact:false}), 'bottom-right');
    map.on('style.load', () => {
      this.styleReady = true;
      this.setMapStyle(this.theme);
      if (this.regionId !== null) this.showRegionBoundary(this.regionId);
      this.poiLayers = new POILayers(map,this.events.place);
      if(this.poiState)this.poiLayers.update(this.poiState);
      this.dailyLayers=new DailyRouteLayers(map);this.dailyLayers.update(this.routeView);
    });
    let hadTileError = false;
    this.loadingTimer = setTimeout(() => this.events.status('error', '地图加载时间较长，请检查网络后重试。'), 20000);
    map.on('idle', () => { if (map.areTilesLoaded() && !hadTileError) { clearTimeout(this.loadingTimer); this.events.status('ready'); } });
    map.on('error', () => { hadTileError = true; clearTimeout(this.loadingTimer); this.events.status('error', '部分地图瓦片未能加载，请检查网络后重试。'); });
    map.on('moveend', () => {
      const c = map.getCenter();
      this.events.camera({center:{longitude:c.lng,latitude:c.lat,coordinateSystem:'WGS84'},zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()});
    });
    map.on('click', e => {
      const target=e.originalEvent.target;
      if(target instanceof Element && target.closest('.map-selection-popup,.place-detail,.map-legend'))return;
      if(!this.poiLayers?.handleClick(e))this.events.point({longitude:e.lngLat.lng,latitude:e.lngLat.lat,coordinateSystem:'WGS84'});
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
  fitRoutes(dayId:string|null){this.dailyLayers?.fit(dayId);}
  fitRoute(){this.fitRoutes(this.routeView.selectedDayId);}
  setTemporarySelection(point:Coordinate<'WGS84'>|null,content:HTMLElement){
    if(!point){this.temporaryMarker?.destroy();this.temporaryMarker=undefined;return;}
    assertWgs84(point);if(!this.map)return;
    if(this.temporaryMarker)this.temporaryMarker.update(point);else this.temporaryMarker=new TemporarySelectionMarker(this.map,point,content);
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
    if (bounds) {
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
  destroy() { clearTimeout(this.loadingTimer);this.dailyLayers?.destroy();this.dailyLayers=undefined;this.temporaryMarker?.destroy();this.temporaryMarker=undefined; this.poiLayers?.destroy();this.poiLayers=undefined;this.map?.remove(); this.map = undefined; this.styleReady = false; }
}
