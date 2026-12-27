import { Marker, Popup, type Map as LibreMap, type GeoJSONSource, type MapMouseEvent, type MapGeoJSONFeature } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import type { POIMapState, Place } from '@travelmap/shared-types';
import { POIBubble, clusterBubble } from '../components/POIBubble/POIBubble';
import { categories } from './places';
import { stopDay } from './trip-days';
import { destinationDisplays } from './destination-display';
import { HIT_PADDING, pickHit, type HitCandidate } from './poi-hit-test';
type POIFeatureProperties = {id:string;icon:string;order:number;emphasis:number};
const collection = (places: Place[], state: POIMapState, selected=false): FeatureCollection<Point,POIFeatureProperties> => ({
  type:'FeatureCollection',features:places.map(p=>({type:'Feature',id:p.id,geometry:{type:'Point',coordinates:[p.coordinate.longitude,p.coordinate.latitude]},properties:{id:p.id,icon:`poi-${p.id}-${selected?'selected':'normal'}`,order:state.stops.findIndex(s=>s.placeId===p.id)+1,emphasis:state.viewMode==='overview'||state.stops.some(s=>s.placeId===p.id&&stopDay(s)===state.dayId)?1:.45}})),
});
export function visiblePlaces(state: POIMapState) {
  return state.places.filter(p=>!state.stops.some(s=>s.placeId===p.id) && (state.category==='all'||p.category===state.category) && (!state.favoritesOnly||state.favorites.includes(p.id)));
}
export class POILayers {
  private state: POIMapState = {places:[],stops:[],selectedId:null,category:'all',favoritesOnly:false,favorites:[]};
  private imageVersions = new Map<string,string>();
  private sizes = new Map<string,{width:number;height:number}>();
  private sourceVersions = new Map<string,string>();
  private hover = new Popup({closeButton:false,closeOnClick:false,offset:22,className:'poi-hover'});
  private hoveredId: string | null = null;
  private disposed = false;
  private active = true;
  private dragMarker?:Marker;
  private dragging=false;
  setActive(active:boolean){
    if(this.active===active)return;
    this.active=active;
    this.syncDragMarker();
    if(!active){
      this.clearHover();
      this.map.getCanvas().style.cursor='';
    }
  }
  constructor(private map: LibreMap,private onSelect:(id:string)=>void,private relocate:(id:string,point:Place['coordinate'])=>void) {
    map.addSource('pois',{type:'geojson',data:collection([],this.state),cluster:true,clusterRadius:65,clusterMaxZoom:12});
    map.addSource('plan-pois',{type:'geojson',data:collection([],this.state)});
    map.addSource('selected-poi',{type:'geojson',data:collection([],this.state)});
    map.on('styleimagemissing', e=>{if(e.id.startsWith('cluster-')&&!map.hasImage(e.id)){const n=Number(e.id.slice(8));if(Number.isInteger(n)&&n>0)map.addImage(e.id,clusterBubble(n),{pixelRatio:2});}});
    map.addLayer({id:'poi-clusters',type:'symbol',source:'pois',filter:['has','point_count'],layout:{'icon-image':['concat','cluster-',['to-string',['get','point_count']]],'icon-allow-overlap':true}});
    map.addLayer({id:'poi-bubbles',type:'symbol',source:'pois',filter:['!', ['has','point_count']],layout:{'icon-image':['get','icon'],'icon-allow-overlap':false,'icon-padding':8}});
    map.addLayer({id:'poi-hovered',type:'symbol',source:'pois',filter:['==',['get','id'],''],layout:{'icon-image':['get','icon'],'icon-size':1.06,'icon-allow-overlap':true,'icon-ignore-placement':true}});
    map.addLayer({id:'plan-bubbles',type:'symbol',source:'plan-pois',layout:{'icon-image':['get','icon'],'icon-allow-overlap':false,'icon-padding':8},paint:{'icon-opacity':['get','emphasis']}});
    map.addLayer({id:'selected-bubble',type:'symbol',source:'selected-poi',layout:{'icon-image':['get','icon'],'icon-allow-overlap':true,'icon-ignore-placement':true}});
    map.on('mousemove',this.onMove);
    map.on('dblclick',this.onDoubleClick);
    map.getCanvas().addEventListener('mouseleave',this.clearHover);
  }
  update(state: POIMapState) {
    this.state=state;
    const codes=new Map(destinationDisplays(state.stops,state.places,state.dayId).map(s=>[s.id,s.displayCode]));
    const memberships=new Map<string,string[]>();
    (state.days??[{id:state.dayId??'day-1'}]).forEach((day,index)=>{for(const row of destinationDisplays(state.stops,state.places,day.id)){const list=memberships.get(row.id)??[];list.push(`D${index+1}:${row.displayCode}`);memberships.set(row.id,list);}});
    for(const [id,labels]of memberships)if(state.viewMode==='overview'||!codes.has(id))codes.set(id,labels.slice(0,2).join(' / ')+(labels.length>2?` +${labels.length-2}`:''));
    const today=new Set(state.stops.filter(s=>stopDay(s)===state.dayId).map(s=>s.placeId));
    const hotels=new Set(state.stops.filter(s=>s.role==='lodging'&&
      (state.viewMode==='overview'||!today.has(s.placeId)||stopDay(s)===state.dayId)).map(s=>s.placeId));
    for(const place of state.places) {
      const code=codes.get(place.id)??'',favorite=state.favorites.includes(place.id);
      const markerPlace=hotels.has(place.id)?{...place,name:'宿 · '+place.name}:place;
      const version=`${markerPlace.name}|${place.category}|${code}|${place.source}|${favorite}`;
      if(this.imageVersions.get(place.id)===version)continue;
      for(const selected of [false,true]) {
        const id=`poi-${place.id}-${selected?'selected':'normal'}`,image=POIBubble(markerPlace,code,selected,favorite);
        // Updating an image requires unchanged dimensions; a new S/C badge changes width.
        const size=this.sizes.get(place.id);
        if(this.map.hasImage(id)&&size?.width===image.width/2)this.map.updateImage(id,image);
        else {if(this.map.hasImage(id))this.map.removeImage(id);this.map.addImage(id,image,{pixelRatio:2});}
      }
      const image=POIBubble(markerPlace,code,false,favorite);
      this.sizes.set(place.id,{width:image.width/2,height:image.height/2});
      this.imageVersions.set(place.id,version);
    }
    const planned=state.places.filter(p=>state.stops.some(s=>s.placeId===p.id));
    const chosen=state.places.filter(p=>p.id===state.selectedId);
    this.updateSource('pois',visiblePlaces(state),state);
    this.updateSource('plan-pois',planned,state);
    this.updateSource('selected-poi',chosen,state,true);
    this.syncDragMarker();
    this.clearHover();
  }
  private clearDrag(){
    this.dragMarker?.remove();
    this.dragMarker=undefined;
    this.dragging=false;
    this.map.getContainer().classList.remove('moving-custom');
  }
  // Only the selected editable bubble gets a DOM hit area. Other POIs stay in WebGL.
  private syncDragMarker(){
    const {selectedId,draggableId,places,stops}=this.state;
    // A previous drop's address can arrive while the same marker is being dragged again.
    if(this.active&&this.dragging&&draggableId&&selectedId===draggableId&&
      this.dragMarker?.getElement().dataset.placeId===draggableId)return;
    this.clearDrag();
    if(!this.active||!draggableId||draggableId!==selectedId)return;
    const place=places.find(p=>p.id===draggableId&&p.source==='user');
    const size=this.sizes.get(draggableId);
    if(!place||!size)return;
    const el=document.createElement('div');
    el.className='custom-grab';
    el.dataset.placeId=place.id;
    el.style.width=size.width+'px';
    el.title=stops.filter(t=>t.placeId===place.id).length>1?'拖动定位 · 同步所有使用此地点的日期':'拖动调整位置';
    el.setAttribute('aria-label',el.title);
    const origin:[number,number]=[place.coordinate.longitude,place.coordinate.latitude];
    const marker=new Marker({element:el,draggable:true,clickTolerance:5}).setLngLat(origin).addTo(this.map);
    this.dragMarker=marker;
    marker.on('dragstart',()=>{
      this.clearHover();
      this.dragging=true;
      this.map.getContainer().classList.add('moving-custom');
    });
    marker.on('dragend',()=>{
      this.dragging=false;
      this.map.getContainer().classList.remove('moving-custom');
      const {lng,lat}=marker.getLngLat();
      if(Math.abs(lng)>180||Math.abs(lat)>85.051129){marker.setLngLat(origin);return;}
      this.relocate(place.id,{longitude:lng,latitude:lat,coordinateSystem:'WGS84'});
    });
  }
  private updateSource(id:string,places:Place[],state:POIMapState,selected=false){
    const data=collection(places,state,selected);
    const version=JSON.stringify([data,places.map(p=>this.imageVersions.get(p.id))]);
    // Selection alone must not re-tile every POI: that creates a brief empty
    // hit-test frame between successive clicks while worker data is updated.
    if(this.sourceVersions.get(id)===version)return;
    this.sourceVersions.set(id,version);
    (this.map.getSource(id) as GeoJSONSource).setData(data);
  }
  handleClick(e: MapMouseEvent): boolean {
    if(this.dragMarker&&e.originalEvent.target===this.dragMarker.getElement()){
      this.onSelect(this.state.draggableId!);
      return true;
    }
    const feature=this.hit(e.point);
    if(!feature)return false;
    if(feature.properties.cluster_id!==undefined && feature.geometry.type==='Point') {
      const source=this.map.getSource('pois') as GeoJSONSource, coordinates=feature.geometry.coordinates as [number,number];
      void source.getClusterExpansionZoom(Number(feature.properties.cluster_id)).then(zoom=>{if(!this.disposed&&this.active)this.map.easeTo({center:coordinates,zoom:Math.min(zoom+0.2,18),duration:550});}).catch(()=>{ /* A stale cluster can disappear when filters change. */ });
    } else if(feature.properties.id) this.onSelect(String(feature.properties.id));
    return true;
  }
  private onMove = (e: MapMouseEvent) => {
    if(!this.active||this.dragging||this.map.isMoving())return;
    const feature=this.hit(e.point);
    this.map.getCanvas().style.cursor=feature?'pointer':'';
    const id=feature?.properties.id as string|undefined;
    if(!id||id===this.state.selectedId){this.clearHover();return;}
    if(this.hoveredId===id)return;
    this.hoveredId=id;
    const place=this.state.places.find(p=>p.id===id);if(!place)return;
    const el=document.createElement('div');el.textContent=`${place.name} · ${categories[place.category].name} · 点击查看`;
    this.hover.setLngLat([place.coordinate.longitude,place.coordinate.latitude]).setDOMContent(el).addTo(this.map);
    this.map.setFilter('poi-hovered',['==',['get','id'],id]);
  };
  private onDoubleClick = (e:MapMouseEvent) => {if(this.active&&this.hit(e.point))e.preventDefault();};
  private hit(point:{x:number;y:number}) {
    // Query beyond the exact halo: SDK symbol bounds are tile-quantized and can
    // differ slightly from the geographic anchor at fractional zoom levels.
    // pickHit applies the exact CSS-pixel rectangle afterwards.
    const queryPadding=HIT_PADDING+8;
    const hits=this.map.queryRenderedFeatures([[point.x-queryPadding,point.y-queryPadding],[point.x+queryPadding,point.y+queryPadding]],{layers:['selected-bubble','plan-bubbles','poi-bubbles','poi-clusters']});
    const candidates=new Map<string,HitCandidate<MapGeoJSONFeature>>();
    for(const feature of hits){
      if(feature.geometry.type!=='Point')continue;
      const cluster=feature.properties.cluster_id!==undefined;
      const key=cluster?`cluster-${feature.properties.cluster_id}`:String(feature.properties.id);
      const selected=feature.layer.id==='selected-bubble';
      if(candidates.get(key)?.selected)continue;
      const size=cluster?{width:42,height:42}:this.sizes.get(key);if(!size)continue;
      candidates.set(key,{key,center:this.map.project(feature.geometry.coordinates as [number,number]),...size,selected,value:feature});
    }
    return pickHit(point,[...candidates.values()]);
  }
  private clearHover = () => {this.hoveredId=null;this.hover.remove();if(this.map.getLayer('poi-hovered'))this.map.setFilter('poi-hovered',['==',['get','id'],'']);};
  destroy(){this.disposed=true;this.clearDrag();this.hover.remove();this.map.off('mousemove',this.onMove);this.map.off('dblclick',this.onDoubleClick);this.map.getCanvas().removeEventListener('mouseleave',this.clearHover);}
}
