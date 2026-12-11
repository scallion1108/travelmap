import {useEffect, useRef, useState} from 'react';
import {Copy, Link, X} from 'lucide-react';
import {captureTrip} from '../../stores/route-library-store';
import {createShareLink} from '../../services/trip-share';

export function ShareDialog({onClose}: {onClose: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null), field = useRef<HTMLTextAreaElement>(null);
  const [snapshot] = useState(captureTrip), [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [recalculates, setRecalculates] = useState(false);
  useEffect(() => {dialog.current?.showModal();}, []);
  async function generate() {
    setBusy(true); setError('');
    try {const result = await createShareLink(snapshot, window.location.href); setUrl(result.url); setRecalculates(result.recalculatesRoutes);}
    catch (e) {setError(e instanceof Error ? e.message : '链接生成失败，请重试。');}
    finally {setBusy(false);}
  }
  async function copy() {
    try {await navigator.clipboard.writeText(url); setMessage('链接已复制，可以发送给朋友。');}
    catch {field.current?.focus(); field.current?.select(); setMessage('浏览器未允许自动复制，链接已选中，请手动复制。');}
  }
  return <dialog ref={dialog} className="backup-dialog share-dialog" aria-labelledby="share-title" onCancel={onClose}>
    <header><h2 id="share-title"><Link size={20}/>分享行程</h2><button autoFocus aria-label="关闭分享行程" onClick={onClose}><X size={20}/></button></header>
    <div className="share-trip-summary"><h3>{snapshot.trip.tripName}</h3><p>{snapshot.trip.days.length} 天<span>·</span>{snapshot.trip.stops.length} 站</p></div>
    <p className="share-intro">查看每日路线，保存自己的副本。<br/>你的原计划不受影响。</p>
    <div className="share-privacy"><p>持有链接即可查看日期、地点、住宿及备注。</p><p>内容固定，不随修改更新，也无法撤回。</p></div>
    {!url ? <button className="backup-primary" disabled={busy || !snapshot.trip.stops.length} onClick={generate}>{busy ? '正在生成…' : '生成分享链接'}</button> : <>
      <label className="share-link-label">行程分享链接<textarea ref={field} aria-label="行程分享链接" value={url} readOnly rows={3} onFocus={e => e.currentTarget.select()}/></label>
      <p className="share-route-note">{recalculates ? '已保留全部地点，部分道路将在打开后重新计算。' : '已包含当前道路路线。'}</p>
      <p className="share-note">请复制完整链接，粘贴到浏览器即可打开。</p>
      <button className="backup-primary" onClick={copy}><Copy size={16}/>复制链接</button>
    </>}
    {error && <p className="backup-error" role="alert">{error}</p>}
    {message && <p className="backup-message" role="status">{message}</p>}
  </dialog>;
}
