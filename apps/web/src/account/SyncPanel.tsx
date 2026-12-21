import {Cloud,RefreshCw} from 'lucide-react';
import {useState} from 'react';
import {downloadPrevious,pauseSync,synchronize,syncLabels,useCloudSync} from './planner-sync';
import {usePlacesStore} from '../stores/places-store';

const details={
  ready:'添加行程或收藏后自动同步。',
  synced:'行程、草稿、计划和收藏自动同步。照片仅存本机。',
  waiting:'本机保存后自动同步。',
  syncing:'正在检查规划数据…',
  paused:'本浏览器仅保存到本机。云端数据保留。',
  failed:'本机数据已保留，稍后自动重试。',
  offline:'联网后自动同步。请勿清除浏览器数据。',
  large:'规划超过 4 MB。请先下载备份，再整理行程和收藏。',
  invalid:'数据校验未通过，已停止覆盖。请先下载本机备份。',
  stale:'请先备份本机修改，再刷新页面。',
  incoming:'另一台设备更新了规划。',
  conflict:'两端都有修改。请选择要保留的整份规划。',
};
export function SyncPanel(){
  const {phase,time,review,hasFallback}=useCloudSync();
  const [confirm,setConfirm]=useState<{side:'local'|'remote';revision:string;hash:string}>();
  const readOnly=usePlacesStore(s=>s.readOnly);
  const busy=phase==='syncing';
  const pending=review && (phase==='conflict'||phase==='incoming');
  const choice=confirm?.revision===review?.revision && confirm?.hash===review?.hash?confirm?.side:undefined;
  return <section className="cloud-panel" aria-label="规划云同步">
    <div className="cloud-title"><Cloud size={17}/><strong aria-live="polite">{syncLabels[phase]}</strong>
      {phase!=='paused'&&<button type="button" disabled={busy} onClick={()=>void synchronize()}><RefreshCw size={13}/>立即同步</button>}
    </div>
    <p>{details[phase]}</p>
    {pending&&<>
      <p>本机 · {review.local}<br/>云端 · {review.remote}<br/>{new Date(review.time).toLocaleString('zh-CN')} 更新</p>
      {readOnly?<p>请先返回正在编辑的行程。</p>:choice?<div>
        <p>用{choice==='local'?'本机覆盖云端':'云端替换本机'}？被替换的版本将暂存于此浏览器，仅保留最近一份。</p>
        <div className="account-links"><button type="button" onClick={()=>setConfirm(undefined)}>取消</button>
          <button type="button" onClick={()=>{setConfirm(undefined);void synchronize(choice);}}>确认使用{choice==='local'?'本机':'云端'}</button></div>
      </div>:<div className="account-links">
        {phase==='conflict'&&<button type="button" onClick={()=>setConfirm({...review,side:'local'})}>保留本机</button>}
        <button type="button" onClick={()=>setConfirm({...review,side:'remote'})}>使用云端</button>
      </div>}
    </>}
    <div className="account-links">
      {time&&<small>上次同步版本 · {new Date(time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</small>}
      <button type="button" disabled={busy} onClick={()=>void pauseSync(phase!=='paused')}>{phase==='paused'?'恢复同步':'暂停同步'}</button>
    </div>
    {hasFallback&&<button type="button" onClick={()=>void downloadPrevious()}>下载上次被替换的版本</button>}
  </section>;
}
