import {useEffect, useState} from 'react';
import {flushPlanner, usePlannerStatus} from '../../services/planner-storage';
import './storage-status.css';
import {account} from '../../account/auth';
import {syncLabels,useCloudSync} from '../../account/planner-sync';

function size(bytes:number) {
  return bytes < 1048576 ? Math.ceil(bytes / 1024)+' KB' : (bytes / 1048576).toFixed(1)+' MB';
}
const labels = {
  saved:'已保存到此浏览器', saving:'正在保存…', failed:'修改未保存',
  conflict:'其他标签页已更新行程', unavailable:'无法读写本机行程库',
};

export function StorageSummary() {
  const {phase, dataBytes, roadBytes} = usePlannerStatus();
  const [available,setAvailable] = useState<number>();
  useEffect(()=>{
    navigator.storage?.estimate?.().then(({usage,quota})=>{
      if(usage !== undefined && quota !== undefined) setAvailable(Math.max(0,quota-usage));
    }).catch(()=>{});
  },[dataBytes,roadBytes]);
  return <div className="planner-storage">
    <strong>{labels[phase]}</strong>
    {phase!=='unavailable' && <span>行程与收藏 {size(dataBytes)} · 道路缓存 {size(roadBytes)}</span>}
    {available!==undefined && <span>本站预计可用 {size(available)}</span>}
    {phase==='failed' && <button onClick={()=>void flushPlanner()}>重试保存</button>}
  </div>;
}

export function SaveStatus({onBackup}:{onBackup:()=>void}) {
  const phase=usePlannerStatus(s=>s.phase);
  const sync=useCloudSync(s=>s.phase);
  const failure=phase!=='saved' && phase!=='saving';
  return <>
    {account.user&&phase==='saved'?
      <button className="phase-label" data-save-state={phase} data-sync={sync} title="查看规划云同步"
        onClick={()=>window.dispatchEvent(new Event('travelmap:sync-panel'))}>{syncLabels[sync]}</button>:
      <span className="phase-label" data-save-state={phase}>{labels[phase]}</span>}
    {failure && <div className="planner-warning" role="alert">
      <span>{labels[phase]}。{phase==='unavailable'?'当前显示的可能是旧版数据，请勿清除站点数据。':phase==='conflict'?'已暂停写入，请先备份本页修改再刷新。':'请先备份，暂勿关闭页面。'}</span>
      {phase==='failed' && <button onClick={()=>void flushPlanner()}>重试保存</button>}
      <button onClick={onBackup}>备份</button>
    </div>}
  </>;
}
