import {AccountControl} from '../account/AccountControl';
import {useEffect,useLayoutEffect,useState} from 'react';
import {Navigate,useLocation} from 'react-router-dom';
import {MapContext,WorkspaceMap} from '../services/workspace-map';
import {ExplorePage} from '../pages/ExplorePage';
import {MemoriesPage} from '../memories/MemoriesPage';
import {ShareEntry} from './Itinerary/ShareEntry';
import {SectionNav,ToolsContext} from './SectionNav';
import {SaveGuide} from './SaveGuide';
import './workspace.css';

export function Workspace(){
  const {pathname}=useLocation();
  const memories=pathname==='/memories'||pathname==='/memories/';
  const [map]=useState(()=>new WorkspaceMap());
  const [tools,setTools]=useState<HTMLDivElement|null>(null);
  const [visitedBoth,setVisitedBoth]=useState(false);
  const [initial]=useState(memories);
  useEffect(()=>{if(initial!==memories)setVisitedBoth(true);},[initial,memories]);
  useLayoutEffect(()=>()=>map.destroy(),[map]);
  if(!memories&&pathname!=='/')return <Navigate to="/" replace/>;
  return <MapContext.Provider value={map}>
    <div className="travel-shell" data-section={memories?'memories':'plan'}>
      <SaveGuide/>
      <header className="topbar">
        <SectionNav/>
        <div className="workspace-tools" ref={setTools}/>
        <AccountControl/>
      </header>
      <ToolsContext.Provider value={tools}>
        {(visitedBoth||!initial||!memories)&&<div className="travel-section" hidden={memories}>
          <ShareEntry><ExplorePage active={!memories}/></ShareEntry>
        </div>}
        {(visitedBoth||initial||memories)&&<div className="travel-section" hidden={!memories}>
          <MemoriesPage active={memories}/>
        </div>}
      </ToolsContext.Provider>
    </div>
  </MapContext.Provider>;
}
