import {Route} from 'lucide-react';
import type {TripSnapshot} from '../../stores/route-library-store';
import {dayColor} from '../../services/trip-days';
export function RouteThumbnail({snapshot}:{snapshot:TripSnapshot}){
  const lines=snapshot.trip.days.map((day,i)=>({color:dayColor(day,i),segments:snapshot.cache[day.id]?.route.segments.filter(s=>s.status==='ready')??[]}));const points=lines.flatMap(l=>l.segments.flatMap(s=>s.geometry));
  if(!points.length)return <span className="route-icon" aria-hidden="true"><Route size={19}/></span>;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=xs.reduce((a,b)=>Math.min(a,b),Infinity),maxX=xs.reduce((a,b)=>Math.max(a,b),-Infinity),minY=ys.reduce((a,b)=>Math.min(a,b),Infinity),maxY=ys.reduce((a,b)=>Math.max(a,b),-Infinity),scale=Math.min(270/Math.max(maxX-minX,.0001),90/Math.max(maxY-minY,.0001));
  return <svg className="route-thumbnail" viewBox="0 0 300 120" role="img" aria-label="路线道路缩略图"><rect width="300" height="120" fill="#ecf2e9"/>{lines.flatMap((line,i)=>line.segments.map((segment,j)=><polyline key={`${i}-${j}`} points={segment.geometry.map(([x,y])=>`${150+(x-(minX+maxX)/2)*scale},${60-(y-(minY+maxY)/2)*scale}`).join(' ')} fill="none" stroke={line.color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>))}</svg>;
}
