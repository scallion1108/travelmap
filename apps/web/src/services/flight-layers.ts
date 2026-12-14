import {Marker,type Map as GLMap,type GeoJSONSource} from 'maplibre-gl';
import type {FeatureCollection,LineString} from 'geojson';
import type {Airport,Position,FlightLeg} from './flight-plan';

export type FlightView={
  legs:FlightLeg[];selected:string|null;
  transfers:{dayId:string;geometry:Position[]}[];
};
export function flightOnDay(leg:FlightLeg,day:string|null){
  return !day||leg.departureDay===day||leg.arrivalDay===day||(!leg.departureDay&&!leg.arrivalDay);
}
type PortTime={date:string;time:string;action:'起飞'|'到达';overnight:boolean;number:string};
function renderPort(el:HTMLElement,airport:Airport,times:PortTime[]){
  times.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  const label=[airport.name,...times.map(t=>[t.number,t.date,t.time,t.overnight?'次日到达':t.action].join(' '))].join('，');
  if(el.getAttribute('aria-label')===label)return;
  el.setAttribute('aria-label',label);
  el.dataset.active=String(times.length>0);
  const card=document.createElement('span');
  card.className='flight-port-card';
  const code=document.createElement('span');
  code.className='flight-port-code';
  code.textContent='✈ '+airport.code.toUpperCase();
  card.append(code);
  const multipleDates=times.some(t=>t.date!==times[0].date);
  const dateLabel=(date:string)=>{
    const node=document.createElement('span');
    node.className='flight-port-date';
    node.textContent=date.slice(5).replace('-','/');
    return node;
  };
  if(times.length&&!multipleDates)code.append(dateLabel(times[0].date));
  for(const t of times){
    const row=document.createElement('span'),time=document.createElement('time');
    row.className='flight-port-time';
    if(multipleDates)row.append(dateLabel(t.date));
    time.dateTime=t.date+'T'+t.time;
    time.textContent=t.time;
    row.append(t.action+' ',time);
    if(t.overnight){
      const next=document.createElement('small');
      next.textContent='次日';
      row.append(next);
    }
    card.append(row);
  }
  el.replaceChildren(card);
}
export class FlightLayers{
  private markers=new Map<string,Marker>();
  constructor(private map:GLMap){
    map.on('moveend',this.positionCards);
    map.on('idle',this.positionCards);
  }
  // Keep the dot on the airport, moving only the label near edges or adjacent airports.
  private positionCards=()=>{
    if(!this.markers.size||this.map.getContainer().dataset.mode==='memories')return;
    const {clientWidth:w,clientHeight:h}=this.map.getContainer();
    const placed:{x:number;y:number;right:number;bottom:number}[]=[];
    for(const marker of this.markers.values()){
      const card=marker.getElement().firstElementChild as HTMLElement;
      const {x,y}=this.map.project(marker.getLngLat());
      const width=card.offsetWidth,height=card.offsetHeight;
      const left=x<0||x>w?x-width/2:Math.max(6,Math.min(x-width/2,w-width-6));
      const above=y-height-9,below=y+9;
      const blocked=(top:number)=>placed.some(r=>r.right>left&&r.x<left+width&&r.bottom>top&&r.y<top+height)
        ||this.map.queryRenderedFeatures([[left,top],[left+width,top+height]],{layers:['plan-bubbles','selected-bubble']}).length>0;
      const candidates=[above,below,below+20,above-20].filter(t=>t>=90&&t+height<h-10);
      const top=x<0||x>w||y<0||y>h?above:
        candidates.find(t=>!blocked(t))??candidates[0]??(above<0?below:above);
      card.style.transform='translate('+Math.round(left-x)+'px,'+Math.round(top-y)+'px)';
      placed.push({x:left,y:top,right:left+width,bottom:top+height});
    }
  };
  update(view:FlightView){
    const map=this.map,source='plan-flights',data:FeatureCollection<LineString>={type:'FeatureCollection',features:[]};
    const ports=new Map<string,{airport:Airport;times:PortTime[]}>();
    const add=(geometry:Position[],plane:boolean,active:boolean)=>{
      if(geometry.length<2)return;
      data.features.push({type:'Feature',properties:{plane,active},geometry:{type:'LineString',coordinates:geometry}});
    };
    for(const leg of view.legs){
      const active=flightOnDay(leg,view.selected);
      add(leg.geometry,true,active);
      const {row}=leg;
      for(const side of ['from','to'] as const){
        const port=leg[side];
        if(!port)continue;
        if(!ports.has(port.code))ports.set(port.code,{airport:port,times:[]});
        const departure=side==='from';
        if(active)ports.get(port.code)!.times.push({
          action:departure?'起飞':'到达',number:row.number,overnight:!departure&&row.overnight,
          date:departure?row.date:leg.arrivalDate,time:departure?row.depart:row.arrive
        });
      }
    }
    for(const link of view.transfers)add(link.geometry,false,!view.selected||link.dayId===view.selected);
    data.features.sort((a,b)=>Number(a.properties?.active)-Number(b.properties?.active));
    if(!map.getSource(source)&&data.features.length){
      map.addSource(source,{type:'geojson',data});
      const before='driving-route-halo';
      for(const plane of [true,false]){
        const id=plane?'plan-airways':'plan-transfers';
        map.addLayer({id,source,type:'line',filter:['==',['get','plane'],plane],
          layout:{'line-join':'round','line-cap':'round'},paint:{
            'line-color':plane?'#7350ba':'#057c74','line-width':plane?3.5:4.5,
            'line-opacity':['case',['get','active'],.96,.26],
            'line-dasharray':plane?[2.2,2.1]:[1,.65]}},before);
      }
    }else (map.getSource(source) as GeoJSONSource|undefined)?.setData(data);
    for(const [key,m] of this.markers)if(!ports.has(key)){m.remove();this.markers.delete(key);}
    for(const [key,{airport,times}] of ports){
      if(!this.markers.has(key)){
        const el=document.createElement('span');
        el.className='flight-port';
        el.setAttribute('role','img');
        this.markers.set(key,new Marker({element:el}).setLngLat(airport.position).addTo(map));
      }
      renderPort(this.markers.get(key)!.getElement(),airport,times);
    }
    this.positionCards();
    map.getContainer().dataset.flightCount=String(view.legs.filter(l=>l.geometry.length).length);
    map.getContainer().dataset.transferCount=String(view.transfers.length);
  }
  destroy(){
    this.map.off('moveend',this.positionCards);
    this.map.off('idle',this.positionCards);
    for(const marker of this.markers.values())marker.remove();
    this.markers.clear();
  }
}
