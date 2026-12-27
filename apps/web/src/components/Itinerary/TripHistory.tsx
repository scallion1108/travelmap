import {useEffect,useRef,useState} from 'react';
import {Check,History,Redo2,Undo2,X} from 'lucide-react';
import {useTripHistory} from '../../stores/trip-history';
import {usePlacesStore} from '../../stores/places-store';

export function TripHistory({active}:{active:boolean}){
  const {edits,cursor,undo,redo}=useTripHistory();
  const [open,setOpen]=useState(false);
  const before=edits[cursor-1],after=edits[cursor];
  useEffect(()=>{
    if(!active)return;
    function shortcut(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey))return;
      const key=e.key.toLowerCase();
      if(key!=='z'&&!(key==='y'&&!e.shiftKey))return;
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||
        e.target.closest('input,textarea,select,[role="textbox"]')))return;
      if(document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')||
        CSS.supports('selector(:popover-open)')&&document.querySelector(':popover-open'))return;
      const p=usePlacesStore.getState();
      if(p.readOnly||!['plan','explore'].includes(p.tab))return;
      e.preventDefault();
      if(e.repeat)return;
      if(e.shiftKey||key==='y')redo();else undo();
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[active,undo,redo]);
  return <div className="history-tools" role="group" aria-label="行程编辑记录">
    <button aria-label="撤销" title={'撤销'+(before?.label??'')+' (Ctrl+Z)'} disabled={!before} onClick={undo}><Undo2/></button>
    <button aria-label="重做" title={'重做'+(after?.label??'')+' (Ctrl+Shift+Z)'} disabled={!after} onClick={redo}><Redo2/></button>
    <button aria-label="编辑历史" title="编辑历史" disabled={!edits.length} onClick={()=>setOpen(true)}><History/></button>
    {open&&active&&edits.length>0&&<HistoryDialog close={()=>setOpen(false)}/>}
  </div>;
}

function HistoryDialog({close}:{close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const {edits,cursor,go}=useTripHistory();
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    dialog.querySelector('[aria-current="step"]')?.scrollIntoView({block:'nearest'});
    return ()=>dialog.close();
  },[]);
  return <dialog className="history-dialog" ref={ref} onCancel={close} aria-label="编辑历史">
    <header><History size={19}/><h2>编辑历史</h2>
      <button aria-label="关闭编辑历史" onClick={close}><X/></button>
    </header>
    <p>点击回到任一步，保留最近 30 步。刷新或切换行程后清空。</p>
    <div className="history-steps">
      {Array.from({length:edits.length+1},(_,i)=>{
        const position=edits.length-i,item=edits[position-1];
        const snapshot=item?.after??edits[0].before;
        return <button key={position} aria-current={position===cursor?'step':undefined}
          onClick={()=>{go(position);close();}}>
          <span><strong>{item?.label??'记录起点'}</strong>
            <small>{snapshot.days.length} 天 · {snapshot.stops.length} 站</small></span>
          <time>{item&&new Date(item.at).toLocaleTimeString('zh-CN',{hour12:false})}</time>
          {position===cursor&&<Check size={16}/>}
        </button>;
      })}
    </div>
  </dialog>;
}
