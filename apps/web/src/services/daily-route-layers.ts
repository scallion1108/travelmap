import {Marker,type Map,type GeoJSONSource} from 'maplibre-gl';
import type {FeatureCollection,LineString,Point} from 'geojson';
import type {RouteMapView,RouteMapEntry} from '@travelmap/shared-types';
export class DailyRouteLayers {
  private entries=new globalThis.Map<string,{entry:RouteMapEntry;markers:Marker[]}>();
  private view:RouteMapView={entries:[],selectedDayId:null};
  constructor(private map:Map){
    map.addSource('driving-route-anchor',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
    map.addLayer({id:'driving-route-halo',type:'line',source:'driving-route-anchor'},'poi-clusters');
  }
  update(view:RouteMapView){
    this.view=view;const map=this.map,before=map.getLayer('poi-clusters')?'poi-clusters':undefined;
    for(const [id,value] of this.entries)if(!view.entries.some(e=>e.dayId===id)){
      value.markers.forEach(m=>m.remove());for(const suffix of ['halo','line','nodes'])map.removeLayer(`day-route-${id}-${suffix}`);map.removeSource(`day-route-${id}`);map.removeSource(`day-route-${id}-nodes`);this.entries.delete(id);
    }
    let count=0;const styles:Record<string,unknown>={};
    for(const entry of view.entries){
      const id=`day-route-${entry.dayId}`,old=this.entries.get(entry.dayId);
      if(!old){
        map.addSource(id,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
        map.addSource(`${id}-nodes`,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
        map.addLayer({id:`${id}-halo`,type:'line',source:id,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff','line-width':8}},before);
        map.addLayer({id:`${id}-line`,type:'line',source:id,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':entry.color,'line-width':4}},before);
        map.addLayer({id:`${id}-nodes`,type:'circle',source:`${id}-nodes`,paint:{'circle-radius':['case',['==',['get','kind'],'node'],4,7],'circle-color':['match',['get','kind'],'start','#2b9467','end','#d8544d',entry.color],'circle-stroke-color':'#fff','circle-stroke-width':2}},before);
      }
      const markers=old?.markers??[],segments=entry.route?.segments.filter(s=>s.status==='ready'&&s.geometry.length>1)??[];count+=segments.length;
      if(!old||old.entry.route!==entry.route||old.entry.stale!==entry.stale){
        const data:FeatureCollection<LineString>={type:'FeatureCollection',features:segments.map(s=>({type:'Feature',properties:{dayId:entry.dayId},geometry:{type:'LineString',coordinates:s.geometry}}))};
        (map.getSource(id) as GeoJSONSource).setData(data);
        const nodes:FeatureCollection<Point>={type:'FeatureCollection',features:[]};
        for(const segment of segments)for(const point of [segment.geometry[0],segment.geometry.at(-1)!])nodes.features.push({type:'Feature',properties:{kind:'node'},geometry:{type:'Point',coordinates:point}});
        markers.forEach(m=>m.remove());markers.length=0;
        if(entry.route&&!entry.stale){
          const ends=[entry.route.segments[0]?.geometry[0],entry.route.segments.at(-1)?.geometry.at(-1)];
          ends.forEach((point,i)=>{if(!point)return;nodes.features.push({type:'Feature',properties:{kind:i===0?'start':'end'},geometry:{type:'Point',coordinates:point}});
            const el=document.createElement('span');el.className=`route-endpoint-tag ${i?'end':'start'}`;el.textContent=`${view.entries.length>1?`D${view.entries.findIndex(e=>e.dayId===entry.dayId)+1}`:''}${i?'终':'起'}`;el.style.width='auto';el.style.minWidth='24px';el.style.padding='0 3px';el.setAttribute('role','img');el.setAttribute('aria-label',`${view.entries.length>1?`第 ${view.entries.findIndex(e=>e.dayId===entry.dayId)+1} 天`:''}道路${i?'终点':'起点'}`);el.setAttribute('tabindex','-1');markers.push(new Marker({element:el,anchor:'top',offset:[0,18]}).setLngLat(point).addTo(map));
          });
        }
        (map.getSource(`${id}-nodes`) as GeoJSONSource).setData(nodes);
      }
      const selected=view.selectedDayId===entry.dayId,opacity=view.selectedDayId===null||selected?1:.4,width=selected?6:4;
      map.setPaintProperty(`${id}-line`,'line-width',width);map.setPaintProperty(`${id}-line`,'line-opacity',opacity);map.setPaintProperty(`${id}-line`,'line-color',entry.stale?'#87919b':entry.color);map.setPaintProperty(`${id}-line`,'line-dasharray',entry.stale?[2,2]:[1,0]);
      map.setPaintProperty(`${id}-halo`,'line-width',width+4);map.setPaintProperty(`${id}-halo`,'line-opacity',opacity*.85);map.setPaintProperty(`${id}-nodes`,'circle-opacity',opacity);map.setPaintProperty(`${id}-nodes`,'circle-stroke-opacity',opacity);
      markers.forEach((m,i)=>{const el=m.getElement();el.style.opacity=String(opacity);const dayIndex=view.entries.findIndex(e=>e.dayId===entry.dayId)+1,ending=el.classList.contains('end');el.textContent=`${view.entries.length>1?`D${dayIndex}`:''}${ending?'终':'起'}`;el.setAttribute('aria-label',`${view.entries.length>1?`第 ${dayIndex} 天`:''}道路${ending?'终点':'起点'}`);});this.entries.set(entry.dayId,{entry,markers});styles[entry.dayId]={color:entry.color,width,opacity,segments:segments.length,stale:entry.stale};
    }
    if(view.selectedDayId&&this.entries.has(view.selectedDayId))for(const suffix of ['halo','line','nodes'])map.moveLayer(`day-route-${view.selectedDayId}-${suffix}`,before);
    const current=view.entries.find(e=>e.dayId===view.selectedDayId),dataset=map.getContainer().dataset;
    dataset.routeStatus=current?(current.route?(current.stale?'stale':current.route.complete?'ready':'partial'):'empty'):count?'ready':'empty';dataset.routeSegmentCount=String(count);
    dataset.routeStyles=JSON.stringify(styles);dataset.routeSourceCount=String(this.entries.size);dataset.routeLayerCount=String(map.getStyle().layers.filter(l=>l.id.startsWith('day-route-')).length);dataset.routeView=view.selectedDayId??'overview';
  }
  fit(dayId:string|null,extra:[number,number][]=[]){
    const coordinates=this.view.entries.filter(e=>!dayId||e.dayId===dayId).flatMap(e=>e.route?.segments.filter(s=>s.status==='ready').flatMap(s=>s.geometry)??[]).concat(extra);if(!coordinates.length)return;
    let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;for(const [lng,lat]of coordinates){west=Math.min(west,lng);south=Math.min(south,lat);east=Math.max(east,lng);north=Math.max(north,lat);}
    const {clientWidth:width,clientHeight:height}=this.map.getContainer();
    this.map.fitBounds([[west,south],[east,north]],{
      padding:{top:Math.min(170,height*.24),bottom:Math.min(150,height*.22),
        left:Math.min(125,width*.23),right:Math.min(115,width*.22)},
      maxZoom:west===east&&south===north?12:15.5,duration:700
    });
  }
  destroy(){for(const value of this.entries.values())value.markers.forEach(m=>m.remove());this.entries.clear();}
}
