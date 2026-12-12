import exifr from 'exifr';
import {normalizeTime,validPosition,validOffset,type Photo, type Position} from './model';
export const MAX_FILE=40*1024*1024;
export async function hashBlob(blob:Blob){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function preparePhoto(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('仅支持 JPEG、PNG、WebP；HEIC 请先转换');
 if(file.size>MAX_FILE)throw new Error('单张照片不能超过 40 MB');
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});const width=bitmap.width,height=bitmap.height;let thumbnail:Blob;
 try{if(bitmap.width*bitmap.height>100000000)throw new Error('图片像素过大');const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);thumbnail=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('缩略图生成失败')),'image/jpeg',.82));}finally{bitmap.close();}
 const meta=await exifr.parse(file,{reviveValues:false,pick:['DateTimeOriginal','OffsetTimeOriginal']}).catch(()=>null);
 const gps=await exifr.gps(file).catch(()=>null);const point={longitude:gps?.longitude,latitude:gps?.latitude,coordinateSystem:'WGS84'};const coordinate=validPosition(point)?point as Position:null;
 const now=new Date().toISOString(),time=normalizeTime(meta?.DateTimeOriginal,file.lastModified);
 const offset=meta?.OffsetTimeOriginal;
 const photo:Photo={id:crypto.randomUUID(),fileHash:await hashBlob(file),originalFileName:file.name,mimeType:file.type,width,height,title:file.name.replace(/\.[^.]+$/,''),...time,timezoneOffset:time.capturedTimeSource==='file'?'+00:00':typeof offset==='string'&&validOffset(offset)?offset:'',originalCoordinate:coordinate,coordinate,locationSource:coordinate?'exif':'none',notes:'',createdAt:now,updatedAt:now};
 return {photo,original:file,thumbnail};
}
