import {useId,useMemo} from 'react';
import {BookImage} from 'lucide-react';
import {albumPhotos,photoSegments,type Album,type MemoryData} from './model';
import {coverProjection} from './journey';
import {PhotoImage} from './PhotoImage';

export function AlbumCover({album,data,small=false}:{album:Album;data:MemoryData;small?:boolean}){
  const uid=useId().replaceAll(':','');
  const {photos,points,segments}=useMemo(()=>{
    const entries=albumPhotos(data,album.id);
    const photos=entries.map(entry=>entry.photo);
    const points=album.coverPhotoId?null:coverProjection(photos);
    const segments=points?photoSegments(data,album.id,'',entries):[];
    const hasRoute=segments.some(segment=>segment.some(p=>{
      const a=points!.get(segment[0].id)!,b=points!.get(p.id)!;
      return a[0]!==b[0]||a[1]!==b[1];
    }));
    return {photos,points:hasRoute?points:null,segments};
  },[album,data]);
  if(!points){
    const id=album.coverPhotoId??photos[0]?.id;
    return id?<PhotoImage id={id} alt={small?'':album.name}/>:<span className="memory-cover-placeholder"><BookImage size={small?22:38}/></span>;
  }
  const coords=[...points.values()];
  const color=album.color;
  return <svg className="journey-cover" role="img" aria-label="轨迹封面" viewBox={small?'28 -44 264 264':'0 0 320 176'}>
    <defs>
      <pattern id={uid} width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M24 0H0V24" fill="none" stroke={color} opacity=".14"/>
      </pattern>
    </defs>
    <rect x="-200" y="-200" width="750" height="580" fill={color} opacity=".075"/>
    <rect x="-200" y="-200" width="750" height="580" fill={'url(#'+uid+')'}/>
    {[0,1,2,3,4,5,6,7].map(i=><path key={i} d="M-70 165C25 135 -5 82 67 80S159 -5 205 -50 M118 256C152 185 230 196 234 144S309 130 406 20"
      transform={'translate('+(-i*6)+' '+(-i*6)+')'} fill="none" stroke={color} opacity=".14"/>)}
    {segments.map((segment,i)=>{
      const cross=segment[0].capturedAt.slice(0,10)!==segment.at(-1)!.capturedAt.slice(0,10);
      return <polyline key={i} points={segment.map(p=>points.get(p.id)!.join(',')).join(' ')}
        fill="none" stroke={cross?'#bd592d':color} strokeWidth={small?10:3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={cross?'5 7':undefined}/>;
    })}
    {coords.map(([x,y],i)=>{
      const end=i===coords.length-1;
      const major=end||i===0;
      if(!major&&i%Math.ceil(coords.length/50))return null;
      return <circle key={i} cx={x} cy={y} r={major?(small?16:6):3} fill={end?'#c76039':color} stroke="white" strokeWidth={small?4:2}/>;
    })}
  </svg>;
}
