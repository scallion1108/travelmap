import {useState} from 'react';
import {ArrowRight, Star, Waypoints} from 'lucide-react';
import {sameContent} from '../../services/route-drafts';
import {clearShareUrl} from '../../services/share-url';
import {useRouteLibrary, type TripSnapshot} from '../../stores/route-library-store';
import {useTripsStore} from '../../stores/trips-store';
import {showSaveGuide} from '../SaveGuide';
import {RouteCardHeader} from './FavoriteRoutes';

function UseRoute({snapshot}:{snapshot:TripSnapshot}){
  const draft=useRouteLibrary(s=>s.favorites.find(d=>d.snapshot.sharedOrigin===snapshot.trip.tripId));
  const save=useTripsStore(s=>s.saveSharedCopy);
  function useCopy(button:HTMLElement,another=false){
    const from=button.getBoundingClientRect();
    if(save(snapshot,another)&&(!draft||another))showSaveGuide('route',from);
  }
  return <>
    <button className="use-route" onClick={e=>useCopy(e.currentTarget)}>
      {draft?'继续编辑草稿':'使用此路线'}<ArrowRight size={16}/>
    </button>
    {draft&&<button className="another-copy" onClick={e=>useCopy(e.currentTarget,true)}>另建一份草稿</button>}
  </>;
}

export function ShareActions({snapshot}:{snapshot:TripSnapshot}){
  const library=useRouteLibrary();
  const [keep,setKeep]=useState(false);
  const saved=library.bookmarks.find(item=>item.tripId===snapshot.trip.tripId);
  const changed=saved&&!sameContent(saved.snapshot,snapshot);
  function save(button:HTMLElement){
    const from=button.getBoundingClientRect();
    if(library.bookmark(snapshot,!!saved))showSaveGuide('shared',from);
  }
  return <>
    {changed&&!keep&&<div className="draft-prompt" role="group" aria-label="收藏版本">
      <p>这份行程与收藏版本不同。更新收藏不会修改你的草稿。</p>
      <button onClick={e=>save(e.currentTarget)}>更新收藏</button>
      <button onClick={()=>setKeep(true)}>保留原版</button>
    </div>}
    <div className="shared-actions">
      <button aria-pressed={!!saved} onClick={e=>saved?library.unbookmark(saved.id):save(e.currentTarget)}
        title={saved?'取消路线收藏':'保存到收藏 · 路线收藏'}>
        <Star size={16} fill={saved?'currentColor':'none'}/>{saved?'已收藏':'收藏路线'}
      </button>
      <UseRoute snapshot={snapshot}/>
    </div>
  </>;
}

export function SharedRoutes(){
  const library=useRouteLibrary(), trips=useTripsStore();
  function preview(snapshot:TripSnapshot){
    if(library.openShared(snapshot))clearShareUrl();
  }
  return <section className="favorite-routes plan-library" aria-label="分享路线列表">
    {!library.bookmarks.length&&<div className="shared-empty">
      <Waypoints size={26}/><strong>还没有收藏路线</strong>
      <span>导入好友分享的路线，点击「收藏路线」。</span>
    </div>}
    {(library.error||trips.error)&&<p role="alert" className="route-error">{library.error||trips.error}</p>}
    {library.bookmarks.map(({id,snapshot,favoriteName,favoritedAt})=>
      <article className="favorite-route-card" key={id}>
        <RouteCardHeader snapshot={snapshot} name={favoriteName} label="查看路线" onOpen={()=>preview(snapshot)}
          date={new Date(favoritedAt).toLocaleDateString('zh-CN')+' 收藏'} status="来自分享"/>
        <div className="shared-actions">
          <button onClick={()=>preview(snapshot)}>查看路线</button>
          <UseRoute snapshot={snapshot}/>
          <button className="unbookmark" aria-label={'取消收藏路线'+favoriteName} title="取消路线收藏" onClick={()=>library.unbookmark(id)}><Star size={16} fill="currentColor"/></button>
        </div>
      </article>)}
  </section>;
}
