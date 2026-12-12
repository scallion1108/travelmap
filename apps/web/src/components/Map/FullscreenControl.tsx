import {useEffect,useState,type MouseEvent} from 'react';
import {Expand,Shrink,X} from 'lucide-react';

export function FullscreenControl(){
  const [fullscreen,setFullscreen]=useState(!!document.fullscreenElement);
  const [blocked,setBlocked]=useState(false);
  useEffect(()=>{
    const sync=()=>setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  async function toggle(e:MouseEvent<HTMLButtonElement>){
    setBlocked(false);
    try {
      if(document.fullscreenElement)await document.exitFullscreen();
      else await e.currentTarget.closest('.travel-shell')?.requestFullscreen();
    }catch{setBlocked(true);}
  }
  const label=fullscreen?'退出全屏':'全屏地图';
  return <>
    <div className="top-tools">
      <button className="map-tool" aria-label={label} title={label} onClick={toggle}>
        {fullscreen?<Shrink size={19}/>:<Expand size={19}/>}
      </button>
    </div>
    {blocked&&<button className="notice" onClick={()=>setBlocked(false)}>当前浏览器不允许全屏，可使用浏览器的 F11。<X size={15}/></button>}
  </>;
}
