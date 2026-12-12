import { Camera, Mountain } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

export function SectionNav() {
  return <>
    <Link className="brand" to="/" aria-label="TravelMap 首页" title="TravelMap 0.2">
      <span className="brand-mark"><Mountain size={23}/></span>
      Travel<span>Map</span><small>去往心之所向</small>
    </Link>
    <nav className="section-nav" aria-label="板块切换">
      <NavLink to="/" end>旅行规划</NavLink>
      <NavLink to="/memories"><Camera size={16} aria-hidden="true"/>旅行记忆</NavLink>
    </nav>
  </>;
}
