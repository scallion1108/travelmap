import {it,expect,vi,beforeEach} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {emptyData,type MemoryData,type Photo} from '../apps/web/src/memories/model';
import {fileBlob,commitMemories} from '../apps/web/src/memories/database';
import {hashBlob} from '../apps/web/src/memories/import';
import {planBackup,exportPart,restoreMemories} from '../apps/web/src/memories/backup';

vi.mock('../apps/web/src/memories/database',()=>({fileBlob:vi.fn(),commitMemories:vi.fn()}));
vi.mock('../apps/web/src/memories/import',async importOriginal=>{
  const actual=await importOriginal<typeof import('../apps/web/src/memories/import')>();
  return {...actual,preparePhoto:async(file:File)=>({
    photo:{fileHash:await actual.hashBlob(file),width:1,height:1},thumbnail:new Blob()
  })};
});

let data:MemoryData;
const files=new Map<string,Blob>();
beforeEach(async()=>{
  vi.clearAllMocks();
  vi.mocked(fileBlob).mockImplementation(async id=>files.get(id));
  data=emptyData();
  for(const id of ['a','b','c']){
    const original=new Blob([id.repeat(8192)]);
    files.set(id,original);
    const p:Photo={id,title:id,notes:'notes',fileHash:await hashBlob(original),originalFileName:id+'.png',
      mimeType:'image/png',width:1,height:1,coordinate:null,originalCoordinate:null,locationSource:'none',
      capturedAt:'',capturedTimeSource:'unknown',timezoneOffset:'',createdAt:'',updatedAt:''};
    data.photos.push(p);
    data.memberships.push({photoId:id,albumId:'album',order:3-data.photos.length,breakBefore:id==='b'});
  }
  data.albums.push({id:'album',name:'西藏',description:'',startDate:'',endDate:'',createdAt:'',updatedAt:'',
    linkedTripId:'',color:'#3075cc',sameDayLines:true,crossDayLines:true,sort:'manual',coverPhotoId:'c'});
});
async function split(){
  const plan=await planBackup(data,'',15000);
  expect(plan.parts).toHaveLength(3);
  return Promise.all(plan.parts.map(async(_,i)=>new File([await exportPart(plan,i)],i+'.zip')));
}
it('restores shuffled parts atomically with album order, cover, breaks and reused photos',async()=>{
  const parts=await split();
  const old=emptyData();
  old.photos.push({...data.photos[1],title:'local'});
  const merged=await restoreMemories(parts.reverse(),old);
  expect(merged.photos).toHaveLength(3);
  expect(merged.photos[0].title).toBe('local');
  expect(merged.albums).toHaveLength(1);
  expect(merged.albums[0].coverPhotoId).toBe(merged.photos.find(p=>p.title==='c')!.id);
  expect(merged.memberships.map(m=>m.order)).toEqual([2,1,0]);
  expect(merged.memberships[1]).toMatchObject({photoId:'b',breakBefore:true});
  expect(commitMemories).toHaveBeenCalledTimes(1);
  expect(vi.mocked(commitMemories).mock.calls[0][1]).toHaveLength(2);
});
it('rejects incomplete, repeated, mixed and damaged volumes before writing',async()=>{
  const [a,b,c]=await split(),other=await split();
  await expect(restoreMemories([a,b],emptyData())).rejects.toThrow('数量');
  await expect(restoreMemories([a,a,c],emptyData())).rejects.toThrow('重复');
  await expect(restoreMemories([a,b,other[2]],emptyData())).rejects.toThrow('批次');
  const plan=await planBackup(data,'',15000);
  plan.parts[2][0].blob=new Blob(['changed']);
  const damaged=await Promise.all([0,1,2].map(async i=>new File([await exportPart(plan,i)],i+'.zip')));
  await expect(restoreMemories(damaged,emptyData())).rejects.toThrow('校验失败');
  expect(commitMemories).not.toHaveBeenCalled();
});
it('continues to read original single-volume v1 backups',async()=>{
  const legacy=zipSync({'manifest.json':strToU8(JSON.stringify(data)),
    ...Object.fromEntries(data.photos.map(p=>['photos/'+p.id,strToU8(p.id.repeat(8192))]))});
  const restored=await restoreMemories([new File([new Uint8Array(legacy)],'old.zip')],emptyData());
  expect(restored.photos).toHaveLength(3);
  expect(restored.albums[0].name).toBe('西藏');
});
