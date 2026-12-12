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
    <label className="plan-switch"><span aria-hidden="true">切换计划</span><select aria-label="当前旅行计划" value={p.readOnly ? '' : p.tripId} onChange={e => trips.activate(e.target.value)}>
      {p.readOnly && <option value="" disabled>{viewingShared?'正在查看分享行程':'正在查看收藏路线'}</option>}
      {trips.plans.map(plan => <option key={plan.trip.tripId} value={plan.trip.tripId}>{plan.trip.tripName}</option>)}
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
    <header><h2 id="trips-title">我的旅行计划</h2><button autoFocus aria-label="关闭旅行计划管理" onClick={onClose}><X size={20}/></button></header>
    <p>切换计划时自动保存当前修改。</p>
    <form className="new-trip-form" onSubmit={e => {e.preventDefault(); if (trips.createPlan(newName)) {setNewName(''); onClose();}}}>
      <label>新旅行名称<input aria-label="新旅行名称" placeholder="例如：川西环线 6 日游" maxLength={80} value={newName} onChange={e => setNewName(e.target.value)}/></label>
      <button className="backup-primary" disabled={!newName.trim() || trips.plans.length >= 30}>新建旅行计划</button>
    </form>
    {trips.error && <p role="alert" className="backup-error">{trips.error}</p>}
    {trips.message && <p role="status" className="backup-message">{trips.message}</p>}
    <div className="trip-cards">{trips.plans.map(plan => {const t = plan.trip, id = t.tripId; return <article className="trip-card" key={id} data-trip-id={id}>
      <h3>{t.tripName}{id === trips.activeTripId && <small>{p.readOnly ? '当前工作计划' : '当前计划'}</small>}</h3>
      <p>{t.days.length} 天 · {t.stops.length} 个目的地安排{t.startDate ? ` · ${t.startDate} 出发` : ''}</p>
      <p>{plan.statistics.segments ? `${formatDistance(plan.statistics.distance)} · ${formatDuration(plan.statistics.duration)}${plan.statistics.complete ? '' : ' · 道路尚不完整'}` : '道路待规划'}</p>
      <div className="trip-card-actions"><button onClick={() => {if (trips.activate(id)) onClose();}}>打开计划</button><button disabled={trips.plans.length >= 30} onClick={() => {if (trips.copyPlan(id)) onClose();}}>复制计划</button><button onClick={() => {setRenaming(id); setName(t.tripName); setDeleting(null);}}>重命名计划</button><button disabled={trips.plans.length <= 1} onClick={() => {setDeleting(id); setRenaming(null);}}>删除计划</button></div>
      {renaming === id && <form onSubmit={e => {e.preventDefault(); if (trips.rename(id, name)) setRenaming(null);}}><input aria-label="计划新名称" autoFocus maxLength={80} value={name} onChange={e => setName(e.target.value)}/><button disabled={!name.trim()}>保存计划名称</button><button type="button" onClick={() => setRenaming(null)}>取消</button></form>}
      {deleting === id && <div role="group" aria-label={`删除旅行计划${t.tripName}`}><p>删除“{t.tripName}”这份可编辑计划？地点收藏和路线收藏仍保留。</p><button onClick={() => {if (trips.remove(id)) setDeleting(null);}}>确认删除计划</button><button onClick={() => setDeleting(null)}>取消</button></div>}
    </article>;})}</div>
    <small>最多保留 30 份计划。数据保存在本浏览器，可通过右上角“备份与恢复”导出全部计划。</small>
  </dialog>;
}
