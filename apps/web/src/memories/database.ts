import {localNamespace} from '../account/auth';
import {emptyData,readAlbum,type MemoryData} from './model';
const DB=localNamespace('travelmap-memories-v1');
let opening:Promise<IDBDatabase>|undefined;
function open(){return opening??=new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{req.result.createObjectStore('state');req.result.createObjectStore('files');};req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();opening=undefined;};resolve(req.result);};req.onerror=()=>{opening=undefined;reject(req.error);};});}
export async function loadMemories():Promise<MemoryData>{const db=await open();return new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get('library');r.onsuccess=()=>{
 try{
   const data=r.result??emptyData();
   resolve({...data,albums:data.albums.map(readAlbum)});
 }catch(error){reject(error);}
};r.onerror=()=>reject(r.error);});}
export async function fileBlob(id:string,thumbnail=true):Promise<Blob|undefined>{const db=await open();return new Promise((resolve,reject)=>{const r=db.transaction('files').objectStore('files').get(`${id}/${thumbnail?'thumb':'original'}`);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function commitMemories(data:MemoryData,files:{id:string;original:Blob;thumbnail:Blob}[]=[],removed:string[]=[]){const db=await open();return new Promise<void>((resolve,reject)=>{const tx=db.transaction(['state','files'],'readwrite');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('保存失败，请检查浏览器存储空间'));tx.onerror=()=>reject(tx.error);try{tx.objectStore('state').put(data,'library');const s=tx.objectStore('files');for(const f of files){s.put(f.original,f.id+'/original');s.put(f.thumbnail,f.id+'/thumb');}for(const id of removed){s.delete(id+'/original');s.delete(id+'/thumb');}}catch(e){tx.abort();reject(e);}});}
