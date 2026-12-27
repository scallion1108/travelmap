import type {Place, ReverseGeocodeResult} from '@travelmap/shared-types';

// Suggestions never change the original picked coordinates.
export function pointName(result:ReverseGeocodeResult|undefined,places:Place[]){
  const nearby=result?.nearby.find(p=>p.name.trim())?.name.trim();
  const short=result?.address.trim().replace(/^.*[省市区县州旗](?=.{2,}$)/u,'');
  const base=Array.from(nearby||short||'自定义地点').slice(0,36).join('');
  const used=new Set(places.map(p=>p.name));
  if(!used.has(base))return base;
  let n=2;
  while(used.has(base+' '+n))n++;
  return base+' '+n;
}
