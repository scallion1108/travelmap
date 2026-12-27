import type { Camera, Coordinate, MapTheme, Place, RouteStrategy, DrivingRoute, POIMapState, ReverseGeocodeResult, RouteMapView } from '@travelmap/shared-types';
export interface MapProvider {
  initializeMap(container: HTMLElement): void;
  flyTo(camera: Partial<Camera>): void;
  fitBounds(bounds: [[number, number], [number, number]]): void;
  setMapStyle(theme: MapTheme): void;
  showRegionBoundary(regionId: string): void;
  updatePlaces(state: POIMapState): void;
  setPointPopup(point: Coordinate<'WGS84'> | null, content:HTMLElement, mode:'selection'|'custom'):void;
  setDrivingRoute(route:DrivingRoute|null,stale:boolean):void;
  setDailyRoutes(view:RouteMapView):void;
  fitRoutes(dayId:string|null):void;
  fitRoute():void;
  resize(): void;
  destroy(): void;
}
/** Phase 2/4 extension; no fake implementation in Phase 1. */
export interface PlanningMapProvider extends MapProvider {
  addMarker(place: Place): void; removeMarker(id: string): void; updateMarker(place: Place): void;
  drawRoute(route: DrivingRoute): void; clearRoute(): void;
}
export interface PlaceProvider {
  searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]>;
  getPlaceDetail(id: string, signal?: AbortSignal): Promise<Place>;
  reverseGeocode(point: Coordinate<'WGS84'>, signal?: AbortSignal): Promise<ReverseGeocodeResult>;
}
export interface RouteProvider {
  calculateDrivingRoute(points: [Place, Place], strategy: RouteStrategy, signal?: AbortSignal): Promise<DrivingRoute>;
  calculateMultiStopRoute(points: Place[], strategy: RouteStrategy, signal?: AbortSignal): Promise<DrivingRoute>;
}
export interface TransitProvider {
  calculateJourney(input: {origin: Place; destination: Place; departureTime: string}, signal?: AbortSignal): Promise<{source: string; updatedAt: string; dataKind: 'timetable' | 'realtime'; legs: {mode: string; departureTime: string; arrivalTime: string}[]}>;
}
