import {SaveStatus} from '../components/Itinerary/StorageStatus';
import {useTripsStore} from '../stores/trips-store';
import {HeaderTools} from '../components/SectionNav';
import {ImportRouteButton} from '../components/Itinerary/ImportRoute';
import {JourneyEntry} from '../components/Itinerary/JourneyEntry';
import {JourneyTools} from '../components/Itinerary/JourneyTools';
import {FlightFinder} from '../components/Itinerary/FlightFinder';
import {BudgetButton} from '../components/Itinerary/TripBudget';
import '../components/Itinerary/editor.css';
import {BackupDialog} from '../components/Itinerary/BackupDialog';
import { tripPlaces } from '../services/trip-catalog';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Download, ArrowDownLeft, ArrowUpRight, CarFront, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, FolderOpen, Info, Layers, LocateFixed, MapPin, Mountain, Route, Search, Star, SlidersHorizontal, TrainFront, X } from 'lucide-react';
import { regions } from '@travelmap/geo-utils';
import {FullscreenControl} from '../components/Map/FullscreenControl';
import { MapCanvas } from '../components/Map/MapCanvas';
import { useMapStore } from '../stores/map-store';
import { usePlacesStore } from '../stores/places-store';
import { seedPlaces, LocalPlaceProvider } from '../services/places';
import { PlacePanel } from '../components/Itinerary/PlacePanel';
import { MapLegend } from '../components/Map/MapLegend';
import { PlaceSearch } from '../components/Map/PlaceSearch';

export function ExplorePage({active}:{active:boolean}) {
  const s = useMapStore();
  const tripError = useTripsStore(s => s.error);
  const p = usePlacesStore();
  const content=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const panel=content.current;
    if(!panel)return;
    panel.scrollTop=0;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const fade=panel.animate([{opacity:.3},{opacity:1}],{duration:190,easing:'ease-out'});
    return ()=>fade.cancel();
  },[p.tab,p.tab==='plan'?p.tripId:null,p.tab==='plan'?p.routeViewMode:null,p.tab==='plan'?p.activeDayId:null]);
  const allPlaces=tripPlaces(p);
  const [layersOpen, setLayersOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const region = regions.find(r => r.id === s.region)!;
  const choosePlace=(id:string)=>{p.select(id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  useEffect(() => {
    if(!active){setLayersOpen(false);setHelpOpen(false);setModeOpen(false);return;}
    const close = (e: KeyboardEvent) => {
      if(e.key!=='Escape'||document.querySelector('.date-control [aria-expanded="true"]'))return;
      setLayersOpen(false);setModeOpen(false);setHelpOpen(false);p.select(null);
    };
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close);
  }, [p.select,active]);
  const choose = (id: string) => {s.selectRegion(id);p.select(null);p.setTab('explore');};
  return <div className={`app ${s.panelOpen ? '' : 'panel-collapsed'}`}>
    {active&&<HeaderTools>
      <div className="header-right">
        <div className="mode-wrap">
          <button className="mode-button" aria-label="中国 · 自驾探索" aria-expanded={modeOpen} onClick={() => setModeOpen(!modeOpen)}>
            <CarFront size={16}/><span>中国 · 自驾探索</span><ChevronDown size={14}/>
          </button>
          {modeOpen && <div className="popover mode-menu"><strong><CarFront size={17}/>中国自驾 <Check size={16}/></strong><span><TrainFront size={17}/>日本公共交通 <small>开发中</small></span></div>}
        </div>
        <SaveStatus onBackup={()=>setBackupOpen(true)}/>
        <button className="icon-button" aria-label="备份与恢复" title="备份与恢复" onClick={() => setBackupOpen(true)}><Download size={16}/><span className="memory-backup-label">备份</span></button>
        <button className="icon-button" aria-label="使用帮助" onClick={() => setHelpOpen(!helpOpen)}><Info size={19}/></button>
      </div>
    </HeaderTools>}
    <div className="workspace">
      <aside className="sidebar" aria-label="旅行面板" hidden={!s.panelOpen}>
        <JourneyEntry active={active}/>
        <div className="panel-tabs" aria-label="旅行内容">
          <button className={p.tab==='explore'?'active':''} onClick={()=>p.setTab('explore')}><Compass size={15}/>探索</button>
          <button data-save-target="drafts" className={p.tab==='routes'?'active':''} onClick={()=>p.setTab('routes')}><FolderOpen size={15}/>草稿</button>
          <button data-save-target="plans" className={p.tab==='plans'?'active':''} onClick={()=>p.setTab('plans')}><Route size={15}/>计划</button>
          <button data-save-target="favorites" className={p.tab==='favorites'?'active':''} onClick={()=>p.setTab('favorites')}><Star size={15}/>收藏</button>
        </div>
        <div className="sidebar-body" ref={content}>
          {p.tab==='explore'&&!p.nearbyPoint&&<ImportRouteButton/>}
          <PlacePanel/>
          {p.tab==='explore' && <>
          <div className="section-heading"><h2>从这里出发</h2><span>中国西南</span></div>
          <button className="region-hero" onClick={() => choose('southwest')}>
            <span className="contour contour-one"/><span className="contour contour-two"/><Mountain className="hero-mountain" size={112} strokeWidth={0.6}/>
            <strong>探索川 · 滇 · 藏</strong><span className="hero-bottom"><ArrowUpRight size={19}/></span>
          </button>
          <div className="section-heading region-heading"><h2>选择区域</h2></div>
          <div className="region-list">{regions.slice(1).map((r, i) => <button key={r.id} className={`region-item ${s.region === r.id ? 'selected' : ''}`} onClick={() => choose(r.id)}><span className={`region-icon region-icon-${i}`}><Mountain size={20}/></span><span><strong>{r.name}</strong><small>{r.subtitle}</small></span>{s.region === r.id ? <Check size={17}/> : <ChevronRight size={16}/>}</button>)}</div>
          </>}
        </div>
        {p.tab==='plan'&&<div className="trip-dock" role="group" aria-label="行程工具" key={p.tripId}>
          <FlightFinder/><JourneyTools/><BudgetButton/>
        </div>}
      </aside>
      <main className="map-area" aria-label="地图探索">
        <MapCanvas retry={retry} active={active}/>
        <button className="panel-toggle" aria-label={s.panelOpen ? '收起旅行面板' : '展开旅行面板'} aria-expanded={s.panelOpen} onClick={s.togglePanel}>{s.panelOpen ? <ChevronLeft size={17}/> : <ChevronRight size={17}/>}</button>
        <div className="map-top">
          <PlaceSearch places={allPlaces} onRegion={choose} onPlace={place=>{if(place.source==="amap")p.rememberOnline(place);choosePlace(place.id);}}/>
          <div className="region-chips">{regions.slice(1,4).map(r => <button key={r.id} className={s.region === r.id ? 'active' : ''} onClick={() => choose(r.id)}><Mountain size={14}/>{r.name}</button>)}</div>
        </div>
        <div className="map-title"><h2>{region.name}</h2>{s.regionRevision > 0 && <div className="boundary-legend" aria-label="当前行政区划"><i/>{s.region === 'southwest' ? '四川省 · 云南省 · 西藏自治区' : `${region.name}${s.region === 'tibet' ? '自治区' : s.region === 'chongqing' ? '市' : '省'}`}<small>省级边界 · 2019</small></div>}</div>
        <FullscreenControl/>
        <div className="map-utility"><button className="map-tool" aria-label="回到川滇藏" onClick={() => {choose('southwest');setRetry(n => n+1);}}><LocateFixed size={19}/></button><button className={`map-tool ${layersOpen ? 'active' : ''}`} aria-label="地图图层" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Layers size={19}/></button></div>
        {layersOpen && <section className="popover layers-panel" aria-label="地图样式"><div className="section-heading"><h2><SlidersHorizontal size={15}/>地图样式</h2><button aria-label="关闭图层" onClick={() => setLayersOpen(false)}><X size={16}/></button></div><div className="style-options">{(['light','standard'] as const).map(t => <button key={t} aria-pressed={s.theme === t} onClick={() => s.setTheme(t)}><span className={`style-preview ${t}`}><i/><i/><i/>{s.theme === t && <Check size={16}/>}</span><strong>{t === 'light' ? '浅色地图' : '标准地图'}</strong></button>)}</div><p>OpenStreetMap · 同一底图的不同视觉样式</p></section>}
        <div className="map-status" role="status"><span className={`status-dot ${s.status}`}/>{s.status === 'ready' ? '地图已就绪' : s.status === 'loading' ? '正在载入地图…' : '地图连接异常'}<span className="status-divider"/>缩放 {s.camera.zoom.toFixed(1)}</div>
        {s.error && <div className="error-banner" role="alert"><Info size={17}/><span>{s.error}</span><button onClick={() => {s.setStatus('loading');setRetry(n=>n+1);}}>重试</button></div>}
        <MapLegend/>
      </main>
    </div>
    {backupOpen && <BackupDialog onClose={() => setBackupOpen(false)}/>}
    {helpOpen && <div className="dialog-shade" onClick={() => setHelpOpen(false)}><section role="dialog" aria-modal="true" aria-label="使用帮助" className="help-dialog" onClick={e => e.stopPropagation()}><button autoFocus className="close-card" aria-label="关闭帮助" onClick={() => setHelpOpen(false)}><X size={20}/></button><Compass size={32}/><h2>从一张地图开始</h2><p>拖动地图探索区域，滚动鼠标缩放；按住鼠标右键拖动，可旋转和倾斜地图。点击指南针恢复朝北。</p><p>点击景点气泡查看详情、收藏或加入行程。点击聚合数字放大展开；点击空白处可添加目的地、住宿或途经点。</p><div className="help-note">登录后自动同步行程、草稿、计划和收藏。点击右上角头像可查看同步状态。游客数据和照片只保存在此浏览器。</div><button className="primary-button" onClick={() => setHelpOpen(false)}>开始探索 <ArrowUpRight size={17}/></button></section></div>}
    {tripError && p.tab!=='plan' && <div className="notice" role="alert">{tripError}</div>}
    {p.storageError&&<div className="notice" role="alert">本机存储不可用，本次修改尚未保存，请勿关闭页面。</div>}
  </div>;
}

