import {useTripsStore} from '../stores/trips-store';
import { SectionNav } from '../components/SectionNav';
import {BackupDialog} from '../components/Itinerary/BackupDialog';
import { tripPlaces } from '../services/trip-catalog';
import { useEffect, useRef, useState } from 'react';
import { Download, ArrowDownLeft, ArrowUpRight, CarFront, Check, ChevronDown, ChevronLeft, ChevronRight, Compass, Expand, Info, Layers, LocateFixed, MapPin, Mountain, Route, Search, Shrink, SlidersHorizontal, TrainFront, X } from 'lucide-react';
import { regions } from '@travelmap/geo-utils';
import { MapCanvas } from '../components/Map/MapCanvas';
import { useMapStore } from '../stores/map-store';
import { usePlacesStore } from '../stores/places-store';
import { seedPlaces, LocalPlaceProvider } from '../services/places';
import { PlacePanel } from '../components/Itinerary/PlacePanel';
import { PlaceDetail } from '../components/PlaceDetail/PlaceDetail';
import { MapLegend } from '../components/Map/MapLegend';
import { PlaceSearch } from '../components/Map/PlaceSearch';

export function ExplorePage() {
  const s = useMapStore();
  const tripError = useTripsStore(s => s.error);
  const p = usePlacesStore();
  const allPlaces=tripPlaces(p);
  const currentPlace=allPlaces.find(place=>place.id===p.selectedId);
  const [layersOpen, setLayersOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const region = regions.find(r => r.id === s.region)!;
  const choosePlace=(id:string)=>{p.select(id,true);if(window.innerWidth<=760)useMapStore.setState({panelOpen:false});};
  useEffect(() => { const change = () => setFullscreen(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', change); return () => document.removeEventListener('fullscreenchange', change); }, []);
  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') {setLayersOpen(false);setModeOpen(false);setHelpOpen(false);p.select(null);} };
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close);
  }, [p.select]);
  const choose = (id: string) => {s.selectRegion(id);p.select(null);p.setTab('explore');};
  async function toggleFullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.current?.requestFullscreen(); }
    catch { setNotice('当前浏览器不允许全屏，可使用浏览器的 F11。'); }
  }
  return <div ref={root} className={`app ${s.panelOpen ? '' : 'panel-collapsed'}`}>
    <header className="topbar">
      <SectionNav/>
      <div className="header-right">
        <div className="mode-wrap">
          <button className="mode-button" aria-label="中国 · 自驾探索" aria-expanded={modeOpen} onClick={() => setModeOpen(!modeOpen)}>
            <CarFront size={16}/><span>中国 · 自驾探索</span><ChevronDown size={14}/>
          </button>
          {modeOpen && <div className="popover mode-menu"><strong><CarFront size={17}/>中国自驾 <Check size={16}/></strong><span><TrainFront size={17}/>日本公共交通 <small>开发中</small></span></div>}
        </div>
        <span className="phase-label">景点探索 · 本机保存</span>
        <button className="icon-button" aria-label="备份与恢复" title="备份与恢复" onClick={() => setBackupOpen(true)}><Download size={19}/></button>
        <button className="icon-button" aria-label="使用帮助" onClick={() => setHelpOpen(!helpOpen)}><Info size={19}/></button>
      </div>
    </header>
    <div className="workspace">
      <aside className="sidebar" aria-label="旅行面板" hidden={!s.panelOpen}>
        <div className="sidebar-top"><span className="eyebrow">YOUR NEXT ADVENTURE</span><h1>下一站，<br/>山川与自由。</h1><p>在地图上，发现属于你的远方。</p></div>
        <div className="panel-tabs" aria-label="旅行内容"><button className={p.tab==='explore'?'active':''} onClick={()=>p.setTab('explore')}><Compass size={15}/>探索</button><button className={p.tab==='plan'?'active':''} onClick={()=>p.setTab('plan')}><Route size={15}/>我的行程 <small>{p.stops.length}</small></button><button className={p.tab==='favorites'||p.tab==='routes'?'active':''} onClick={()=>p.setTab('favorites')}>我的收藏</button></div>
        <div className="sidebar-body">
          <PlacePanel/>
          {p.tab==='explore' && <>
          <div className="section-heading"><h2>从这里出发</h2><span>中国西南</span></div>
          <button className="region-hero" onClick={() => choose('southwest')}>
            <span className="contour contour-one"/><span className="contour contour-two"/><Mountain className="hero-mountain" size={112} strokeWidth={0.6}/>
            <span className="hero-tag">一场向山而行的旅行</span><strong>探索川 · 滇 · 藏</strong><span className="hero-bottom">打开辽阔，慢慢出发 <ArrowUpRight size={19}/></span>
          </button>
          <div className="section-heading region-heading"><h2>想去哪里？</h2><span>选择区域探索</span></div>
          <div className="region-list">{regions.slice(1).map((r, i) => <button key={r.id} className={`region-item ${s.region === r.id ? 'selected' : ''}`} onClick={() => choose(r.id)}><span className={`region-icon region-icon-${i}`}><Mountain size={20}/></span><span><strong>{r.name}</strong><small>{r.subtitle}</small></span>{s.region === r.id ? <Check size={17}/> : <ChevronRight size={16}/>}</button>)}</div>
          <div className="planning-note"><Route size={20}/><div><strong>好旅程，从探索开始</strong><p>点击地图气泡查看详情，收藏或加入行程。点击空白处可添加自己的地点。</p></div></div>
          </>}
        </div>
        <footer className="sidebar-footer"><span className="status-dot"/>慢一点，风景就在路上。<Mountain size={17}/></footer>
      </aside>
      <main className="map-area" aria-label="地图探索">
        <MapCanvas retry={retry}/>
        <button className="panel-toggle" aria-label={s.panelOpen ? '收起旅行面板' : '展开旅行面板'} aria-expanded={s.panelOpen} onClick={s.togglePanel}>{s.panelOpen ? <ChevronLeft size={17}/> : <ChevronRight size={17}/>}</button>
        <div className="map-top">
          <PlaceSearch places={allPlaces} onRegion={choose} onPlace={place=>{if(place.source==="amap")p.rememberOnline(place);choosePlace(place.id);}}/>
          <div className="region-chips">{regions.slice(1,4).map(r => <button key={r.id} className={s.region === r.id ? 'active' : ''} onClick={() => choose(r.id)}><Mountain size={14}/>{r.name}</button>)}</div>
        </div>
        <div className="map-title"><span>EXPLORE THE SOUTHWEST</span><h2>{region.name}<span> / 自驾探索</span></h2>{s.regionRevision > 0 && <div className="boundary-legend" aria-label="当前行政区划"><i/>{s.region === 'southwest' ? '四川省 · 云南省 · 西藏自治区' : `${region.name}${s.region === 'tibet' ? '自治区' : s.region === 'chongqing' ? '市' : '省'}`}<small>省级边界 · 2019</small></div>}</div>
        <div className="top-tools"><button className="map-tool" aria-label={fullscreen ? '退出全屏' : '全屏地图'} onClick={toggleFullscreen}>{fullscreen ? <Shrink size={19}/> : <Expand size={19}/>}</button></div>
        <div className="map-bottom-card"><Compass size={22}/><div><strong>在地图上，找到下一站</strong><span>点击景点查看 · 点击数字展开聚合 · 空白处选点</span></div></div>
        <div className="map-utility"><button className="map-tool" aria-label="回到川滇藏" onClick={() => {choose('southwest');setRetry(n => n+1);}}><LocateFixed size={19}/></button><button className={`map-tool ${layersOpen ? 'active' : ''}`} aria-label="地图图层" aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}><Layers size={19}/></button></div>
        {layersOpen && <section className="popover layers-panel" aria-label="地图样式"><div className="section-heading"><h2><SlidersHorizontal size={15}/>地图样式</h2><button aria-label="关闭图层" onClick={() => setLayersOpen(false)}><X size={16}/></button></div><div className="style-options">{(['light','standard'] as const).map(t => <button key={t} aria-pressed={s.theme === t} onClick={() => s.setTheme(t)}><span className={`style-preview ${t}`}><i/><i/><i/>{s.theme === t && <Check size={16}/>}</span><strong>{t === 'light' ? '浅色地图' : '标准地图'}</strong></button>)}</div><p>OpenStreetMap · 同一底图的不同视觉样式</p></section>}
        <div className="map-status" role="status"><span className={`status-dot ${s.status}`}/>{s.status === 'ready' ? '地图已就绪' : s.status === 'loading' ? '正在载入地图…' : '地图连接异常'}<span className="status-divider"/>缩放 {s.camera.zoom.toFixed(1)}</div>
        {s.error && <div className="error-banner" role="alert"><Info size={17}/><span>{s.error}</span><button onClick={() => {s.setStatus('loading');setRetry(n=>n+1);}}>重试</button></div>}
        <MapLegend/>
        {currentPlace&&!p.temporarySelection&&<PlaceDetail key={currentPlace.id} place={currentPlace}/>}
      </main>
    </div>
    {backupOpen && <BackupDialog onClose={() => setBackupOpen(false)}/>}
    {helpOpen && <div className="dialog-shade" onClick={() => setHelpOpen(false)}><section role="dialog" aria-modal="true" aria-label="使用帮助" className="help-dialog" onClick={e => e.stopPropagation()}><button autoFocus className="close-card" aria-label="关闭帮助" onClick={() => setHelpOpen(false)}><X size={20}/></button><Compass size={32}/><h2>从一张地图开始</h2><p>拖动地图探索区域，滚动鼠标缩放；按住鼠标右键拖动，可旋转和倾斜地图。点击指南针恢复朝北。</p><p>点击景点气泡查看详情、收藏或加入行程。点击聚合数字放大展开；点击空白处可添加目的地、住宿或途经点。</p><div className="help-note">当前提供首批地点探索和本机行程草稿，自动保存在此浏览器。已配置在线服务时支持高德地点搜索和地址反查。行程支持多日安排、跨日移动和每天独立驾车路线。云同步尚未接入。</div><button className="primary-button" onClick={() => setHelpOpen(false)}>开始探索 <ArrowUpRight size={17}/></button></section></div>}
    {tripError && p.tab!=='plan' && <div className="notice" role="alert">{tripError}</div>}
    {p.storageError&&<div className="notice" role="alert">本机存储不可用，本次修改尚未保存，请勿关闭页面。</div>}
    {notice && <button className="notice" onClick={() => setNotice('')}>{notice} <X size={15}/></button>}
  </div>;
}

