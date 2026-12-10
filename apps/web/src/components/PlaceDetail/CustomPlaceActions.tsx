import { useId, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Place } from '@travelmap/shared-types';
import { usePlacesStore } from '../../stores/places-store';

/** Shared by catalog rows and details; identity always comes from the place ID. */
export function CustomPlaceActions({place}:{place:Place}) {
  const [mode,setMode]=useState<'idle'|'rename'|'delete'>('idle');
  const [name,setName]=useState(place.name);
  const inputId=useId(),renameButton=useRef<HTMLButtonElement>(null),deleteButton=useRef<HTMLButtonElement>(null);
  const readOnly=usePlacesStore(s=>s.readOnly);
  const rename=usePlacesStore(s=>s.renameCustom),remove=usePlacesStore(s=>s.deleteCustom);
  const close=()=>{const trigger=mode==='rename'?renameButton:deleteButton;setMode('idle');requestAnimationFrame(()=>trigger.current?.focus());};
  if(readOnly||place.source!=='user')return null;
  return <div className="custom-place-actions" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'&&mode!=='idle'){e.stopPropagation();close();}}}>
    {mode==='idle'?<div className="custom-place-tools">
      <button ref={renameButton} aria-label={`重命名${place.name}`} onClick={()=>{setName(place.name);setMode('rename');}}><Pencil size={13}/>重命名</button>
      <button ref={deleteButton} className="delete-custom" aria-label={`删除${place.name}`} onClick={()=>setMode('delete')}><Trash2 size={13}/>删除</button>
    </div>:mode==='rename'?<form className="custom-place-editor" onSubmit={e=>{e.preventDefault();if(rename(place.id,name))close();}}>
      <label htmlFor={inputId}>地点名称</label>
      <input id={inputId} autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)} onFocus={e=>e.target.select()}/>
      <div><button type="submit" disabled={!name.trim()}>保存名称</button><button type="button" onClick={close}>取消</button></div>
    </form>:<div className="custom-place-delete" role="group" aria-label={`确认删除${place.name}`}>
      <p>删除“{place.name}”？将同时从所有旅行日的行程和收藏中移除。</p>
      <div><button className="delete-custom" onClick={()=>remove(place.id)}>确认删除</button><button autoFocus onClick={close}>取消</button></div>
    </div>}
  </div>;
}
