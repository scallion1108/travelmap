import {useEffect, useRef, useState} from 'react';
import {FolderOpen, X} from 'lucide-react';
import {useTripsStore} from '../../stores/trips-store';
import {usePlacesStore} from '../../stores/places-store';
import {useRouteLibrary} from '../../stores/route-library-store';
import {formatDistance, formatDuration} from './RoutePanel';

export function TripManager() {
  const trips = useTripsStore(), p = usePlacesStore(), [open, setOpen] = useState(false);
  const viewingShared = useRouteLibrary(s=>s.viewingShared);
  return <div className="trip-manager">
    <label className="plan-switch"><span aria-hidden="true">切换行程</span><select aria-label="当前旅行计划" value={p.readOnly ? '' : p.tripId} onChange={e => trips.activate(e.target.value)}>
      {p.readOnly && <option value="" disabled>{viewingShared?'正在查看分享行程':'正在查看路线草稿'}</option>}
      {trips.plans.map(plan => <option key={plan.trip.tripId} value={plan.trip.tripId}>{plan.sourceFavoriteId?'计划':'编辑'} · {plan.trip.tripName}</option>)}
    </select></label>
    <button className="manage-trips" aria-label={`管理旅行（${trips.plans.length}）`} onClick={() => setOpen(true)}><FolderOpen size={15}/>管理旅行</button>
    {trips.error && <p role="alert" className="route-error">{trips.error}</p>}
    {open && <TripManagerDialog onClose={() => setOpen(false)}/>}
  </div>;
}

function TripManagerDialog({onClose}: {onClose: () => void}) {
  const trips = useTripsStore(), p = usePlacesStore(), dialog = useRef<HTMLDialogElement>(null);
  const [newName, setNewName] = useState(''), [renaming, setRenaming] = useState<string | null>(null), [name, setName] = useState(''), [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {dialog.current?.showModal();}, []);
  return <dialog className="backup-dialog trips-dialog" ref={dialog} aria-labelledby="trips-title" onCancel={onClose}>
    <header><h2 id="trips-title">行程管理</h2><button autoFocus aria-label="关闭旅行计划管理" onClick={onClose}><X size={20}/></button></header>
    <p>切换行程会保留编辑进度。保存草稿后，可从「草稿」加入计划。</p>
    <form className="new-trip-form" onSubmit={e => {e.preventDefault(); if (trips.createPlan(newName)) {setNewName(''); onClose();}}}>
      <label>新旅行名称<input aria-label="新旅行名称" placeholder="例如：川西环线 6 日游" maxLength={80} value={newName} onChange={e => setNewName(e.target.value)}/></label>
      <button className="backup-primary" disabled={!newName.trim() || trips.plans.length >= 30}>新建行程</button>
    </form>
    {trips.error && <p role="alert" className="backup-error">{trips.error}</p>}
    {trips.message && <p role="status" className="backup-message">{trips.message}</p>}
    <div className="trip-cards">{trips.plans.map(plan => {const t = plan.trip, id = t.tripId; return <article className="trip-card" key={id} data-trip-id={id}>
      <h3>{t.tripName}<small>{id===trips.activeTripId?'当前 · ':''}{plan.sourceFavoriteId?'旅行计划':'编辑中的行程'}</small></h3>
      <p>{t.days.length} 天 · {t.stops.length} 个目的地安排{t.startDate ? ` · ${t.startDate} 出发` : ''}</p>
      <p>{plan.statistics.segments ? `${formatDistance(plan.statistics.distance)} · ${formatDuration(plan.statistics.duration)}${plan.statistics.complete ? '' : ' · 道路尚不完整'}` : '道路待规划'}</p>
      <div className="trip-card-actions"><button onClick={() => {if (trips.activate(id)) onClose();}}>打开行程</button><button disabled={trips.plans.length >= 30} onClick={() => {if (trips.copyPlan(id)) onClose();}}>复制行程</button><button onClick={() => {setRenaming(id); setName(t.tripName); setDeleting(null);}}>重命名行程</button><button disabled={trips.plans.length <= 1} onClick={() => {setDeleting(id); setRenaming(null);}}>删除行程</button></div>
      {renaming === id && <form onSubmit={e => {e.preventDefault(); if (trips.rename(id, name)) setRenaming(null);}}><input aria-label="行程新名称" autoFocus maxLength={80} value={name} onChange={e => setName(e.target.value)}/><button disabled={!name.trim()}>保存行程名称</button><button type="button" onClick={() => setRenaming(null)}>取消</button></form>}
      {deleting === id && <div role="group" aria-label={`删除旅行计划${t.tripName}`}><p>删除“{t.tripName}”这份行程？已保存的草稿和旅行记忆仍保留。</p><button onClick={() => {if (trips.remove(id)) setDeleting(null);}}>确认删除行程</button><button onClick={() => setDeleting(null)}>取消</button></div>}
    </article>;})}</div>
    <small>草稿和旅行计划共可保留 30 份。数据保存在本浏览器，可通过右上角“备份与恢复”导出全部计划。</small>
  </dialog>;
}
