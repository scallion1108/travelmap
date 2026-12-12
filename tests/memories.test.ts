import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import exifr from 'exifr';
import {albumPhotos,memorySegments,normalizeTime,validPosition,validTime,validOffset,type MemoryData,type Photo} from '../apps/web/src/memories/model';
import {validateMemoryBackup} from '../apps/web/src/memories/backup';
import {memoryView,routesForPins} from '../apps/web/src/memories/memory-view';
import {playedLines,coverProjection} from '../apps/web/src/memories/journey';
import {storyboard,dwell,cameraMotion,ease,pose,photoShare,replayTiming,remainingTiming,speeds} from '../apps/web/src/memories/storyboard';
import {replayTrack} from '../apps/web/src/memories/replay-track';
import {footprintSummary,photoPlace} from '../apps/web/src/memories/footprints';
const photo=(id:string,hour=10):Photo=>({id,title:id,fileHash:id.repeat(64),originalFileName:id+'.jpg',mimeType:'image/jpeg',width:100,height:100,capturedAt:`2026-10-01T${hour}:00:00`,capturedTimeSource:'exif',timezoneOffset:'+08:00',coordinate:{longitude:100,latitude:27,coordinateSystem:'WGS84'},originalCoordinate:null,locationSource:'manual',notes:'',createdAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z'});
const data=():MemoryData=>({version:1,photos:[photo('a'),photo('b',11),photo('c',12)],albums:[{id:'album',name:'旅行',description:'',coverPhotoId:null,startDate:'',endDate:'',linkedTripId:'',color:'#287363',sameDayLines:true,crossDayLines:false,sort:'time',createdAt:'',updatedAt:''}],memberships:['a','b','c'].map((id,i)=>({albumId:'album',photoId:id,order:i,breakBefore:false}))});
describe('travel replay storyboard',()=>{
 it('starts at the previous medium pace and keeps camera and stack transitions intact',()=>{
   const shots=storyboard(data().photos);
   expect(speeds.map(s=>s.rate)).toEqual([1.5,2,3]);
   expect(speeds.map(s=>Math.round(replayTiming(shots,0).hold/s.rate))).toEqual([3333,2500,1667]);
   expect(replayTiming(shots,-1)).toEqual({fixed:2500,hold:0});
   expect(replayTiming(shots,3)).toEqual({fixed:3000,hold:0});
   expect(replayTiming(shots,0)).toEqual({fixed:1500,hold:5000});
   expect(replayTiming(shots,1)).toEqual({fixed:550,hold:950});
   expect(replayTiming(shots,2)).toEqual({fixed:550,hold:1600});
 });
 it('retains progress across speed changes during movement and while viewing a photo',()=>{
   const moving=remainingTiming({fixed:1500,hold:5000},1000,2);
   expect(moving).toEqual({fixed:500,hold:5000});
   const midway=remainingTiming(moving,1500,1.5);
   expect(midway).toEqual({fixed:0,hold:3500});
   expect(remainingTiming(midway,1000,2)).toEqual({fixed:0,hold:1500});
   expect(remainingTiming(midway,1000,3)).toEqual({fixed:0,hold:500});
   expect(remainingTiming(midway,4000,1.5)).toEqual({fixed:0,hold:0});
 });
 it('fits landscape and portrait frames while keeping one share per burst',()=>{
   expect([9/16,2/3,1,1.5,16/9,21/9].map(r=>photoShare(r,1.85))).toEqual([.34,.4,.52,.65,.7,.75]);
   expect(photoShare(1,2.3)).toBeLessThan(photoShare(1,1.5));
   const frames=storyboard([{...photo('a'),width:200},{...photo('b'),height:200}]);
   expect(frames.map(f=>f.ratio)).toEqual([1,1]);
 });
 it('keeps both kinds of legs independent of the ordinary map and honours manual breaks',()=>{
   const d=data();
   d.albums[0].sameDayLines=false;
   d.photos[1].coordinate!.latitude+=.01;
   d.photos[2].capturedAt='2026-10-02T10:00:00';
   const shots=storyboard(d.photos);
   const view=memoryView(d,'album',true,'all','');
   expect(view.lines).toHaveLength(0);
   const track=replayTrack(d,view,shots);
   expect(track.legs.map(l=>l.crossDay)).toEqual([false,true]);
   expect(track.at).toEqual([0,1,0]);
   expect(track.stops[0].indices).toEqual([0,2]);
   d.memberships[1].breakBefore=true;
   expect(replayTrack(d,view,shots).legs.map(l=>l.end)).toEqual([2]);
   expect(d.albums[0]).toMatchObject({sameDayLines:false,crossDayLines:false});
 });
 it('skips missing GPS and draws tracks even with no active album',()=>{
   const d=data();
   d.photos[1].coordinate=null;
   d.photos[2].coordinate!.latitude+=.02;
   const view=memoryView(d,null,true,'all','');
   const track=replayTrack(d,view,storyboard(view.timeline));
   expect(track.at).toEqual([0,-1,1]);
   expect(track.legs).toMatchObject([{from:0,to:1,end:2}]);
 });
 it('shortens dwell continuously for large albums and caps both extremes',()=>{
   expect([1,10,20,30,60,100,140,500].map(dwell)).toEqual([5000,5000,4500,4000,3000,2500,2000,2000]);
 });
 it('anchors a burst to its first position, with no chapter break at midnight',()=>{
   const burst=['a','b','c','d'].map(id=>photo(id));
   burst[1].coordinate!.latitude+=.00036;
   burst[2].capturedAt='2026-10-02T00:01:00';
   burst[2].coordinate!.latitude+=.00036;
   burst[3].coordinate!.latitude+=.00072;
   const shots=storyboard(burst);
   expect(shots.map(s=>s.group)).toEqual([0,0,0,3]);
   expect(shots.map(s=>s.hold)).toEqual([5000,1500,2150,5000]);
   expect(shots.map(s=>s.motion.ms).slice(0,3)).toEqual([1500,0,0]);
   expect(shots[3].motion.ms).toBeGreaterThan(800);
 });
 it('skips unlocated positions without losing the last known location',()=>{
   const list=[photo('a'),{...photo('b'),coordinate:null},photo('c')];
   list[2].coordinate!.latitude++;
   const shots=storyboard(list);
   expect(shots.every(s=>!s.stack)).toBe(true);
   expect(shots[1].motion.ms).toBe(0);
   expect(shots[2].motion.ms).toBeGreaterThan(2000);
 });
 it('uses symmetric quadratic and cubic easing for near and far shots',()=>{
   expect([50,1000,16000,30000,2000000].map(m=>cameraMotion(m).ms)).toEqual([0,1000,1600,2000,3000]);
   for(const power of [2,3]){
     expect([0,.5,1].map(t=>ease(t,power))).toEqual([0,.5,1]);
     expect(ease(.25,power)).toEqual(.5**(power+1));
     expect(ease(.75,power)).toEqual(1-ease(.25,power));
   }
 });
 it('scatters repeatable poses into all four quadrants',()=>{
   const p=photo('snapshot');
   const offsets=[1,2,3,4].map(i=>pose(p,i));
   expect(offsets.map(({x,y})=>[Math.sign(x),Math.sign(y)])).toEqual([[1,-1],[-1,1],[-1,-1],[1,1]]);
   expect(pose(p,2)).toEqual(offsets[1]);
 });
});
describe('travel memories data',()=>{
 it('counts unique capture dates, cities and provinces offline without guessing missing positions',()=>{
   const d=data();
   Object.assign(d.photos[0].coordinate!,{longitude:100.221,latitude:26.869});
   Object.assign(d.photos[1].coordinate!,{longitude:99.956,latitude:26.869});
   Object.assign(d.photos[2].coordinate!,{longitude:104.067,latitude:30.667});
   d.photos[2].capturedAt='2026-10-03T12:00:00';
   const unlocated={...photo('e'),coordinate:null,capturedAt:''};
   const unknown={...photo('f'),coordinate:{...d.photos[2].coordinate!,longitude:0,latitude:0}};
   expect(footprintSummary([...d.photos,unlocated,unknown])).toMatchObject({days:2,regions:2,cities:2,located:4,matched:3});
   expect(photoPlace(d.photos[0]).city).toBe('丽江市');
   expect(photoPlace(unlocated).name).toBe('未定位');
   expect(photoPlace(unknown).city).toBe('');
 });
 it('reveals only visited legs, preserves manual breaks, and fits vertical album covers',()=>{
   const d=data();
   expect(coverProjection(d.photos)).toBeNull();
   d.photos[1].coordinate!.latitude=28;
   d.photos[2].coordinate!.latitude=29;
   const points=coverProjection(d.photos)!;
   expect(points.get('a')![0]).toBe(160);
   expect(points.get('a')![1]).toBeGreaterThan(points.get('c')![1]);
   const lines=memoryView(d,'album',true,'all','').lines;
   expect(playedLines(lines,new Set(['a','c']))).toEqual([]);
   expect(playedLines(lines,new Set(['a','b']))[0].properties.photoIds).toEqual(['a','b']);
   expect(lines[0].properties.photoIds).toHaveLength(3);
   d.memberships[2].breakBefore=true;
   const split=memoryView(d,'album',true,'all','').lines;
   expect(playedLines(split,new Set(['a','b','c']))[0].properties.photoIds).toEqual(['a','b']);
 });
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
