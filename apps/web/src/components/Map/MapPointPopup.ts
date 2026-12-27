import { Marker, Popup, type Map } from 'maplibre-gl';
import type { Coordinate } from '@travelmap/shared-types';
/** Keep the same popup when a temporary point becomes a custom route stop. */
export class MapPointPopup {
  private marker?: Marker;
  private popup: Popup;
  private observer: ResizeObserver;
  constructor(private map:Map,point:Coordinate<'WGS84'>,content:HTMLElement) {
    this.popup=new Popup({closeButton:false,closeOnClick:false,focusAfterOpen:false,maxWidth:'300px',offset:26,className:'map-selection-popup'})
      .setDOMContent(content).setLngLat([point.longitude,point.latitude]).addTo(map);
    this.observer=new ResizeObserver(()=>this.popup.setLngLat(this.popup.getLngLat()));
    this.observer.observe(content);
  }
  update(point:Coordinate<'WGS84'>,mode:'selection'|'custom'){
    this.popup.setLngLat([point.longitude,point.latitude]);
    if(mode==='custom'){
      this.marker?.remove();
      this.marker=undefined;
      return;
    }
    if(!this.marker)this.marker=this.createCrosshair(point);
    this.marker.setLngLat([point.longitude,point.latitude]);
    const el=this.marker.getElement();
    el.dataset.longitude=String(point.longitude);
    el.dataset.latitude=String(point.latitude);
  }
  private createCrosshair(point:Coordinate<'WGS84'>){
    const element=document.createElement('div');element.className='temporary-selection-marker';
    element.setAttribute('aria-label','临时地图选点准星');element.setAttribute('role','img');
    element.innerHTML='<span class="selection-pulse"></span><span class="selection-center"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></svg></span>';
    const marker=new Marker({element,anchor:'center',draggable:false}).setLngLat([point.longitude,point.latitude]).addTo(this.map);
    element.setAttribute('tabindex','-1');
    return marker;
  }
  destroy(){this.observer.disconnect();this.marker?.remove();this.popup.remove();}
}
