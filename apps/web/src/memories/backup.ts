import {Zip,ZipPassThrough,unzip,strToU8,strFromU8} from 'fflate';
import {fileBlob,commitMemories} from './database';
import {hashBlob,preparePhoto,MAX_FILE} from './import';
import {readAlbum,validPosition,validTime,validOffset,type MemoryData,type Photo,type Album} from './model';
const LIMIT=300*1024*1024;
const MAX_MANIFEST=10_000_000;
type Entry={id:string;blob:Blob};
export interface BackupPlan {
  id:string;
  data:MemoryData;
  parts:Entry[][];
}

export function backupScope(source:MemoryData,albumId:string):MemoryData{
  if(!albumId)return source;
  const albums=source.albums.filter(a=>a.id===albumId);
  if(!albums.length)throw new Error('找不到该相册，请重新选择');
  const memberships=source.memberships.filter(m=>m.albumId===albumId);
  const ids=new Set(memberships.map(m=>m.photoId));
  return {version:1,albums,memberships,photos:source.photos.filter(p=>ids.has(p.id))};
}

// Keep Blob handles, never the whole library's original bytes, while planning volumes.
export async function planBackup(source:MemoryData,albumId='',limit=LIMIT):Promise<BackupPlan>{
  const data=validateMemoryBackup(backupScope(source,albumId));
  const manifestBytes=strToU8(JSON.stringify(data)).length;
  if(manifestBytes+256>MAX_MANIFEST)throw new Error('相册信息过大，请选择单本相册备份');
  const parts:Entry[][]=[[]];
  const overhead=manifestBytes+1024;
  let size=overhead;
  for(const photo of data.photos){
    const blob=await fileBlob(photo.id,false);
    if(!blob)throw new Error('原图缺失，请勿清理网站数据');
    const bytes=blob.size+300; // Both ZIP headers and a bounded ASCII path.
    if(blob.size>MAX_FILE||overhead+bytes>limit)throw new Error('单张照片过大，无法备份');
    if(size+bytes>limit){parts.push([]);size=overhead;}
    parts[parts.length-1].push({id:photo.id,blob});
    size+=bytes;
  }
  return {id:crypto.randomUUID(),data,parts};
}

export async function exportPart(plan:BackupPlan,index:number){
  const {data,parts,id}=plan;
  const entries=parts[index];
  if(!entries)throw new Error('分卷不存在');
  // A single ZIP remains readable by 0.6.0. Multi-volume archives form one snapshot.
  const manifest=parts.length===1?data:{
    version:2,setId:id,index,count:parts.length,
    snapshot:index===0?data:undefined
  };
  const chunks:BlobPart[]=[];
  let complete=false;
  const archive=new Zip((error,chunk,final)=>{
    if(error)throw error;
    chunks.push(new Blob([new Uint8Array(chunk)]));
    complete=final;
  });
  function add(path:string,bytes:Uint8Array){
    const entry=new ZipPassThrough(path);
    archive.add(entry);
    entry.push(bytes,true);
  }
  add('manifest.json',strToU8(JSON.stringify(manifest)));
  for(const entry of entries)add('photos/'+entry.id,new Uint8Array(await entry.blob.arrayBuffer()));
  archive.end();
  const zip=new Blob(chunks,{type:'application/zip'});
  if(!complete||zip.size>LIMIT)throw new Error('备份生成失败，请重试');
  return zip;
}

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
async function unpack(file:File,manifestOnly=false){
  if(file.size>LIMIT)throw new Error('单个备份文件不能超过 300 MB');
  let bytes=0,invalid=false;
  const names=new Set<string>();
  const input=new Uint8Array(await file.arrayBuffer());
  const unpacked=await new Promise<Record<string,Uint8Array>>((resolve,reject)=>unzip(input,{filter:f=>{
    bytes+=f.originalSize;
    const manifest=f.name==='manifest.json';
    if(names.has(f.name)||bytes>LIMIT||names.size>=5001||
      (manifest?f.originalSize>MAX_MANIFEST:f.originalSize>MAX_FILE||!/^photos\/[a-zA-Z0-9_-]{1,80}$/.test(f.name))){
      invalid=true;return false;
    }
    names.add(f.name);
    return manifest||!manifestOnly;
  }},(e,out)=>e?reject(e):resolve(out)));
  if(invalid||!unpacked['manifest.json'])throw new Error('备份包含异常文件或展开后超出容量限制');
  return {manifest:JSON.parse(strFromU8(unpacked['manifest.json'])),unpacked};
}

async function readSet(files:File[]){
  if(!files.length||files.length>5000)throw new Error('请选择一套备份文件');
  const seen=new Set<number>();
  let setId='',snapshot:MemoryData|undefined;
  for(const file of files){
    const {manifest:m}=await unpack(file,true);
    if(m.version===1&&files.length===1)return validateMemoryBackup(m);
    if(m.version!==2||typeof m.setId!=='string'||!m.setId||setId&&m.setId!==setId)
      throw new Error('请勿混选不同批次的备份');
    if(!Number.isInteger(m.count)||m.count!==files.length)
      throw new Error('分卷数量不符，请一次选齐同一批次的全部 ZIP');
    if(!Number.isInteger(m.index)||m.index<0||m.index>=m.count||seen.has(m.index))
      throw new Error('备份分卷重复或编号错误');
    seen.add(m.index);
    setId=m.setId;
    if(m.index===0)snapshot=validateMemoryBackup(m.snapshot);
  }
  if(!snapshot)throw new Error('缺少首卷');
  return snapshot;
}

export async function restoreMemories(files:File[],current:MemoryData,progress?:(n:number)=>void){
  const incoming=await readSet(files);
  const data=structuredClone(current);
  const map=new Map<string,string>();
  const remaining=new Map(incoming.photos.map(p=>[p.id,p]));
  const existing=new Map(data.photos.map(p=>[p.fileHash,p.id]));
  const additions:{id:string;original:Blob;thumbnail:Blob}[]=[];
  const decodedPhotos=new Map<string,Photo>();
  for(const [index,part] of files.entries()){
    progress?.(index+1);
    const {unpacked}=await unpack(part);
    for(const [path,bytes] of Object.entries(unpacked)){
      if(path==='manifest.json')continue;
      const p=remaining.get(path.slice('photos/'.length));
      if(!p)throw new Error('备份含重复或未知的照片');
      remaining.delete(p.id);
      const file=new File([new Uint8Array(bytes)],p.originalFileName,{type:p.mimeType});
      delete unpacked[path];
      const old=existing.get(p.fileHash);
      if(old){
        if(await hashBlob(file)!==p.fileHash)throw new Error('照片校验失败');
        map.set(p.id,old);
        continue;
      }
      const decoded=await preparePhoto(file);
      if(decoded.photo.fileHash!==p.fileHash)throw new Error('照片校验失败');
      const id=crypto.randomUUID();
      map.set(p.id,id);
      decodedPhotos.set(p.id,{...p,id,width:decoded.photo.width,height:decoded.photo.height});
      additions.push({id,original:file,thumbnail:decoded.thumbnail});
    }
  }
  if(remaining.size)throw new Error('备份缺少照片原文件');
  for(const p of incoming.photos){
    const decoded=decodedPhotos.get(p.id);
    if(decoded)data.photos.push(decoded);
  }
  // Merge albums once, only after every volume is present and its photos verified.
  for(const a of incoming.albums){
    const id=crypto.randomUUID();
    const name=data.albums.some(x=>x.name===a.name)?a.name.slice(0,196)+'（导入）':a.name;
    data.albums.push({...a,id,name,coverPhotoId:a.coverPhotoId?map.get(a.coverPhotoId)!:null});
    for(const m of incoming.memberships.filter(m=>m.albumId===a.id))
      data.memberships.push({...m,albumId:id,photoId:map.get(m.photoId)!});
  }
  validateMemoryBackup(data);
  await commitMemories(data,additions);
  return data;
}

