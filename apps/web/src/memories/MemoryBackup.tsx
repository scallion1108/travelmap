import {useState} from 'react';
import {Check,Download,FolderOpen,X} from 'lucide-react';
import {planBackup,exportPart,type BackupPlan} from './backup';
import {useMemories} from './store';
import './backup.css';

export function MemoryBackup({close,restore}:{close:()=>void;restore:()=>void}){
  const {busy,loaded,data,progress,error}=useMemories();
  const [album,setAlbum]=useState('');
  const [plan,setPlan]=useState<BackupPlan>();
  const [sent,setSent]=useState<number[]>([]);
  const [notice,setNotice]=useState('');
  const count=album?data.memberships.filter(m=>m.albumId===album).length:data.photos.length;
  const disabled=busy||!loaded;
  async function download(index=0){
    if(disabled)return;
    useMemories.setState({busy:true,error:'',progress:plan?'正在打包第 '+(index+1)+' 卷…':'正在整理照片…'});
    setNotice('');
    try{
      const batch=plan??await planBackup(data,album);
      const total=batch.parts.length;
      if(total>1&&!plan){
        setPlan(batch);
        setSent([]);
        return;
      }
      const blob=await exportPart(batch,index);
      const link=document.createElement('a');
      const suffix=total===1?'':'-'+batch.id.slice(0,8)+'-'+(index+1)+'-of-'+total;
      link.download='TravelMap-旅行记忆-'+new Date().toISOString().slice(0,10)+suffix+'.zip';
      link.href=URL.createObjectURL(blob);
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      setSent(old=>old.includes(index)?old:[...old,index]);
      if(total===1)setNotice('已生成 ZIP，请确认文件已下载。');
    }catch(e){
      useMemories.setState({error:e instanceof Error?e.message:'备份失败，请重试'});
    }finally{useMemories.setState({busy:false,progress:''});}
  }
  return <div className="memory-shade">
    <section className="memory-dialog memory-backup" role="dialog" aria-modal="true" aria-label="记忆备份">
      <div className="memory-heading"><h2>记忆备份</h2>
        <button disabled={busy} aria-label="关闭备份" onClick={close}><X size={18}/></button>
      </div>
      <label>备份范围
        <select disabled={disabled} value={album} onChange={e=>{
          setAlbum(e.target.value);setPlan(undefined);setSent([]);setNotice('');
        }}>
          <option value="">全部旅行记忆</option>
          {data.albums.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <p>{count} 张原图 · {album?1:data.albums.length} 本相册 · 含位置和文字</p>
      {plan?<div className="backup-volumes">
        <strong>已分为 {plan.parts.length} 卷，请逐一下载</strong>
        <small>同一批次请放在一起，恢复时一次选齐。勾选表示已发起下载。</small>
        {plan.parts.map((part,i)=><button key={i} disabled={disabled} onClick={()=>void download(i)}>
          {sent.includes(i)?<Check size={16}/>:<Download size={16}/>}
          第 {i+1} 卷 · {part.length} 张
          <span>{(part.reduce((sum,f)=>sum+f.blob.size,0)/1048576).toFixed(1)} MB</span>
        </button>)}
      </div>:<button disabled={disabled} className="memory-primary" onClick={()=>void download()}>
        <Download size={16}/>{album?'下载相册备份':'下载完整备份'}
      </button>}
      <button disabled={disabled} onClick={restore}><FolderOpen size={16}/>从 ZIP 恢复</button>
      <small>照片仅存于本浏览器。每卷最多 300 MB，超出自动分卷。备份包含 GPS，请妥善保管。</small>
      {(progress||notice)&&<p role="status">{progress||notice}</p>}
      {error&&<p role="alert">{error}</p>}
    </section>
  </div>;
}
