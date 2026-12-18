import {CountedHeading} from './CountedHeading';
import {PlanningGuide} from './PlanningGuide';
import {useEffect,useRef,useState} from 'react';
import {Ellipsis} from 'lucide-react';
import {sameContent,similarRoute} from '../../services/route-drafts';
import {useMemories,chooseAlbum} from '../../memories/store';
import {useNavigate} from 'react-router-dom';
import {useTripsStore} from '../../stores/trips-store';
import {usePlacesStore} from '../../stores/places-store';
import {RouteCardHeader} from './FavoriteRoutes';
import {ToMemory} from './ToMemory';

export function PlansCenter(){
  const target=usePlacesStore(s=>s.planTarget);
  const setTab=usePlacesStore(s=>s.setTab);
  const {plans:all,activeTripId,activate,remove,rename}=useTripsStore();
  const plans=all.filter(plan=>plan.sourceFavoriteId);
  const [menu,setMenu]=useState('');
  const [action,setAction]=useState<'rename'|'delete'|null>(null);
  const [name,setName]=useState('');
  const navigate=useNavigate();
  const albums=useMemories(s=>s.data.albums);
  useEffect(()=>{void useMemories.getState().initialize();},[]);
  const added=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(target)added.current?.scrollIntoView({block:'nearest',behavior:'smooth'});
  },[target]);
  return <section className="favorites-center plan-library" aria-label="旅行计划列表">
    <div className="section-heading"><CountedHeading title="旅行计划" count={plans.length}/></div>
    <section className="favorite-routes" aria-label="可编辑计划">
      {!plans.length&&<PlanningGuide section="plans"/>}
      {plans.map(plan=>{
        const t=plan.trip;
        const album=albums.filter(a=>a.linkedTripId===t.tripId&&a.route).at(-1);
        const duplicate=plans.find(other=>other!==plan&&(
          other.sourceTripId&&other.sourceTripId===plan.sourceTripId||
          ((!other.sourceTripId||!plan.sourceTripId)&&similarRoute(t,other.trip))));
        const isTarget=!!target&&plan.sourceTripId===target;
        return <article className="favorite-route-card" key={t.tripId} ref={isTarget?added:null}
          data-target={isTarget}>
          <RouteCardHeader snapshot={plan} name={t.tripName} label="打开计划" onOpen={()=>activate(t.tripId)}
            date={t.startDate&&t.startDate.replaceAll('-','/')+' 出发'} status={t.tripId===activeTripId?'当前计划':undefined}/>
          {duplicate&&<p className="draft-warning">与「{duplicate.trip.tripName}」{sameContent(plan,duplicate)?'内容相同':'路线相似'}，请核对。</p>}
          <div className="plan-actions">
            <button className="edit-plan" onClick={()=>activate(t.tripId)}>编辑计划</button>
            <ToMemory snapshot={plan} name={t.tripName}/>
            <button className="edit-plan" aria-label="更多计划操作" aria-expanded={menu===t.tripId} onClick={()=>{setAction(null);setMenu(menu===t.tripId?'':t.tripId);}}><Ellipsis size={16}/></button>
          </div>
          {album&&<div className="draft-actions"><button onClick={()=>{
            chooseAlbum(album.id);useMemories.setState({view:'map',onlyAlbum:true});navigate('/memories');
          }}>查看旅行记忆 · {album.name}</button></div>}
          {menu===t.tripId&&(!action?<div className="draft-more">
            <button onClick={()=>{setName(t.tripName);setAction('rename');}}>重命名计划</button>
            <button onClick={()=>setAction('delete')}>删除计划</button>
          </div>:action==='delete'?<div className="draft-prompt" role="group" aria-label="删除计划确认">
            <p>删除计划「{t.tripName}」？草稿和旅行记忆会保留。</p>
            <button className="danger" onClick={()=>{if(remove(t.tripId)){setMenu('');setTab('plans');}}}>确认删除计划</button>
            <button onClick={()=>setMenu('')}>取消</button>
          </div>:<form className="draft-prompt" onSubmit={e=>{e.preventDefault();if(rename(t.tripId,name))setMenu('');}}>
            <input aria-label="计划名称" autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)}/>
            <button disabled={!name.trim()}>保存名称</button><button type="button" onClick={()=>setMenu('')}>取消</button>
          </form>)}
        </article>;
      })}
    </section>
  </section>;
}
