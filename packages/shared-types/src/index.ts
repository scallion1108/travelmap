export type CoordinateSystem = 'WGS84' | 'GCJ-02' | 'BD-09';
export type Coordinate<C extends CoordinateSystem = CoordinateSystem> = { longitude: number; latitude: number; coordinateSystem: C };
export type MapTheme = 'light' | 'standard';
export type Camera = { center: Coordinate<'WGS84'>; zoom: number; bearing: number; pitch: number };
export type PlaceCategory = 'nature' | 'lake' | 'old-town' | 'viewpoint' | 'culture' | 'hotel' | 'restaurant' | 'fuel' | 'charging' | 'hospital' | 'transport';
export interface Place { originalCoordinate?: Coordinate<'GCJ-02'>; coordinateConversion?: 'gcj02-iterative-approx'; addressProvider?: 'amap'; id: string; name: string; coordinate: Coordinate<'WGS84'>; address: string; category: PlaceCategory; source: string; sourceId: string; sourceUrl?: string; updatedAt: string; fetchedAt?: string; sourceRevision?: number; coordinateRole?: 'representative' | 'user-picked'; description?: string; image?: {url: string; author: string; license: string; licenseUrl?: string; sourceUrl: string} | null }
export type DestinationRole = 'visit' | 'lodging' | 'waypoint';
export type PlaceOrigin = 'scenic' | 'custom';
export interface ReverseGeocodeResult {coordinate:Coordinate<'WGS84'>;address:string;nearby:{name:string;address:string}[];provider:'amap';updatedAt:string}
export interface TemporarySelection { coordinate: Coordinate<'WGS84'>; isTemporary: true; requestId:string; addressStatus: 'loading'|'ready'|'error'|'unavailable'; result?:ReverseGeocodeResult; message?:string }
export interface FlightTiming {start:string;pickup:number;stay:number;lead:number}
export interface Rental {endDayId:string;pickup:string;dropoff:string;from:string;to:string;rate:number;fee:number}
export interface Stay {bookingId:string;rooms:number;rate:number;nightCents?:number}
export interface PlanDay { id: string; color?:string;flightTiming?:FlightTiming;rental?:Rental }
export interface PlanStop { placeId: string; role: DestinationRole; dayId?: string; stay?:Stay;visitMinutes?:number;carryOver?:boolean }
export interface POIMapState { draggableId?:string; days?:PlanDay[]; viewMode?:RouteViewMode; dayId?: string; places: Place[]; stops: PlanStop[]; selectedId: string | null; category: PlaceCategory | 'all'; favoritesOnly: boolean; favorites: string[] }
export type TravelMode = 'china-driving' | 'japan-transit';
export interface Destination { id: string; place: Place; order: number; dayId: string; stayMinutes: number; role: 'visit' | 'lodging' | 'waypoint' }
export interface TripDay { id: string; tripId: string; date: string; order: number; destinations: Destination[] }
export interface Trip { id: string; userId?: string; name: string; startDate?: string; endDate?: string; region: string; travelMode: TravelMode; days: TripDay[] }
export type RouteStrategy = 'recommended' | 'highway' | 'avoid-highway' | 'less-tolls' | 'avoid-congestion';
export interface RoutingPoint {id:string;name:string;coordinate:Coordinate<'WGS84'>}
export interface RouteSegment { tollYuan?: number; id: string; originId: string; destinationId: string; originName:string;destinationName:string;status:'ready'|'unavailable';distanceMeters: number|null; durationSeconds: number|null; geometry: [number, number][]; roads: string[];warnings:string[];error?:string;updatedAt:string }
export interface DrivingRoute { id: string; dayId: string; strategy: RouteStrategy; segments: RouteSegment[]; totalDistanceMeters: number; totalDurationSeconds: number; complete:boolean;coordinateSystem: 'WGS84'; updatedAt: string; provider: string }

export type RouteViewMode='overview'|'day';
export interface DailyRouteCache {inputKey:string;route:DrivingRoute}
export interface RouteMapEntry {dayId:string;color:string;route:DrivingRoute|null;stale:boolean}
export interface RouteMapView {entries:RouteMapEntry[];selectedDayId:string|null}
