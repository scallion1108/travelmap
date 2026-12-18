export type Position={longitude:number;latitude:number;coordinateSystem:'WGS84'};
export interface Photo {id:string;fileHash:string;originalFileName:string;mimeType:string;width:number;height:number;title:string;capturedAt:string;capturedTimeSource:'exif'|'file'|'manual'|'unknown';timezoneOffset:string;originalCoordinate:Position|null;coordinate:Position|null;locationSource:'exif'|'manual'|'none';notes:string;createdAt:string;updatedAt:string}
export interface MemoryStop {day:number;placeId:string;name:string;coordinate:Position}
export interface MemoryRoute {days:number;stops:MemoryStop[];roads:[number,number][][]}
export interface Album {id:string;name:string;description:string;coverPhotoId:string|null;startDate:string;endDate:string;linkedTripId:string;route?:MemoryRoute;color:string;sameDayLines:boolean;crossDayLines:boolean;sort:'time'|'manual';createdAt:string;updatedAt:string}
export interface Membership {albumId:string;photoId:string;order:number;breakBefore:boolean}
export interface MemoryData {version:1;photos:Photo[];albums:Album[];memberships:Membership[]}
export const emptyData=():MemoryData=>({version:1,photos:[],albums:[],memberships:[]});
export const colors=['#3075cc','#df803c','#33866b','#9567bb','#298e9a','#cc5b68'];
export const validPosition=(p:any):p is Position=>p?.coordinateSystem==='WGS84'&&Number.isFinite(p.longitude)&&Number.isFinite(p.latitude)&&Math.abs(p.longitude)<=180&&Math.abs(p.latitude)<=90;
export const validTime=(s:string)=>s===''||(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)&&Number.isFinite(Date.parse(s+'Z'))&&new Date(s+'Z').toISOString().slice(0,s.length)===s);
export const validOffset=(s:string)=>s===''||/^[+-](0\d|1[0-3]):[0-5]\d$/.test(s)||/^[+-]14:00$/.test(s);
// Known offsets are compared as instants. Unknown offsets retain the camera's wall time.
export function photoTime(p:Photo){return p.capturedAt?Date.parse(p.capturedAt+(p.timezoneOffset||'Z')):Infinity;}
export function albumPhotos(data:MemoryData,albumId:string){const album=data.albums.find(a=>a.id===albumId),byId=new Map(data.photos.map(p=>[p.id,p]));const entries=data.memberships.filter(m=>m.albumId===albumId);return entries.map(m=>({photo:byId.get(m.photoId)!,membership:m})).filter(x=>x.photo).sort((a,b)=>(album?.sort==='manual'?a.membership.order-b.membership.order:photoTime(a.photo)-photoTime(b.photo))||a.membership.order-b.membership.order||a.photo.id.localeCompare(b.photo.id));}
// Convert v1 library/ZIP settings in memory. Opening an album never writes to storage.
export function readAlbum(raw:Album|Omit<Album,'sameDayLines'|'crossDayLines'>&{showMemoryLine:boolean;splitDays:boolean}):Album{
 const route=raw.route;
 if(route!==undefined&&(!route||!Number.isInteger(route.days)||route.days<1||route.days>30||
   !Array.isArray(route.stops)||!route.stops.length||route.stops.length>3000||route.stops.some(s=>!s||
     !Number.isInteger(s.day)||s.day<1||s.day>route.days||typeof s.name!=='string'||!s.name.trim()||s.name.length>500||
     typeof s.placeId!=='string'||!s.placeId||s.placeId.length>300||!validPosition(s.coordinate))||
   !Array.isArray(route.roads)||route.roads.length>3000||route.roads.some(line=>!Array.isArray(line)||line.length<2||line.length>2000||
     line.some(c=>!Array.isArray(c)||c.length!==2||!validPosition({longitude:c[0],latitude:c[1],coordinateSystem:'WGS84'})))))
   throw new Error('相册路线无效');
 if('sameDayLines' in raw){
   if(typeof raw.sameDayLines!=='boolean'||typeof raw.crossDayLines!=='boolean')throw new Error('相册连线设置无效');
   return {...raw};
 }
 const {showMemoryLine,splitDays,...album}=raw;
 if('crossDayLines' in raw||typeof showMemoryLine!=='boolean'||typeof splitDays!=='boolean')throw new Error('相册连线设置无效');
 return {...album,sameDayLines:showMemoryLine,crossDayLines:showMemoryLine&&!splitDays};
}
// Keep photo identities until rendering so endpoints belong to the correct album and day.
export function photoSegments(data:MemoryData,albumId:string,date='',entries=albumPhotos(data,albumId)){
 const album=data.albums.find(a=>a.id===albumId);
 const result:Photo[][]=[];
 if(!album||(!album.sameDayLines&&!album.crossDayLines))return result;
 const {sameDayLines,crossDayLines}=album;
 let line:Photo[]=[];
 function finish(){if(sameDayLines&&line.length>1)result.push(line);line=[];}
 for(const {photo,membership} of entries){
   const day=photo.capturedAt.slice(0,10);
   if(membership.breakBefore)finish();
   if(!day||(date&&date!==day)){finish();continue;}
   if(!photo.coordinate)continue;
   const previous=line.at(-1);
   if(previous&&previous.capturedAt.slice(0,10)!==day){
     finish();
     if(crossDayLines)result.push([previous,photo]);
   }
   line.push(photo);
 }
 finish();
 return result;
}
export function memorySegments(data:MemoryData,albumId:string){
 return photoSegments(data,albumId).map(line=>line.map(p=>p.coordinate!));
}
export function normalizeTime(raw:unknown,modified:number){if(typeof raw==='string'&&/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)){const capturedAt=raw.slice(0,10).replaceAll(':','-')+'T'+raw.slice(11);if(validTime(capturedAt))return {capturedAt,capturedTimeSource:'exif' as const};}const known=modified>0&&Number.isFinite(new Date(modified).getTime());return {capturedAt:known?new Date(modified).toISOString().slice(0,19):'',capturedTimeSource:known?'file' as const:'unknown' as const};}
