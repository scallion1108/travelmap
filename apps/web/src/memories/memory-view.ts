import type {Feature, LineString} from 'geojson';
import {albumPhotos, photoSegments, photoTime, type MemoryData, type Photo} from './model';

type Line = Feature<LineString, {
  albumId: string; photoIds: string[]; color: string; opacity: number; width: number; day: string; crossDay: boolean;
}>;
export type Endpoint = { kind: '起'|'终'; day: string; album: string; lineIndex: number };
export type ViewFilter = 'all'|'located'|'unlocated';

export function memoryView(data: MemoryData, albumId: string|null, only: boolean, filter: ViewFilter, date: string, showRoutes=true) {
  const album = data.albums.find(a => a.id === albumId);
  const ordered = album ? albumPhotos(data,album.id).map(x=>x.photo)
    : [...data.photos].sort((a,b)=>photoTime(a)-photoTime(b) || a.id.localeCompare(b.id));
  const matches = (p: Photo) => (!date || p.capturedAt.startsWith(date)) &&
    (filter==='all'||(filter==='located')===!!p.coordinate);
  const timeline = ordered.filter(matches);
  const active = new Set(timeline.map(p=>p.id));
  const photos = album && !only ? [...timeline, ...data.photos.filter(p=>!active.has(p.id)&&matches(p))] : timeline;
  const points = photos.filter(p=>p.coordinate);
  const lines:Line[]=[];
  const endpoints = new Map<string,Endpoint[]>();
  const dayLabels=new Map<string,{day:string;number:number}>();
  const albums = data.albums.filter(a=>!album || !only || a===album)
    .sort((a,b)=>Number(a===album)-Number(b===album));

  if(showRoutes&&filter!=='unlocated') for(const a of albums){
    const highlight = a===album;
    const dim = !!album && !highlight;
    const entries=albumPhotos(data,a.id);
    if(!dim&&!date){
      const starts=new Map<string,string>();
      for(const {photo} of entries){
        const day=photo.capturedAt.slice(0,10);
        if(day&&photo.coordinate&&!starts.has(day))starts.set(day,photo.id);
      }
      if(starts.size>1){
        [...starts.keys()].sort().forEach((day,i)=>dayLabels.set(starts.get(day)!,{day,number:i+1}));
      }
    }
    for(const segment of photoSegments(data,a.id,date,entries)){
      const coordinates = segment.map(({coordinate:c})=>[c!.longitude,c!.latitude]);
      if(coordinates.every(([x,y])=>x===coordinates[0][0]&&y===coordinates[0][1]))continue;
      const day=segment[0].capturedAt.slice(0,10);
      const crossDay=day!==segment.at(-1)!.capturedAt.slice(0,10);
      lines.push({type:'Feature',geometry:{type:'LineString',coordinates},
        properties:{albumId:a.id,photoIds:segment.map(p=>p.id),day,crossDay,color:crossDay?'#bf572c':a.color,width:highlight?4.5:dim?2:3.5,opacity:dim?0.24:0.95}});
      if(dim||crossDay&&a.sameDayLines)continue;
      for(const kind of ['起','终'] as const){
        const id = (kind==='起'?segment[0]:segment.at(-1)!).id;
        const tags = endpoints.get(id)??[];
        tags.push({kind,day:(kind==='起'?segment[0]:segment.at(-1)!).capturedAt.slice(0,10),album:a.name,lineIndex:lines.length-1});
        endpoints.set(id,tags);
      }
    }
  }
  return {album,active,timeline,points,lines,endpoints,dayLabels,showDays:dayLabels.size>0};
}
export type MemoryView = ReturnType<typeof memoryView>;

// Match the cluster positions used by the HTML pins, without changing the
// original track. A return trip A → B → A must survive, unlike A → A.
export function routesForPins(view:MemoryView,centers:Map<string,[number,number]>):MemoryView{
  if(!centers.size||!view.lines.length)return view;
  const hidden=new Set<number>();
  const lines:Line[]=[];
  view.lines.forEach((line,index)=>{
    const ids=line.properties.photoIds;
    if(!ids.some(id=>centers.has(id))){lines.push(line);return;}
    const coordinates=line.geometry.coordinates.map((p,i)=>centers.get(ids[i])??p);
    if(coordinates.every(([x,y])=>x===coordinates[0][0]&&y===coordinates[0][1])){
      hidden.add(index);
      return;
    }
    lines.push({...line,geometry:{...line.geometry,coordinates}});
  });
  const endpoints=new Map<string,Endpoint[]>();
  for(const [id,tags] of view.endpoints){
    const visible=tags.filter(tag=>!hidden.has(tag.lineIndex));
    if(visible.length)endpoints.set(id,visible);
  }
  return {...view,lines,endpoints};
}
