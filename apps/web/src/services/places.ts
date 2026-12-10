import type { Place, PlaceCategory, Coordinate } from '@travelmap/shared-types';
import raw from '../../../../data/poi/places.json';
import images from '../../../../data/poi/images.json';
export const categories: Record<PlaceCategory, {name: string; icon: string; color: string}> = {
  nature:{name:'自然景观',icon:'▲',color:'#468268'}, lake:{name:'湖泊',icon:'≈',color:'#4084b5'},
  'old-town':{name:'古城',icon:'▤',color:'#b38b58'}, viewpoint:{name:'观景台',icon:'◎',color:'#a07aaf'},
  culture:{name:'文化景点',icon:'▥',color:'#a57c60'},hotel:{name:'住宿',icon:'▰',color:'#797bb0'},
  restaurant:{name:'餐厅',icon:'♜',color:'#bc7958'},fuel:{name:'加油站',icon:'▣',color:'#b39346'},
  charging:{name:'充电站',icon:'ϟ',color:'#62a55e'},hospital:{name:'医院',icon:'✚',color:'#c77474'},transport:{name:'交通枢纽',icon:'↔',color:'#718497'},
};
export const seedPlaces: Place[] = (raw as Place[]).map(p=>({...p,image:images[p.id as keyof typeof images]??null}));
/** Enrich old saved records with reviewed catalog photos without changing their identity or coordinates. */
export function withCatalogImage(place: Place): Place {
  if (place.image) return place;
  const seed = seedPlaces.find(p => p.id === place.id && p.source === place.source && p.sourceId === place.sourceId);
  return seed?.image ? {...place, image: seed.image} : place;
}
/** Distance is for nearby discovery only; never a driving distance. */
export function distanceKm(a: Coordinate<'WGS84'>, b: Coordinate<'WGS84'>) {
  const rad = Math.PI / 180, dlat = (b.latitude-a.latitude)*rad, dlng = (b.longitude-a.longitude)*rad;
  const h = Math.sin(dlat/2)**2 + Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dlng/2)**2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1,h)));
}
export class LocalPlaceProvider {
  constructor(private places: Place[]) {}
  searchPlaces(query: string) { const q=query.trim().toLocaleLowerCase();return this.places.filter(p=>`${p.name} ${p.address}`.toLocaleLowerCase().includes(q)); }
  getPlaceDetail(id: string) { return this.places.find(p=>p.id===id); }
  nearby(point: Coordinate<'WGS84'>, excludeId?: string) { return this.places.filter(p=>p.id!==excludeId).map(place=>({place,distance:distanceKm(point,place.coordinate)})).filter(p=>p.distance<=200).sort((a,b)=>a.distance-b.distance).slice(0,5); }
}
