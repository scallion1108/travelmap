import {useEffect,useRef,useState} from 'react';
import {Copy,Download,Link,QrCode,Share2,X} from 'lucide-react';
import {QRCodeSVG} from 'qrcode.react';
import {captureTrip,type TripSnapshot} from '../../stores/route-library-store';
import {createShareLink,defaultShare,shareDocument,type ShareOptions} from '../../services/trip-share';
import {RouteThumbnail} from './RouteThumbnail';
import {formatDistance} from './RoutePanel';

const fields: [keyof ShareOptions,string][]=[
  ['dates','行程日期'],['lodging','住宿地点'],['notes','地点备注'],['budget','预算与房价'],['flights','航班与票价']
];

export function ShareDialog({onClose,source}: {onClose:()=>void;source?:TripSnapshot}) {
  const dialog=useRef<HTMLDialogElement>(null), field=useRef<HTMLTextAreaElement>(null);
  const [snapshot]=useState(()=>source??captureTrip());
  const [options,setOptions]=useState(defaultShare);
  const [url,setUrl]=useState(''), [qr,setQr]=useState(''), [busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[recalculates,setRecalculates]=useState(false);
  const {trip,statistics}=snapshot;
  const stops=options.lodging?trip.stops:trip.stops.filter(s=>s.role!=='lodging');
  const showRoads=stops.length===trip.stops.length&&!!statistics.segments;
  const local=['localhost','127.0.0.1','[::1]'].includes(window.location.hostname);
  useEffect(()=>{dialog.current?.showModal();},[]);
  function change(key:keyof ShareOptions,checked:boolean){
    setOptions({...options,[key]:checked,...(key==='dates'&&!checked?{flights:false}:{})});
    setUrl('');setQr('');setError('');setMessage('');
  }
  async function generate(asQr=false){
    setBusy(true);setError('');setMessage('');
    try{
      const result=await createShareLink(snapshot,window.location.href,options,asQr?2000:undefined);
      if(asQr)setQr(result.url);
      else setUrl(result.url);
      setRecalculates(result.recalculatesRoutes);
    }catch(e){setError(asQr?'行程较长或无法生成二维码，请使用链接或行程文件。':e instanceof Error?e.message:'链接生成失败。');}
    finally{setBusy(false);}
  }
  function download(){
    setError('');setMessage('');
    try{
      const data=shareDocument(snapshot,options);
      const file=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      const a=document.createElement('a');a.href=file;a.download='TravelMap-'+trip.tripName+'.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(file),30000);
      setMessage('好友可在「收藏 › 路线收藏」打开行程文件。');
    }catch(e){setError(e instanceof Error?e.message:'导出失败。');}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(url);setMessage('链接已复制，可发送给朋友。');}
    catch{field.current?.focus();field.current?.select();setMessage('链接已选中，请手动复制。');}
  }
  const ready=!!url||!!qr;
  return <dialog ref={dialog} className="backup-dialog share-dialog" aria-labelledby="share-title" onCancel={onClose}>
    <header><h2 id="share-title"><Link size={20}/>分享行程</h2><button autoFocus aria-label="关闭分享行程" onClick={onClose}><X size={20}/></button></header>
    <div className="share-trip-summary">
      <div><h3>{trip.tripName}</h3><p>{trip.days.length} 天<span>·</span>{stops.length} 站
        {showRoads&&statistics.complete&&<> · {formatDistance(statistics.distance)}</>}</p></div>
      {showRoads&&<RouteThumbnail snapshot={snapshot}/>}
    </div>
    <fieldset disabled={busy} className="share-fields"><legend>随路线分享</legend>
      {fields.map(([key,title])=><label key={key}>
        <input type="checkbox" checked={options[key]} disabled={key==='flights'&&!options.dates}
          onChange={e=>change(key,e.target.checked)}/>{title}
      </label>)}
    </fieldset>
    <div className="share-privacy"><p>收到的人可收藏和编辑副本。分享内容固定，无法撤回。</p>
      {!options.dates&&<p>隐藏日期时不分享航班。</p>}
      {options.budget&&<p>预算包含自填费用名称和金额。</p>}
    </div>
    {local&&<p className="share-note">本机链接仅能在这台电脑直接打开。其他设备可用新版「导入路线」识别。</p>}
    {url&&<label className="share-link-label">行程分享链接<textarea ref={field} aria-label="行程分享链接" value={url} readOnly rows={2} onFocus={e=>e.currentTarget.select()}/></label>}
    {qr&&<div className="share-qr"><QRCodeSVG value={qr} size={400} ref={svg=>{
        // Keep three whole pixels per module (including the quiet zone).
        if(svg){
          const pixels=svg.viewBox.baseVal.width*3;
          svg.setAttribute('width',String(pixels));
          svg.setAttribute('height',String(pixels));
        }
      }} level="M" marginSize={4} title="行程分享二维码"/></div>}
    {ready&&recalculates&&<p className="share-route-note">打开后将按分享的地点重新规划部分道路。</p>}
    {!stops.length&&<p role="alert">请至少保留一个分享地点。</p>}
    <div className="share-buttons">
      <button className="backup-primary" disabled={busy||!stops.length} onClick={url?copy:()=>generate()}>
        {url?<><Copy size={16}/>复制链接</>:<><Share2 size={16}/>生成分享链接</>}</button>
      <button disabled={busy||!stops.length} onClick={()=>qr?setQr(''):generate(true)}><QrCode size={16}/>{qr?'收起':'二维码'}</button>
      <button disabled={busy||!stops.length} onClick={download} title="导出行程文件" aria-label="导出行程文件"><Download size={16}/>文件</button>
    </div>
    {error&&<p className="backup-error" role="alert">{error}</p>}
    {message&&<p className="backup-message" role="status">{message}</p>}
  </dialog>;
}
