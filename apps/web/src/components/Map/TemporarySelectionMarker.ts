import { Marker, Popup, type Map } from 'maplibre-gl';
import type { Coordinate } from '@travelmap/shared-types';
/** One DOM marker for the temporary state, never part of the trip/POI sources. */
export class TemporarySelectionMarker {
  private marker: Marker;
  private popup: Popup;
  private observer: ResizeObserver;
  constructor(map:Map,point:Coordinate<'WGS84'>,content:HTMLElement) {
    const element=document.createElement('div');element.className='temporary-selection-marker';
    element.setAttribute('aria-label','临时地图选点准星');element.setAttribute('role','img');
    element.innerHTML='<span class="selection-pulse"></span><span class="selection-center"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></svg></span>';
    this.marker=new Marker({element,anchor:'center',draggable:false}).setLngLat([point.longitude,point.latitude]).addTo(map);
    element.setAttribute('tabindex','-1');
    this.popup=new Popup({closeButton:false,closeOnClick:false,focusAfterOpen:false,maxWidth:'300px',offset:26,className:'map-selection-popup'}).setDOMContent(content).setLngLat([point.longitude,point.latitude]).addTo(map);
    this.observer=new ResizeObserver(()=>this.popup.setLngLat(this.marker.getLngLat()));this.observer.observe(content);
    this.update(point);
  }
  update(point:Coordinate<'WGS84'>){this.marker.setLngLat([point.longitude,point.latitude]);this.popup.setLngLat([point.longitude,point.latitude]);const el=this.marker.getElement();el.dataset.longitude=String(point.longitude);el.dataset.latitude=String(point.latitude);}
  destroy(){this.observer.disconnect();this.marker.remove();this.popup.remove();}
}
