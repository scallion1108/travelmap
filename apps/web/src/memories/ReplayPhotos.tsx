import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {fileBlob} from './database';
import type {Photo} from './model';
import {pose,type Shot} from './storyboard';

type Slide={index:number;image:HTMLImageElement|null};
function loadSlide(photo:Photo,index:number){
  let disposed=false,url='';
  const ready=(async():Promise<Slide>=>{
    for(const thumbnail of [false,true]){
      try{
        const blob=await fileBlob(photo.id,thumbnail);
        if(disposed||!blob)continue;
        const image=new Image();
        image.alt=photo.title;
        image.draggable=false;
        url=URL.createObjectURL(blob);
        image.src=url;
        await image.decode();
        return {index,image};
      }catch{
        if(url)URL.revokeObjectURL(url);
        url='';
      }
    }
    return {index,image:null};
  })();
  return {ready,dispose(){disposed=true;if(url)URL.revokeObjectURL(url);}};
}

// Keep the last painted slide in place until decoding succeeds, even on a slow
// IndexedDB read. Scrubbing supersedes pending reads without committing stale frames.
export function useSlides(photos:Photo[],shots:Shot[],target:number){
  const cache=useRef(new Map<number,ReturnType<typeof loadSlide>>());
  const [slides,setSlides]=useState<Slide[]>([]);
  const current=slides.at(-1)?.index??-1;
  useEffect(()=>{
    const entries=cache.current;
    return ()=>{entries.forEach(item=>item.dispose());entries.clear();};
  },[]);
  useEffect(()=>{
    let cancelled=false;
    const keep=new Set(slides.map(s=>s.index));
    const entries=cache.current;
    for(let i=Math.max(0,target);i<=Math.min(target+2,photos.length-1);i++){
      keep.add(i);
      if(!entries.has(i))entries.set(i,loadSlide(photos[i],i));
    }
    for(const [i,item] of entries)if(!keep.has(i)){item.dispose();entries.delete(i);}
    if(target<0||target>=photos.length){
      if(slides.length)setSlides([]);
    }else if(current!==target){
      void entries.get(target)!.ready.then(slide=>{
        if(cancelled)return;
        setSlides(old=>{
          const group=shots[target].group;
          const same=old.filter(s=>s.index<target&&shots[s.index].group===group);
          const previous=same.length?same:old.filter(s=>s.index!==target&&shots[s.index].group===shots[old.at(-1)!.index].group);
          return [...previous.slice(-2),slide];
        });
      });
    }
    return ()=>{cancelled=true;};
  },[photos,shots,target,current,slides]);
  useEffect(()=>{
    if(slides.length<2||shots[slides[0].index].group===shots[current].group)return;
    const timer=setTimeout(()=>setSlides(s=>s.slice(-1)),1250);
    return ()=>clearTimeout(timer);
  },[slides,shots,current]);
  return {slides,current};
}

function DecodedImage({slide}:{slide:Slide}){
  const el=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const image=slide.image;
    if(!image)return;
    el.current!.appendChild(image);
    return ()=>image.remove();
  },[slide]);
  return <div className="slide-image" ref={el}>{!slide.image&&<span>无法读取这张照片</span>}</div>;
}

export function ReplayPhotos({slides,photos,shots,zoom,playing,magnify}:{
  slides:Slide[];photos:Photo[];shots:Shot[];zoom:boolean;playing:boolean;magnify:()=>void;
}){
  const current=slides.at(-1)?.index;
  return <div className={'slide-deck'+(zoom?' magnified':'')} onDoubleClick={magnify}>
    {slides.map(({index},i)=>{
      const photo=photos[index],shot=shots[index],depth=slides.length-1-i;
      const outgoing=current!==undefined&&shot.group!==shots[current].group;
      const {x,y,angle}=pose(photo,index-shot.group);
      const style={
        '--ratio':photo.width/photo.height,'--angle':angle+'deg','--x':x+'cqw','--y':y+'cqh',
        '--in-x':(x>=0?1:-1)*5+'cqw','--in-y':(y>=0?1:-1)*5+'cqh',
        '--hold':shot.hold+1200+'ms','--scale':1-depth*.036
      } as CSSProperties;
      return <div key={photo.id} style={style} aria-hidden={depth>0} data-depth={depth}
        className={'replay-slide'+(shot.stack?' stacked':'')+(index===shot.group?' lead':'')+(outgoing?' outgoing':'')+(playing?' playing':'')}>
        <DecodedImage slide={slides[i]}/>
      </div>;
    })}
  </div>;
}
