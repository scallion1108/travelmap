import {showSaveGuide} from '../SaveGuide';
import {useState} from 'react';
import {Camera} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import type {TripSnapshot} from '../../stores/route-library-store';
import {planAlbum} from '../../memories/plan';
import {chooseAlbum,useMemories} from '../../memories/store';

export function ToMemory({snapshot,name}:{snapshot:TripSnapshot;name:string}){
  const navigate=useNavigate();
  const [error,setError]=useState('');
  const [opening,setOpening]=useState(false);
  const busy=useMemories(s=>s.busy);
  async function open(from:DOMRect){
    setOpening(true);setError('');
    try{
      await useMemories.getState().initialize();
      const s=useMemories.getState();
      if(!s.loaded||s.busy)throw new Error(s.error||'照片库正在处理中，请稍后重试。');
      const album=planAlbum(snapshot,name,s.data.albums);
      const exists=s.data.albums.includes(album);
      if(!exists&&!await s.edit(d=>{d.albums.push(album);}))throw new Error(useMemories.getState().error||'相册未保存');
      chooseAlbum(album.id);
      useMemories.setState({view:'map',onlyAlbum:true,error:'',message:exists?'已打开对应相册':'已导入 '+album.route!.stops.length+' 个行程地点'});
      navigate('/memories');
      if(!exists)showSaveGuide('memory',from);
    }catch(e){setError(e instanceof Error?e.message:'导入失败');}
    finally{setOpening(false);}
  }
  return <>
    <button className="to-memory" disabled={busy||opening||!snapshot.trip.stops.length} onClick={e=>void open(e.currentTarget.getBoundingClientRect())}>
      <Camera size={16}/>{!snapshot.trip.stops.length?'添加地点后可导入':opening?'正在打开…':'导入旅行记忆'}
    </button>
    {error&&<p role="alert">{error}</p>}
  </>;
}
