import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import exifr from 'exifr';
import {albumPhotos,memorySegments,normalizeTime,validPosition,validTime,validOffset,type MemoryData,type Photo} from '../apps/web/src/memories/model';
import {validateMemoryBackup} from '../apps/web/src/memories/backup';
import {memoryView,routesForPins} from '../apps/web/src/memories/memory-view';
const photo=(id:string,hour=10):Photo=>({id,title:id,fileHash:id.repeat(64),originalFileName:id+'.jpg',mimeType:'image/jpeg',width:100,height:100,capturedAt:`2026-10-01T${hour}:00:00`,capturedTimeSource:'exif',timezoneOffset:'+08:00',coordinate:{longitude:100,latitude:27,coordinateSystem:'WGS84'},originalCoordinate:null,locationSource:'manual',notes:'',createdAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z'});
const data=():MemoryData=>({version:1,photos:[photo('a'),photo('b',11),photo('c',12)],albums:[{id:'album',name:'旅行',description:'',coverPhotoId:null,startDate:'',endDate:'',linkedTripId:'',color:'#287363',sameDayLines:true,crossDayLines:false,sort:'time',createdAt:'',updatedAt:''}],memberships:['a','b','c'].map((id,i)=>({albumId:'album',photoId:id,order:i,breakBefore:false}))});
describe('travel memories data',()=>{
 it('hides internal cluster legs, keeps trips between stacks and restores coordinates on expansion',()=>{
   const d=data();
   d.photos[1].coordinate!.longitude=102;
   d.photos[2].coordinate!.longitude=103;
   d.photos[2].capturedAt='2026-10-02T12:00:00';
   d.albums[0].crossDayLines=true;
   const view=memoryView(d,'album',true,'all','');
   const stack=new Map<string,[number,number]>([['a',[101,27]],['b',[101,27]]]);
   const partial=routesForPins(view,stack);
   expect(partial.lines.map(l=>l.geometry.coordinates)).toEqual([[[101,27],[103,27]]]);
   expect(partial.endpoints.size).toBe(0);
   stack.set('c',[101,27]);
   const folded=routesForPins(view,stack);
   expect(folded.lines).toHaveLength(0);
   expect(folded.dayLabels.size).toBe(2);
   const expanded=routesForPins(view,new Map());
   expect(expanded.lines.map(l=>l.geometry.coordinates)).toEqual([[[100,27],[102,27]],[[102,27],[103,27]]]);
   expect(expanded.endpoints.size).toBe(2);
   d.photos[2].capturedAt='2026-10-01T12:00:00';
   stack.delete('b');
   expect(routesForPins(memoryView(d,'album',true,'all',''),stack).lines[0].geometry.coordinates)
     .toEqual([[101,27],[102,27],[101,27]]);
 });
 it('preserves the visible lines of older libraries and rejects malformed line flags',()=>{
   for(const [showMemoryLine,splitDays] of [[false,false],[false,true],[true,true],[true,false]]){
     const d=data();
     const {sameDayLines,crossDayLines,...rest}=d.albums[0];
     const old={...d,albums:[{...rest,showMemoryLine,splitDays}]};
     expect(validateMemoryBackup(old).albums[0]).toMatchObject({sameDayLines:showMemoryLine,crossDayLines:showMemoryLine&&!splitDays});
   }
   const d=data();
   expect(()=>validateMemoryBackup({...d,albums:[{...d.albums[0],crossDayLines:'no'}]})).toThrow();
 });
 it('handles all four combinations without joining unrelated photos or dropping day markers',()=>{
   const d=data();
   for(const id of ['d','e','f']){
     d.photos.push(photo(id));
     d.memberships.push({photoId:id,albumId:'album',order:d.memberships.length,breakBefore:false});
   }
   d.photos.forEach((p,i)=>{
     p.capturedAt='2026-10-0'+(1+Math.floor(i/2))+'T1'+i+':00:00';
     p.coordinate!.longitude+=i;
   });
   for(const sameDayLines of [true,false])for(const crossDayLines of [true,false]){
     Object.assign(d.albums[0],{sameDayLines,crossDayLines});
     const view=memoryView(validateMemoryBackup(d),'album',true,'all','');
     expect(view.lines.map(l=>l.geometry.coordinates.map(c=>c[0]))).toEqual(
       [[100,101],[101,102],[102,103],[103,104],[104,105]].filter((_,i)=>i%2?crossDayLines:sameDayLines));
     expect(view.lines.filter(l=>l.properties.crossDay)).toHaveLength(crossDayLines?2:0);
     expect([...view.dayLabels.keys()]).toEqual(['a','c','e']);
     expect(view.points).toHaveLength(6);
   }
   Object.assign(d.albums[0],{sameDayLines:false,crossDayLines:true});
   d.memberships[2].breakBefore=true;
   expect(memorySegments(d,'album').map(l=>l.map(p=>p.longitude))).toEqual([[103,104]]);
   expect(memoryView(d,'album',true,'all','2026-10-03').lines).toHaveLength(0);
   d.photos[4].coordinate=null;
   expect(memorySegments(d,'album').map(l=>l.map(p=>p.longitude))).toEqual([[103,105]]);
 });
 it('keeps route direction, timeline and endpoints in sync across days, breaks and date filters',()=>{
   const d=data();
   d.photos.push(photo('d',13));
   d.memberships.push({photoId:'d',albumId:'album',order:3,breakBefore:false});
   d.photos.forEach((p,i)=>{
     p.coordinate!.longitude+=i;
     if(i>1)p.capturedAt=p.capturedAt.replace('10-01','10-02');
   });
   const all=memoryView(d,'album',false,'all','');
   expect(all.showDays).toBe(true);
   expect(all.lines.map(l=>l.geometry.coordinates)).toEqual([[[100,27],[101,27]],[[102,27],[103,27]]]);
   expect([...all.endpoints.values()].map(t=>t[0].kind)).toEqual(['起','终','起','终']);
   d.albums[0].sort='manual';d.memberships[0].order=1;d.memberships[1].order=0;
   const day=memoryView(d,'album',false,'all','2026-10-01');
   expect(day.showDays).toBe(false);
   expect(day.timeline.map(p=>p.id)).toEqual(['b','a']);
   expect(day.lines[0].geometry.coordinates).toEqual([[101,27],[100,27]]);
   d.memberships[0].breakBefore=true;
   expect(memoryView(d,'album',false,'all','2026-10-01').lines).toHaveLength(0);
 });
 it('emphasizes the current album, shares one marker per photo, and never routes unlocated or coincident groups',()=>{
   const d=data();
   d.photos[1].coordinate!.longitude=102;
   d.albums.push({...d.albums[0],id:'other',color:'#bd7c33'});
   d.memberships.push(...d.memberships.slice(1).map(m=>({...m,albumId:'other'})));
   const chosen=memoryView(d,'other',false,'all','');
   expect(chosen.lines.map(l=>l.properties.albumId)).toEqual(['album','other']);
   expect(chosen.lines[0].properties.opacity).toBeLessThan(chosen.lines[1].properties.opacity);
   expect(chosen.points.map(p=>p.id)).toEqual(['b','c','a']);
   expect(chosen.endpoints.has('a')).toBe(false);
   expect(memoryView(d,'other',true,'all','').points).toHaveLength(2);
   d.photos[1].coordinate=null;
   expect(memoryView(d,null,false,'all','').lines).toHaveLength(0);
   expect(memoryView(d,null,false,'unlocated','').timeline.map(p=>p.id)).toEqual(['b']);
 });
 it('reads GPS, timestamp, offset and orientation from synthetic EXIF',async()=>{const buffer=readFileSync('tests/fixtures/memories/forest.jpg');expect(await exifr.gps(buffer)).toMatchObject({longitude:100.2,latitude:27.2});const meta=await exifr.parse(buffer,{reviveValues:false,translateValues:false});expect(meta.DateTimeOriginal).toBe('2026:10:01 12:00:00');expect(meta.OffsetTimeOriginal).toBe('+08:00');expect(meta.Orientation).toBe(6);expect(await exifr.gps(readFileSync('tests/fixtures/memories/no-gps.jpg'))).toBeUndefined();});
 it('retains independent membership order without changing photo IDs',()=>{const d=data();d.albums[0].sort='manual';d.memberships[0].order=5;expect(albumPhotos(d,'album').map(x=>x.photo.id)).toEqual(['b','c','a']);expect(d.photos.map(p=>p.id)).toEqual(['a','b','c']);});
 it('compares explicit timezones and leaves unknown times last',()=>{const d=data();d.photos[0].timezoneOffset='+00:00';d.photos[2].capturedAt='';expect(albumPhotos(d,'album').map(x=>x.photo.id)).toEqual(['b','a','c']);});
 it('splits by day or explicit break; never emits a one-point line',()=>{const d=data();expect(memorySegments(d,'album')[0]).toHaveLength(3);d.memberships[2].breakBefore=true;expect(memorySegments(d,'album')[0]).toHaveLength(2);d.photos[1].capturedAt='2026-10-02T11:00:00';expect(memorySegments(d,'album')).toEqual([]);});
 it('skips unlocated photos, without manufacturing coordinates',()=>{const d=data();d.photos[1].coordinate=null;expect(memorySegments(d,'album')[0]).toHaveLength(2);d.photos[0].coordinate=null;expect(memorySegments(d,'album')).toEqual([]);expect(validPosition({longitude:0,latitude:0,coordinateSystem:'WGS84'})).toBe(true);expect(validPosition({longitude:Infinity,latitude:27,coordinateSystem:'WGS84'})).toBe(false);});
 it('validates camera dates, accepts leap days, marks fallback explicitly',()=>{expect(normalizeTime('2026:10:01 10:20:30',0)).toEqual({capturedAt:'2026-10-01T10:20:30',capturedTimeSource:'exif'});expect(normalizeTime('2026:02:31 10:00:00',0).capturedTimeSource).toBe('unknown');expect(normalizeTime(null,1000).capturedTimeSource).toBe('file');expect(validTime('2024-02-29T01:00')).toBe(true);expect(validOffset('+14:59')).toBe(false);});
 it('rejects malformed backup versions, duplicate IDs, orphan memberships and invalid covers',()=>{expect(validateMemoryBackup(data()).photos).toHaveLength(3);for(const change of [(d:any)=>d.version=2,(d:any)=>d.photos.push(d.photos[0]),(d:any)=>d.memberships[0].photoId='missing',(d:any)=>d.albums[0].coverPhotoId='missing',(d:any)=>d.photos[0].coordinate.longitude=200]){const d=data();change(d);expect(()=>validateMemoryBackup(d)).toThrow();}});
});
