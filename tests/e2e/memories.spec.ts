import {test,expect,type Page} from './fixtures';
import path from 'node:path';
const fixture=(name:string)=>path.resolve('tests/fixtures/memories/'+name+'.jpg');
async function ready(page:Page){await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));await page.goto('/memories');await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();}
async function upload(page:Page,names:string[]){await page.getByTestId('memory-files').setInputFiles(names.map(fixture));await expect(page.locator('.memory-feedback')).toContainText('导入 '+names.length+' 张');}
async function album(page:Page,name:string){await page.getByRole('button',{name:'新建相册',exact:true}).click();await page.getByLabel('相册名称').fill(name);await page.getByRole('button',{name:'保存相册',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);}
async function state(page:Page){return page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('travelmap-memories-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const data=await new Promise<any>(resolve=>{const r=db.transaction('state').objectStore('state').get('library');r.onsuccess=()=>resolve(r.result);});db.close();return data;});}
test('section switch stays in place and a pending photo is visible on the map after placement',async({page},info)=>{
 await page.setViewportSize({width:1024,height:680});
 await ready(page);
 const nav=page.getByRole('navigation',{name:'板块切换'});
 const plan=nav.getByRole('link',{name:'旅行规划'});
 const memories=nav.getByRole('link',{name:'旅行记忆'});
 await expect(memories).toHaveAttribute('aria-current','page');
 const location=await nav.boundingBox();
 await plan.click();
 await expect(plan).toHaveAttribute('aria-current','page');
 expect(await nav.boundingBox()).toEqual(location);
 await page.locator('.topbar').screenshot({path:info.outputPath('planning.png')});
 await memories.click();
 await expect(memories).toHaveAttribute('aria-current','page');
 await upload(page,['no-gps']);
 const pending=page.getByRole('button',{name:/待定位照片.*1/});
 await expect(pending).toBeInViewport({ratio:1});
 await pending.click();
 await page.getByRole('button',{name:'no-gps 待定位'}).click();
 const locate=page.getByRole('button',{name:'在地图上定位'});
 await expect.poll(()=>page.getByRole('button',{name:'查看大图'}).locator('img')
   .evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
 await expect(locate).toBeInViewport({ratio:1});
 await page.screenshot({path:info.outputPath('pending.png')});
 await locate.click();
 await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
 await page.locator('.memory-map-canvas').click({position:{x:255,y:165}});
 await page.getByRole('button',{name:'确认位置'}).click();
 await expect(pending).toHaveCount(0);
 await expect(page.locator('.memory-pin[aria-label="no-gps"]')).toBeVisible();
});
test('photo timeline follows album focus, clustered selection, arrows, dates and manual placement',async({page},info)=>{
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ready(page);
 await album(page,'滇北');
 await upload(page,['forest','lake','no-gps']);
 await album(page,'湖畔');
 await upload(page,['mountain','same-location']);
 await page.locator('.memory-album-list').getByRole('button',{name:/滇北/}).click();
 const timeline=page.getByRole('region',{name:'照片时间轴'});
 const cards=timeline.locator('.timeline-item button');
 const pins=page.locator('.memory-pin');
 const stack=page.locator('.memory-pin.stacked');
 await expect(cards).toHaveCount(3);
 await expect(cards.first()).toHaveAttribute('aria-label',/^lake /);
 await expect(stack.locator('img')).toHaveCount(2);
 await expect(stack.locator('.pin-endpoint')).toHaveText('起');
 await expect(page.locator('.memory-pin.dimmed')).toHaveAttribute('aria-label','mountain');
 await expect(page.locator('.pin-endpoint.end')).toHaveText('终');
 await expect(page.locator('.memory-directions')).toHaveAttribute('data-count',/^[1-9]/);
 await page.screenshot({path:info.outputPath('album-focus.png')});
 await page.getByLabel('仅显示此相册').check();
 await expect(pins).toHaveCount(2);
 await expect(stack).toHaveCount(0);
 await page.getByLabel('仅显示此相册').uncheck();
 await stack.click();
 await page.locator('.memory-cluster').getByRole('button',{name:'lake',exact:true}).click();
 await expect(cards.first()).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel('照片名称',{exact:true})).toHaveValue('lake');
 await cards.nth(1).click();
 await expect(page.getByLabel('照片名称',{exact:true})).toHaveValue('forest');
 const selected=page.locator('.memory-pin.selected[aria-label="forest"]');
 await expect(selected).toBeInViewport();
 await expect.poll(async()=>{
   const a=await selected.boundingBox(),b=await page.locator('.memory-stage').boundingBox();
   return a&&b?Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2):Infinity;
 }).toBeLessThan(3);
 await cards.nth(1).press('ArrowRight');
 await expect(page.getByRole('button',{name:'在地图上定位'})).toBeVisible();
 await expect(cards.last()).toHaveAttribute('aria-pressed','true');
 await timeline.getByRole('button',{name:'照片时间轴',exact:true}).click();
 await expect(cards).toHaveCount(0);
 await timeline.getByRole('button',{name:'照片时间轴',exact:true}).click();
 await expect(cards).toHaveCount(3);
 await page.getByRole('button',{name:'关闭照片详情'}).click();
 await page.getByRole('button',{name:/全部旅行记忆.*5 张/}).click();
 await expect(cards).toHaveCount(5);
 await expect(page.locator('.memory-pin.dimmed')).toHaveCount(0);
 await page.getByLabel('照片日期').fill('2026-10-02');
 await expect(pins).toHaveCount(0);
 await expect(timeline).toHaveCount(0);
 await page.getByRole('button',{name:'清除筛选'}).click();
 await expect(cards).toHaveCount(5);
 expect(errors).toEqual([]);
});

test('multi-day albums label starts and omit the overnight leg, including a shared endpoint',async({page},info)=>{
 await ready(page);
 await album(page,'两天的山路');
 await upload(page,['lake','mountain','forest','same-location']);
 const timeline=page.getByRole('region',{name:'照片时间轴'});
 for(const [name,time] of [['forest','12:00'],['same-location','14:00']]){
   await timeline.getByRole('button',{name:new RegExp('^'+name+' ')}).click();
   await page.getByLabel('拍摄时间',{exact:true}).fill('2026-10-02T'+time);
   await page.getByRole('button',{name:'保存照片信息'}).click();
   await expect(timeline.getByRole('button',{name:new RegExp('^'+name+' 2026-10-02')})).toHaveCount(1);
 }
 await page.getByRole('button',{name:'关闭照片详情'}).click();
 await page.getByRole('button',{name:'适配照片范围'}).click();
 await expect(timeline.locator('.timeline-day')).toHaveCount(2);
 await expect(page.locator('.memory-day-label time[datetime="2026-10-01"]')).toBeInViewport();
 await expect(page.locator('.memory-day-label time[datetime="2026-10-02"]')).toBeInViewport();
 await expect(page.locator('.pin-endpoint.loop')).toContainText('起终');
 await expect(page.locator('.pin-endpoint.end')).toHaveCount(1);
 await page.screenshot({path:info.outputPath('two-days.png')});
 const ink=page.locator('.memory-directions');
 const pixels=()=>ink.evaluate((el:HTMLCanvasElement)=>{
   const bytes=el.getContext('2d')!.getImageData(0,0,el.width,el.height).data;
   let same=false,cross=false;
   for(let i=0;i<bytes.length;i+=4){
     if(bytes[i+3]<150)continue;
     if(bytes[i+2]-bytes[i]>70)same=true;
     if(bytes[i]-bytes[i+2]>70)cross=true;
   }
   return {same,cross};
 });
 for(const [same,cross] of [[true,true],[false,true],[false,false],[true,false]]){
   await page.getByRole('button',{name:'编辑相册'}).click();
   await page.getByLabel('同日连线').setChecked(same);
   await page.getByLabel('跨日连线').setChecked(cross);
   if(same&&cross)await page.getByRole('dialog').screenshot({path:info.outputPath('line-options.png')});
   await page.getByRole('button',{name:'保存相册'}).click();
   await expect(page.getByRole('dialog')).toHaveCount(0);
   await expect.poll(pixels).toEqual({same,cross});
   await expect(page.locator('.memory-day-label')).toHaveCount(2);
   if(same&&cross){
     await page.screenshot({path:info.outputPath('both-lines.png')});
     const cluster=page.locator('.memory-pin[aria-label="4 张照片"]');
     for(let i=0;i<5&&!await cluster.count();i++){
       await page.locator('.memory-map .maplibregl-ctrl-zoom-out').click();
       await page.waitForTimeout(450);
     }
     await expect(cluster).toBeVisible();
     await expect(cluster.locator('.memory-day-label')).toContainText('+1');
     await expect(cluster.locator('.pin-endpoint')).toHaveCount(0);
     await expect(page.locator('.memory-map-caption')).toHaveCount(0);
     await expect(ink).toHaveAttribute('data-count','0');
     expect(await ink.evaluate((el:HTMLCanvasElement)=>el.getContext('2d')!
       .getImageData(0,0,el.width,el.height).data.some(value=>value!==0))).toBe(false);
     await page.locator('.memory-stage').screenshot({path:info.outputPath('collapsed.png')});
     await page.getByRole('button',{name:'适配照片范围'}).click();
     await expect(page.locator('.memory-day-label')).toHaveCount(2);
     await expect.poll(pixels).toEqual({same:true,cross:true});
   }
   if(!same&&cross){
     await page.reload();
     await page.locator('.memory-album-list').getByRole('button',{name:/两天的山路/}).click();
     await expect.poll(pixels).toEqual({same,cross});
     await page.getByRole('button',{name:'编辑相册'}).click();
     await expect(page.getByLabel('同日连线')).not.toBeChecked();
     await expect(page.getByLabel('跨日连线')).toBeChecked();
     await page.getByRole('button',{name:'关闭相册编辑'}).click();
   }
 }
 await page.getByLabel('照片日期').fill('2026-10-02');
 await expect(timeline.locator('.timeline-item')).toHaveCount(2);
 await expect(page.locator('.pin-endpoint.start')).toHaveText('起');
 await expect(page.locator('.pin-endpoint.end')).toHaveText('终');
});

test('EXIF import, duplicate handling, manual location cancel/confirm, pan/zoom and reload',async({page})=>{
 await ready(page);await upload(page,['lake','forest','no-gps']);let d=await state(page);expect(d.photos[0].coordinate.longitude).toBe(100);expect(d.photos[1].width).toBe(320);expect(d.photos[1].height).toBe(480);expect(d.photos[2].coordinate).toBeNull();
 await page.getByTestId('memory-files').setInputFiles(fixture('lake'));await expect(page.locator('.memory-feedback')).toContainText('重复 1 张');expect((await state(page)).photos).toHaveLength(3);
 await page.getByRole('button',{name:'照片墙',exact:true}).click();await page.getByRole('button',{name:'no-gps 待定位',exact:true}).click();await page.getByRole('button',{name:'在地图上定位',exact:true}).click();await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
 await page.locator('.memory-map-canvas').click({position:{x:250,y:250}});await expect(page.getByLabel('照片临时位置')).toBeVisible();await page.getByRole('button',{name:'取消定位',exact:true}).click();expect((await state(page)).photos[2].coordinate).toBeNull();
 await page.getByRole('button',{name:'照片墙',exact:true}).click();await page.getByRole('button',{name:'no-gps 待定位',exact:true}).click();await page.getByRole('button',{name:'在地图上定位',exact:true}).click();await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');await page.waitForTimeout(800);await page.locator('.memory-map-canvas').click({position:{x:350,y:280}});
 const pin=page.getByLabel('照片临时位置'),lng=await pin.getAttribute('data-longitude');const box=(await page.locator('.memory-map-canvas').boundingBox())!;await page.mouse.move(box.x+600,box.y+350);await page.mouse.down();await page.mouse.move(box.x+680,box.y+390,{steps:10});await page.mouse.up();await page.mouse.wheel(0,-250);await page.waitForTimeout(500);expect(await pin.getAttribute('data-longitude')).toBe(lng);
 await page.getByRole('button',{name:'确认位置',exact:true}).click();await expect(page.getByLabel('手动定位')).toHaveCount(0);expect((await state(page)).photos[2].coordinate.longitude).toBeCloseTo(Number(lng),6);await page.reload();await page.getByRole('button',{name:'照片墙',exact:true}).click();await expect(page.locator('.memory-photo-card')).toHaveCount(3);await page.screenshot({path:'docs/memories-wall.png'});
});
test('three albums, independent order, full ZIP restore in clean browser, deletion preserves originals',async({page,browser},info)=>{
 await ready(page);await album(page,'川西记忆');await upload(page,['lake','mountain','forest']);await album(page,'云南记忆');await upload(page,['no-gps']);await album(page,'西藏记忆');await page.getByTestId('memory-files').setInputFiles([fixture('lake'),fixture('forest')]);await expect(page.locator('.memory-feedback')).toContainText('重复 2 张');
 await page.getByRole('button',{name:'照片墙',exact:true}).click();await page.getByRole('button',{name:'上移 forest',exact:true}).click();let d=await state(page);expect(d.albums).toHaveLength(3);expect(d.photos).toHaveLength(4);expect(d.memberships.filter((m:any)=>m.albumId===d.albums[2].id).find((m:any)=>m.photoId===d.photos[2].id).order).toBe(0);
 await page.getByRole('button',{name:'记忆备份',exact:true}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载完整备份',exact:true}).click();const dest=info.outputPath('memories.zip');await (await download).saveAs(dest);
 const context=await browser.newContext();const restored=await context.newPage();await ready(restored);restored.on('dialog',x=>x.accept());await restored.getByTestId('memory-restore').setInputFiles(dest);await expect(restored.locator('.memory-feedback')).toContainText('备份已恢复');const r=await state(restored);expect(r.photos).toHaveLength(4);expect(r.albums).toHaveLength(3);expect(r.memberships).toHaveLength(6);expect(r.photos[0].fileHash).toBe(d.photos[0].fileHash);
 await restored.getByRole('button',{name:/川西记忆.*3 张/}).click();await restored.getByRole('button',{name:'删除相册',exact:true}).click();await expect.poll(async()=>(await state(restored)).albums.length).toBe(2);expect((await state(restored)).photos).toHaveLength(4);
 await restored.getByRole('button',{name:'照片墙',exact:true}).click();await expect(restored.locator('.memory-photo-card')).toHaveCount(4);await restored.getByLabel('选择 lake',{exact:true}).check();await restored.getByRole('button',{name:'删除照片',exact:true}).click();await expect.poll(async()=>(await state(restored)).photos.length).toBe(3);expect((await state(restored)).memberships.some((m:any)=>m.photoId===r.photos[0].id)).toBe(false);await context.close();
 await page.getByRole('button',{name:'关闭备份',exact:true}).click();await page.getByRole('button',{name:'相册',exact:true}).click();await page.screenshot({path:'docs/memories-albums.png'});
});
test('failed blob writes roll back metadata; unsupported images fail visibly',async({page})=>{
 await ready(page);await upload(page,['lake']);await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args:any[]){if(this.name==='files')throw new DOMException('Test quota','QuotaExceededError');return original.apply(this,args as any);};});await page.getByTestId('memory-files').setInputFiles(fixture('forest'));await expect(page.locator('.memory-feedback')).toContainText('失败 1 张');expect((await state(page)).photos).toHaveLength(1);await page.reload();await page.getByTestId('memory-files').setInputFiles({name:'test.heic',mimeType:'image/heic',buffer:Buffer.from('unsupported')});await expect(page.locator('.memory-feedback')).toContainText('HEIC 请先转换');expect((await state(page)).photos).toHaveLength(1);
});
test('cluster selection, photo editing, lightbox navigation and album membership controls',async({page})=>{
 await ready(page);await album(page,'山水相册');await upload(page,['lake','mountain','forest','same-location']);await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');await expect(page.getByRole('button',{name:'2 张照片',exact:true})).toBeVisible();await page.getByRole('button',{name:'2 张照片',exact:true}).click();await page.locator('.memory-cluster').getByRole('button',{name:'lake',exact:true}).click();await expect(page.getByLabel('照片详情',{exact:true})).toBeVisible();await page.getByLabel('照片名称',{exact:true}).fill('湖畔清晨');await page.getByLabel('照片故事').fill('合成照片，用于本地测试。');await page.getByRole('button',{name:'保存照片信息'}).click();await expect.poll(async()=>(await state(page)).photos[0].title).toBe('湖畔清晨');await page.getByRole('button',{name:'查看大图'}).click();await expect(page.getByRole('dialog',{name:'照片大图'})).toBeVisible();await page.keyboard.press('ArrowRight');await expect(page.locator('.memory-lightbox figcaption')).toContainText('mountain');await page.keyboard.press('Escape');await expect(page.getByRole('dialog',{name:'照片大图'})).toHaveCount(0);
 await page.getByRole('button',{name:'关闭照片详情'}).click();await page.getByRole('button',{name:'编辑相册'}).click();await page.getByLabel('相册封面').selectOption({label:'forest'});await page.getByLabel('同日连线').uncheck();await page.getByRole('button',{name:'保存相册'}).click();expect((await state(page)).albums[0]).toMatchObject({sameDayLines:false,crossDayLines:false});
 await page.getByRole('button',{name:'照片墙',exact:true}).click();await page.getByLabel('选择 mountain',{exact:true}).check();await page.getByRole('button',{name:'移出此相册',exact:true}).click();expect((await state(page)).photos).toHaveLength(4);expect((await state(page)).memberships).toHaveLength(3);await page.getByRole('button',{name:'地图',exact:true}).click();await page.getByLabel('仅显示此相册').check();await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');await page.waitForTimeout(1000);await page.screenshot({path:'docs/memories-map.png'});
});

