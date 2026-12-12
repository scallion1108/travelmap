import {zip,unzip,strToU8,strFromU8} from 'fflate';
import {fileBlob,commitMemories} from './database';
import {hashBlob,preparePhoto} from './import';
import {readAlbum,validPosition,validTime,validOffset,type MemoryData,type Photo,type Album} from './model';
const LIMIT=300*1024*1024;
export async function exportMemories(data:MemoryData){validateMemoryBackup(data);const files:Record<string,Uint8Array>={'manifest.json':strToU8(JSON.stringify(data))};let total=files['manifest.json'].length+1024;for(const p of data.photos){const blob=await fileBlob(p.id,false);if(!blob)throw new Error('原图缺失，请勿清理网站数据');total+=blob.size+300;if(total>LIMIT)throw new Error('备份超过 300 MB，请先分批整理照片');files[`photos/${p.id}`]=new Uint8Array(await blob.arrayBuffer());}return new Promise<Blob>((resolve,reject)=>zip(files,{level:0},(e,out)=>e?reject(e):resolve(new Blob([new Uint8Array(out).buffer],{type:'application/zip'}))));}
export function validateMemoryBackup(raw:any):MemoryData{
 const text=(v:any,max=2000)=>typeof v==='string'&&v.length<=max;const id=(v:any)=>text(v,80)&&/^[a-zA-Z0-9_-]+$/.test(v);
 if(raw?.version!==1||!Array.isArray(raw.photos)||!Array.isArray(raw.albums)||!Array.isArray(raw.memberships)||raw.photos.length>5000||raw.albums.length>500||raw.memberships.length>50000)throw new Error('不是有效的旅行记忆备份');
 const photos:Photo[]=raw.photos.map((p:any)=>{if(!id(p.id)||!text(p.title)||!text(p.notes,20000)||!text(p.originalFileName,500)||!/^[a-f0-9]{64}$/.test(p.fileHash)||!['image/jpeg','image/png','image/webp'].includes(p.mimeType)||!['exif','file','manual','unknown'].includes(p.capturedTimeSource)||!['exif','manual','none'].includes(p.locationSource)||!text(p.capturedAt,40)||!validTime(p.capturedAt)||!text(p.timezoneOffset,10)||!validOffset(p.timezoneOffset)||!text(p.createdAt,40)||!text(p.updatedAt,40)||!Number.isSafeInteger(p.width)||!Number.isSafeInteger(p.height)||p.width<=0||p.height<=0||p.width*p.height>100000000||[p.coordinate,p.originalCoordinate].some(v=>v!==null&&!validPosition(v))||(p.coordinate===null)!==(p.locationSource==='none'))throw new Error('照片记录无效');return {...p};});
 const ids=new Set(photos.map(p=>p.id));if(ids.size!==photos.length||new Set(photos.map(p=>p.fileHash)).size!==photos.length)throw new Error('照片 ID 或内容重复');
 const albums:Album[]=raw.albums.map((a:any)=>{if(!id(a.id)||!text(a.name,200)||!a.name.trim()||!text(a.description,20000)||!text(a.startDate,10)||!text(a.endDate,10)||!text(a.linkedTripId,100)||!/^#[a-f0-9]{6}$/i.test(a.color)||!['time','manual'].includes(a.sort)||!text(a.createdAt,40)||!text(a.updatedAt,40))throw new Error('相册记录无效');return readAlbum(a);});
 const aids=new Set(albums.map(a=>a.id));if(aids.size!==albums.length)throw new Error('相册 ID 重复');const pairs=new Set<string>();
 for(const m of raw.memberships){const key=m.albumId+'/'+m.photoId;if(!aids.has(m.albumId)||!ids.has(m.photoId)||!Number.isSafeInteger(m.order)||m.order<0||typeof m.breakBefore!=='boolean'||pairs.has(key))throw new Error('相册照片引用无效');pairs.add(key);}
 for(const a of albums)if(a.coverPhotoId!==null&&!pairs.has(a.id+'/'+a.coverPhotoId))throw new Error('封面照片不属于相册');return {version:1,photos,albums,memberships:raw.memberships.map((m:any)=>({albumId:m.albumId,photoId:m.photoId,order:m.order,breakBefore:m.breakBefore}))};
}
export async function restoreMemories(file:File,current:MemoryData){
 if(file.size>LIMIT)throw new Error('备份文件不能超过 300 MB');let bytes=0,invalid=false,count=0;const names=new Set<string>();
 const input=new Uint8Array(await file.arrayBuffer());
 const unpacked=await new Promise<Record<string,Uint8Array>>((resolve,reject)=>unzip(input,{filter:f=>{bytes+=f.originalSize;count++;const ok=!names.has(f.name)&&bytes<=LIMIT&&count<=5001&&f.originalSize<=40*1024*1024&&(f.name==='manifest.json'||/^photos\/[a-zA-Z0-9_-]{1,80}$/.test(f.name));names.add(f.name);if(!ok)invalid=true;return ok;}},(e,out)=>e?reject(e):resolve(out)));
 if(invalid||!unpacked['manifest.json']||unpacked['manifest.json'].length>10000000)throw new Error('备份包含异常文件或展开后超出容量限制');
 const incoming=validateMemoryBackup(JSON.parse(strFromU8(unpacked['manifest.json'])));const data=structuredClone(current);const map=new Map<string,string>();const additions:{id:string;original:Blob;thumbnail:Blob}[]=[];
 for(const p of incoming.photos){const bytes=unpacked['photos/'+p.id];if(!bytes)throw new Error('备份缺少照片原文件');const file=new File([new Uint8Array(bytes).buffer],p.originalFileName,{type:p.mimeType});if(await hashBlob(file)!==p.fileHash)throw new Error('照片校验失败');const old=data.photos.find(x=>x.fileHash===p.fileHash);if(old){map.set(p.id,old.id);continue;}const decoded=await preparePhoto(file);const id=crypto.randomUUID();map.set(p.id,id);data.photos.push({...p,id,width:decoded.photo.width,height:decoded.photo.height});additions.push({id,original:file,thumbnail:decoded.thumbnail});}
 for(const a of incoming.albums){const id=crypto.randomUUID();data.albums.push({...a,id,name:data.albums.some(x=>x.name===a.name)?a.name+'（导入）':a.name,coverPhotoId:a.coverPhotoId?map.get(a.coverPhotoId)!:null});for(const m of incoming.memberships.filter(m=>m.albumId===a.id))data.memberships.push({...m,albumId:id,photoId:map.get(m.photoId)!});}
 validateMemoryBackup(data);await commitMemories(data,additions);return data;
}

