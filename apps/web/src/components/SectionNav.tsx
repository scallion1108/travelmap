import {createContext,useContext,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import { Camera, Mountain, Route } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

export const ToolsContext=createContext<HTMLElement|null>(null);

export function HeaderTools({children}:{children:ReactNode}){
  const host=useContext(ToolsContext);
  return host?createPortal(children,host):null;
}

export function SectionNav() {
  return <>
    <Link className="brand" to="/" aria-label="TravelMap 首页" title="TravelMap 0.3">
      <span className="brand-mark"><Mountain size={23}/></span>
      Travel<span>Map</span>
    </Link>
    <nav className="section-nav" aria-label="板块切换">
      <NavLink to="/" end viewTransition><Route size={16} aria-hidden="true"/>旅行规划</NavLink>
      <NavLink to="/memories" data-save-target="memories" viewTransition><Camera size={16} aria-hidden="true"/>旅行记忆</NavLink>
    </nav>
  </>;
}

export function PanelHeading({title}:{title:string}){
  return <div className="panel-heading">
    <h1>{title}</h1>
    <svg aria-hidden="true" viewBox="0 0 210 84" preserveAspectRatio="xMaxYMax meet" fill="none">
      <circle cx="142" cy="30" r="14" fill="#efb565"/>
      <path d="M0 84 61 42 72 47 103 18 136 47 170 32 210 51V84Z" fill="#bfdbcc"/>
      <path d="M82 38 103 18 122 35 111 31 106 35 100 29 94 35 91 33Z" fill="#fff" opacity=".9"/>
      <path d="M13 84 79 54 98 60 147 37 155 39 188 12 210 31V84Z" fill="#77ad99"/>
      <path d="m168 29 20-17 16 14-12-4-3 5-5-5-5 6-3-2Z" fill="#f3faf5"/>
      <path d="M32 84C79 57 115 78 157 56L210 35V84Z" fill="#347e6c"/>
      <path d="M110 84Q184 67 156 62T181 48" stroke="#e4f4e7" strokeWidth="1.7" strokeDasharray="4 4" strokeLinecap="round"/>
      <circle cx="181" cy="48" r="4" fill="#f4bd6e" stroke="white" strokeWidth="2"/>
      <path d="M48 28q4-1 7 3 1-5 6-6m-1-8q3-1 5 2 1-3 5-4" stroke="#629887" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  </div>;
}
