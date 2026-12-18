import {create} from 'zustand';
import {loadMemories,commitMemories} from './database';
import {preparePhoto} from './import';
import {emptyData,type MemoryData,type Position,type MemoryStop} from './model';
interface State{focusStop:number|null;hideRoute:boolean;data:MemoryData;loaded:boolean;busy:boolean;error:string;message:string;progress:string;view:'map'|'wall'|'albums'|'overview';albumId:string|null;selectedId:string|null;selectedIds:string[];filter:'all'|'located'|'unlocated';date:string;onlyAlbum:boolean;page:number;fitRevision:number;locating:string[];temporary:Position|null;initialize():Promise<void>;edit(fn:(d:MemoryData)=>void):Promise<boolean>;importFiles(files:File[],stop?:MemoryStop):Promise<void>;}
let queue=Promise.resolve(); let initializing=false;
export const useMemories=create<State>((set,get)=>({data:emptyData(),focusStop:null,hideRoute:false,loaded:false,busy:false,error:'',message:'',progress:'',view:'map',albumId:null,selectedId:null,selectedIds:[],filter:'all',date:'',onlyAlbum:false,page:0,fitRevision:0,locating:[],temporary:null,
 async initialize(){if(get().loaded||get().busy||initializing)return;initializing=true;try{const data=await loadMemories();set({data,loaded:true,error:''});}catch{set({error:'无法读取本地照片存储，请检查浏览器权限。'});}finally{initializing=false;}},
 edit(fn){if(get().busy||!get().loaded)return Promise.resolve(false);set({busy:true});let ok=false;const job=queue.then(async()=>{set({busy:true,error:''});try{const data=structuredClone(get().data);fn(data);await commitMemories(data,[],get().data.photos.filter(p=>!data.photos.some(n=>n.id===p.id)).map(p=>p.id));set({data,message:'已保存到当前浏览器'});ok=true;}catch(e){set({error:`未保存：${e instanceof Error?e.message:'本地存储失败，请检查剩余空间'}`});}finally{set({busy:false});}});queue=job.catch(()=>{});return job.then(()=>ok);},
 async importFiles(files,stop){
 if(get().busy||!get().loaded||!files.length)return;set({busy:true,error:'',message:''});const albumId=get().albumId;let imported=0,duplicates=0;const failures:string[]=[];
 try{for(let i=0;i<files.length;i++){set({progress:`正在处理 ${i+1} / ${files.length}：${files[i].name}`});try{const result=await preparePhoto(files[i]);const data=structuredClone(get().data);const existing=data.photos.find(p=>p.fileHash===result.photo.fileHash);const id=existing?.id??result.photo.id;
 if(stop){
   const photo=existing??result.photo;
   const prev=photo.coordinate;
   if(existing&&(!prev||prev.longitude!==stop.coordinate.longitude||prev.latitude!==stop.coordinate.latitude)&&
     !window.confirm('「'+photo.title+'」已在照片库中。将它定位到「'+stop.name+'」会同步更改其他相册中的位置。继续吗？')){
     duplicates++;continue;
   }
   Object.assign(photo,{coordinate:{...stop.coordinate},locationSource:'manual',updatedAt:new Date().toISOString()});
 }
 if(!existing)data.photos.push(result.photo);if(albumId&&!data.memberships.some(m=>m.albumId===albumId&&m.photoId===id))data.memberships.push({albumId,photoId:id,order:data.memberships.filter(m=>m.albumId===albumId).length,breakBefore:false});await commitMemories(data,existing?[]:[{id,original:result.original,thumbnail:result.thumbnail}]);set({data});if(existing)duplicates++;else imported++;}catch(e){failures.push(`${files[i].name}：${e instanceof Error?e.message:'读取失败'}`);}await new Promise(r=>setTimeout(r,0));}}finally{set({busy:false,progress:'',message:`导入 ${imported} 张，重复 ${duplicates} 张，失败 ${failures.length} 张`,error:failures.join('\n'),fitRevision:get().fitRevision+1});}}
}));
export function chooseAlbum(id:string|null, toggle=false){
  useMemories.setState(s=>{
    const overview=toggle&&id!==null&&id===s.albumId;
    return {
      focusStop:null,hideRoute:false,albumId:overview?null:id,
      view:overview?'overview':s.view==='overview'?'map':s.view,
      selectedId:null,selectedIds:[],page:0,date:'',filter:'all',
      fitRevision:s.fitRevision+1,locating:[],temporary:null
    };
  });
}


