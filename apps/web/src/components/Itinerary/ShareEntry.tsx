import {useEffect, useState, type ReactNode} from 'react';
import {readShareLink} from '../../services/trip-share';
import {clearShareUrl, SHARE_PREFIX} from '../../services/share-url';
import {useRouteLibrary} from '../../stores/route-library-store';
import {useMapStore} from '../../stores/map-store';

export function ShareEntry({children}: {children: ReactNode}) {
  const [loading, setLoading] = useState(() => window.location.hash.startsWith(SHARE_PREFIX));
  const [error, setError] = useState('');
  useEffect(() => {
    let revision = 0;
    const open = async () => {
      const current = ++revision, hash = window.location.hash;
      setError('');
      if (!hash.startsWith(SHARE_PREFIX)) {
        if (useRouteLibrary.getState().viewingShared) useRouteLibrary.getState().returnToDraft();
        setLoading(false); return;
      }
      setLoading(true);
      try {
        const {snapshot, warnings} = await readShareLink(hash);
        if (current !== revision) return;
        if (!useRouteLibrary.getState().openShared(snapshot)) throw new Error(useRouteLibrary.getState().error);
        useMapStore.setState({panelOpen: true});
        if (warnings.length) useRouteLibrary.setState({message: warnings.join(' ')});
      } catch (e) {if (current === revision) setError(e instanceof Error ? e.message : '无法打开分享行程。');}
      finally {if (current === revision) setLoading(false);}
    };
    void open(); window.addEventListener('hashchange', open);
    return () => {revision++; window.removeEventListener('hashchange', open);};
  }, []);
  if (loading || error) return <main className="share-entry" aria-label="打开分享行程"><h1>TravelMap</h1>
    {loading ? <p role="status">正在打开分享行程…</p> : <><p role="alert">{error}</p><p>你原有的行程和收藏仍然保留。</p><button className="backup-primary" onClick={() => {clearShareUrl(); if (useRouteLibrary.getState().viewingShared) useRouteLibrary.getState().returnToDraft(); setError('');}}>返回我的地图</button></>}
  </main>;
  return children;
}
