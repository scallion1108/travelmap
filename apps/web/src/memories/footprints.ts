import cities from '../../../../data/geojson/footprint-cities.json?raw';
import provinces from '../../../../data/geojson/footprint-provinces.json?raw';
import places from '../../../../data/poi/places.json';
import type {Photo} from './model';

type City=[number,number,string,string,string];
type Point=[number,number];
const buckets=new Map<number,City[]>();
const grid=(x:number,y:number)=>Math.floor(y)*360+(Math.floor(x)+540)%360;
for(const city of JSON.parse(cities) as City[]){
  const key=grid(city[0],city[1]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key)!.push(city);
}
const shapes=(JSON.parse(provinces) as [string,Point[][]][]).map(([name,rings])=>{
  const x=rings[0].map(p=>p[0]),y=rings[0].map(p=>p[1]);
  return {name,rings,west:Math.min(...x),east:Math.max(...x),north:Math.max(...y),south:Math.min(...y)};
});
function inside(x:number,y:number,ring:Point[]){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }
  return hit;
}
function nearby(x:number,y:number){
  const scale=Math.cos(y*Math.PI/180);
  const distance=(lon:number,lat:number)=>{
    const dx=Math.abs(lon-x);
    return 111.2*Math.hypot((lat-y),Math.min(dx,360-dx)*scale);
  };
  let best:City|undefined,limit=25;
  const range=Math.min(180,Math.ceil(.23/scale));
  for(let i=-range;i<=range;i++)for(let j=-1;j<=1;j++){
    for(const city of buckets.get(grid(x+i,y+j))??[]){
      const km=distance(city[0],city[1]);
      if(km<limit){best=city;limit=km;}
    }
  }
  let landmark='',radius=2;
  for(const p of places){
    const km=distance(p.coordinate.longitude,p.coordinate.latitude);
    if(km<radius){landmark=p.name;radius=km;}
  }
  let region=best?.[3]||'';
  if(!region&&x>=73&&x<136&&y>17&&y<54){
    region=shapes.find(s=>x>=s.west&&x<=s.east&&y<=s.north&&y>=s.south&&
      inside(x,y,s.rings[0])&&!s.rings.slice(1).some(r=>inside(x,y,r)))?.name||'';
  }
  return {region,regionKey:region?(best?.[2]||'CN')+'-'+region:'',city:best?.[4]||'',landmark};
}

export function photoPlace(photo:Photo){
  const c=photo.coordinate;
  if(!c)return {name:'未定位',coordinates:'',region:'',regionKey:'',city:''};
  const {longitude:x,latitude:y}=c;
  const place=nearby(x,y);
  const coordinates=x.toFixed(5)+', '+y.toFixed(5);
  const name=place.landmark||place.city;
  return {...place,name:name?name+'附近':place.region||coordinates,coordinates};
}

export function footprintSummary(photos:Photo[]){
  const days=new Set<string>();
  const regions=new Map<string,{name:string;cities:Set<string>;count:number}>();
  const cities=new Set<string>();
  let located=0,matched=0;
  for(const p of photos){
    if(p.capturedAt)days.add(p.capturedAt.slice(0,10));
    if(!p.coordinate)continue;
    located++;
    const {region,regionKey,city}=photoPlace(p);
    if(!city&&!region)continue;
    matched++;
    if(!regions.has(regionKey))regions.set(regionKey,{name:region||'地区未知',cities:new Set(),count:0});
    const row=regions.get(regionKey)!;
    row.count++;
    if(city){row.cities.add(city);cities.add(regionKey+'-'+city);}
  }
  return {days:days.size,located,matched,cities:cities.size,regions:regions.size-Number(regions.has('')),
    list:[...regions.entries()].sort((a,b)=>b[1].count-a[1].count)};
}
