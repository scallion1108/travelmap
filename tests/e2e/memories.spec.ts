import {test,expect,type Page} from './fixtures';
import path from 'node:path';
import {readFileSync} from 'node:fs';
const fixture=(name:string)=>path.resolve('tests/fixtures/memories/'+name+'.jpg');
async function ready(page:Page){await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));await page.goto('/memories');await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();}
async function upload(page:Page,names:string[]){await page.getByTestId('memory-files').setInputFiles(names.map(fixture));await expect(page.locator('.memory-feedback')).toContainText('导入 '+names.length+' 张');}
async function album(page:Page,name:string){await page.getByRole('button',{name:'新建相册',exact:true}).click();await page.getByLabel('相册名称').fill(name);await page.getByRole('button',{name:'保存相册',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);}
async function state(page:Page){return page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('travelmap-memories-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const data=await new Promise<any>(resolve=>{const r=db.transaction('state').objectStore('state').get('library');r.onsuccess=()=>resolve(r.result);});db.close();return data;});}
async function replayAlbum(page:Page,count:number,longitudeStep=0,overnight=false){
 await page.setViewportSize({width:1239,height:850});
 await ready(page);
 await album(page,'叠放测试');
 await page.getByTestId('memory-files').setInputFiles(Array.from({length:count},(_,i)=>({
   name:'frame'+i+'.jpg',mimeType:'image/jpeg',
   buffer:Buffer.concat([readFileSync(fixture(i%2?'forest':'lake')),Buffer.from([i])])
 })));
 await expect(page.locator('.memory-feedback')).toContainText('导入 '+count+' 张');
 // Synthetic coordinates in this test's isolated browser context.
 await page.evaluate(async ({step,overnight})=>{
   const db=await new Promise<IDBDatabase>(resolve=>{
     const r=indexedDB.open('travelmap-memories-v1');r.onsuccess=()=>resolve(r.result);
   });
   const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
   const request=store.get('library');
   request.onsuccess=()=>{
     const d=request.result;
     if(overnight)d.albums[0].sameDayLines=d.albums[0].crossDayLines=false;
     d.photos.forEach((p:any,i:number)=>{
       p.coordinate={...d.photos[0].coordinate,longitude:100+i*step};
       p.capturedAt=(overnight&&i>=2?'2026-10-02':'2026-10-01')+'T10:00:0'+i;
     });
     store.put(d,'library');
   };
   await new Promise<void>(resolve=>{tx.oncomplete=()=>resolve();});
   db.close();
 },{step:longitudeStep,overnight});
 await page.reload();
 await page.locator('.memory-album-list').getByRole('button',{name:/叠放测试/}).click();
}
async function checkContinuousInk(page:Page,duration:number){
 // Sample actual ink in the unmasked part of the map throughout the movement.
 const samples=await page.locator('.replay-ink').evaluate(async (element,ms)=>{
   const canvas=element as HTMLCanvasElement,ctx=canvas.getContext('2d')!;
   const deck=document.querySelector('.story .slide-deck')!;
   const start=performance.now(),counts:number[]=[];
   do{
     const x=Math.ceil(deck.getBoundingClientRect().width*canvas.width/canvas.clientWidth);
     const rgba=ctx.getImageData(x,0,canvas.width-x,canvas.height).data;
     let count=0;
     for(let i=3;i<rgba.length;i+=4)if(rgba[i]>18)count++;
     counts.push(count);
     await new Promise(r=>setTimeout(r,80));
   }while(performance.now()-start<ms);
   return counts;
 },duration);
 expect(samples.length).toBeGreaterThan(4);
 expect(Math.min(...samples)).toBeGreaterThan(0);
}
test('replay flies between distant stops and returns to the full map before restarting',async({page},info)=>{
 await replayAlbum(page,2,5);
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 await expect(replay).toHaveAttribute('data-scene','intro');
 await expect(replay.locator('.viewer-info h2')).toHaveText('frame0');
 await expect(replay).toHaveAttribute('data-idle','true');
 await expect(replay.locator('.viewer-info h2')).toHaveText('frame1',{timeout:8500});
 await expect(replay.locator('.replay-map')).toHaveAttribute('data-anchor','1');
 await checkContinuousInk(page,3200);
 const area=(await replay.locator('.replay-map').boundingBox())!;
 const deck=(await replay.locator('.slide-deck').boundingBox())!;
 const marker=(await replay.locator('.replay-pin.current .memory-pin').boundingBox())!;
 expect(Math.abs(marker.x+marker.width/2-area.x-(area.width+deck.width)/2)).toBeLessThan(3);
 await expect(replay.locator('.replay-pin')).toHaveCount(2);
 await page.screenshot({path:info.outputPath('portrait.png')});
 await page.keyboard.press('Space');
 await expect(replay.getByRole('button',{name:'继续回放'})).toBeVisible();
 await page.keyboard.press('Space');
 await expect(replay).toHaveAttribute('data-scene','end',{timeout:7500});
 await expect(replay.locator('.story-title')).toHaveCount(0);
 await expect(replay.locator('.viewer-top strong')).toHaveText('叠放测试');
 const summary=replay.locator('.story-summary');
 await expect(summary).toContainText('2 张照片');
 await page.waitForTimeout(3100);
 await expect(replay.locator('.memory-directions')).toHaveAttribute('data-count',/^[1-9]/);
 await expect(replay.locator('.replay-pin')).toHaveCount(2);
 const overviewMap=(await replay.locator('.replay-map').boundingBox())!;
 expect((await summary.boundingBox())!.y).toBeGreaterThanOrEqual(overviewMap.y+overviewMap.height);
 expect(overviewMap.height).toBeCloseTo(area.height,0);
 await page.screenshot({path:info.outputPath('overview.png')});
 await summary.getByRole('button',{name:'再次回放'}).click();
 await expect(replay).toHaveAttribute('data-scene','intro');
 await expect(replay.locator('.story-title')).toBeVisible();
 await expect(summary).toHaveCount(0);
 await expect(replay.locator('.replay-pin')).toHaveCount(0);
 await expect(replay.locator('.viewer-info h2')).toHaveText('frame0');
 await page.keyboard.press('Escape');
});

test('replay bubbles open around a fixed centre after arrival and leave previous pins visible',async({page})=>{
 await replayAlbum(page,3,.06);
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 const pins=replay.locator('.replay-pin');
 await expect(pins).toHaveCount(1);
 await page.keyboard.press('Space');
 await expect(pins.first()).toHaveCSS('visibility','hidden');
 await expect(pins.first()).toHaveCSS('visibility','visible');
 await page.keyboard.press('ArrowRight');
 await expect(pins).toHaveCount(2);
 await expect(pins.first()).toHaveCSS('visibility','visible');
 await expect(pins.last()).toHaveCSS('visibility','hidden');
 const bubble=pins.last().locator('.frame-0');
 await expect(bubble).toHaveCSS('animation-name','replay-bubble');
 const samples=await bubble.evaluate(el=>{
   const animation=el.getAnimations().find(a=>a instanceof CSSAnimation&&a.animationName==='replay-bubble')!;
   animation.pause();
   const duration=Number(animation.effect!.getTiming().duration);
   return [0,.64,1].map(t=>{
     animation.currentTime=t*duration;
     const box=el.getBoundingClientRect();
     return {x:box.x+box.width/2,y:box.y+box.height/2,width:box.width};
   });
 });
 expect(samples[0].width).toBeLessThan(samples[2].width*.25);
 expect(samples[1].width).toBeGreaterThan(samples[2].width);
 for(const sample of samples){
   expect(sample.x).toBeCloseTo(samples[2].x,1);
   expect(sample.y).toBeCloseTo(samples[2].y,1);
 }
 await page.keyboard.press('Escape');
});

test('replay keeps a burst hidden if advancing before the camera settles',async({page})=>{
 await replayAlbum(page,3);
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 await replay.getByRole('button',{name:'暂停回放'}).click();
 await page.keyboard.press('ArrowRight');
 const pin=replay.locator('.replay-pin');
 await expect(pin).toHaveCount(1);
 await page.keyboard.press('ArrowRight');
 await expect(pin).toHaveAttribute('data-count','2');
 await expect(pin).toHaveCSS('visibility','hidden');
 await expect(pin).toHaveCSS('visibility','visible');
 await expect(pin.locator('.frame-0 img')).toHaveAttribute('alt','frame1');
 await page.keyboard.press('Escape');
});

test('replay speed adjusts the current dwell and stays selected through pause and restart',async({page},info)=>{
 await replayAlbum(page,2);
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 const speeds=replay.getByRole('group',{name:'播放速度'});
 const button=(name:string)=>speeds.getByRole('button',{name,exact:true});
 await expect(button('慢')).toHaveAttribute('aria-pressed','true');
 await expect(button('慢')).toHaveAttribute('title',/1\.5×/);
 await expect(button('中')).toHaveAttribute('title',/2×/);
 await expect(button('快')).toHaveAttribute('title',/3×/);
 const heading=replay.locator('.viewer-info h2');
 await expect(heading).toHaveText('frame0');
 await page.waitForTimeout(2400);
 await button('快').click();
 await expect(replay.getByRole('button',{name:'暂停回放'})).toBeVisible();
 await expect(button('快')).toHaveAttribute('aria-pressed','true');
 await page.waitForTimeout(450);
 await expect(heading).toHaveText('frame0');
 await expect(heading).toHaveText('frame1',{timeout:1700});
 await replay.getByRole('button',{name:'暂停回放'}).click();
 await button('中').click();
 await expect(speeds.locator('[aria-pressed=true]')).toHaveText('中');
 await expect(replay.getByRole('button',{name:'继续回放'})).toBeVisible();
 await page.screenshot({path:info.outputPath('speed.png')});
 await replay.getByRole('button',{name:'重新播放'}).click();
 await expect(replay).toHaveAttribute('data-scene','intro');
 await expect(button('中')).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('Escape');
});

test('replay waits for decoding, scatters three mixed frames and holds the map',async({page},info)=>{
 await replayAlbum(page,6);
 await page.evaluate(()=>{
   const original=HTMLImageElement.prototype.decode;
   HTMLImageElement.prototype.decode=async function(){
     if(this.alt==='frame1')await new Promise<void>(resolve=>{(window as any).finishDecode=resolve;});
     return original.call(this);
   };
 });
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 await expect(replay).toHaveAttribute('data-scene','intro');
 const current=replay.locator('.replay-slide[data-depth="0"] img');
 await expect(current).toHaveAttribute('alt','frame0');
 await page.getByRole('button',{name:'暂停回放'}).click();
 await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>!!(window as any).finishDecode);
 await expect(current).toHaveAttribute('alt','frame0');
 await page.evaluate(()=>(window as any).finishDecode());
 await expect(current).toHaveAttribute('alt','frame1');
 const poses:string[]=[];
 const widths:number[]=[];
 for(let i=2;i<6;i++){
   await page.keyboard.press('ArrowRight');
   await expect(current).toHaveAttribute('alt','frame'+i);
   await expect(replay.locator('.replay-slide')).toHaveCount(3);
   await expect(replay.locator('.replay-map')).toHaveAttribute('data-anchor','0');
   await page.waitForTimeout(680);
   const card=replay.locator('.replay-slide[data-depth="0"]');
   const box=(await card.boundingBox())!,area=(await replay.locator('.slide-deck').boundingBox())!;
   widths.push(area.width);
   await expect(replay.locator('.replay-pin')).toHaveCount(1);
   await expect(replay.locator('.replay-pin .pin-count')).toHaveText(String(i+1));
   expect(box.x).toBeGreaterThanOrEqual(area.x);
   expect(box.y).toBeGreaterThanOrEqual(area.y);
   expect(box.x+box.width).toBeLessThanOrEqual(area.x+area.width);
   expect(box.y+box.height).toBeLessThanOrEqual(area.y+area.height);
   poses.push(await card.evaluate(el=>getComputedStyle(el).transform));
   if(i===2||i===5)await page.screenshot({path:info.outputPath('stack-'+i+'.png')});
 }
 expect(new Set(poses).size).toBe(4);
 expect(new Set(widths).size).toBe(1);
 await page.keyboard.press('Escape');
});

test('replay keeps both dashed trails painted during a split change with album lines disabled',async({page},info)=>{
 await replayAlbum(page,3,.055,true);
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 const pins=replay.locator('.replay-pin'),ink=replay.locator('.replay-ink');
 await expect(ink).toHaveAttribute('data-count','2');
 await expect(ink).toHaveAttribute('data-overnight','1');
 await expect(pins).toHaveCount(1);
 await page.keyboard.press('Space');
 await page.waitForTimeout(1700);
 const deck=replay.locator('.slide-deck');
 const width=(await deck.boundingBox())!.width;
 await page.keyboard.press('ArrowRight');
 await expect(pins).toHaveCount(2);
 await checkContinuousInk(page,1800);
 const narrow=(await deck.boundingBox())!.width;
 expect(width-narrow).toBeGreaterThan(150);
 await page.screenshot({path:info.outputPath('trail.png')});
 await page.keyboard.press('ArrowRight');
 await expect(pins).toHaveCount(3);
 await page.waitForTimeout(1750);
 expect((await deck.boundingBox())!.width).toBeCloseTo(width,0);
 await expect(replay.locator('.replay-pin.current img')).toHaveAttribute('alt','frame2');
 await page.screenshot({path:info.outputPath('overnight.png')});
 await page.keyboard.press('ArrowLeft');
 await expect(pins).toHaveCount(2);
 await expect(ink).toHaveAttribute('data-count','2');
 await page.keyboard.press('Escape');
 expect((await state(page)).albums[0]).toMatchObject({sameDayLines:false,crossDayLines:false});
});

test('journey replay, gallery, local footprint totals and automatic album cover',async({page},info)=>{
 await page.setViewportSize({width:1239,height:850});
 const errors:string[]=[],reverse:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().includes('/api/places/reverse'))reverse.push(r.url());});
 await ready(page);
 await album(page,'秋日 · 滇西北');
 await upload(page,['lake','mountain','forest','no-gps']);
 await page.getByRole('button',{name:'关闭提示'}).click();
 await expect(page.locator('.memory-album-list .journey-cover')).toBeVisible();
 await page.getByRole('button',{name:'旅行足迹'}).click();
 const stats=page.getByRole('dialog',{name:'旅行足迹'});
 await expect(stats).toContainText('云南');
 await expect(stats).toContainText('已定位 3 张');
 await expect(stats.locator('.footprint-totals b').first()).toHaveText('4');
 await page.screenshot({path:info.outputPath('stats.png')});
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'旅行回放'}).click();
 const replay=page.getByRole('dialog',{name:'旅行回放'});
 await expect(replay.locator('.viewer-info h2')).toHaveText('lake');
 await expect(replay.locator('.replay-map')).toHaveAttribute('data-legs','0');
 await expect(replay.locator('.viewer-info h2')).toHaveText('mountain',{timeout:8000});
 await page.getByRole('button',{name:'暂停回放'}).click();
 await expect(replay.locator('.replay-map')).toHaveAttribute('data-legs','1');
 await expect(replay.locator('.memory-directions')).toHaveAttribute('data-count',/^[1-9]/);
 await page.screenshot({path:info.outputPath('replay.png')});
 await page.keyboard.press('ArrowRight');
 await expect(replay.locator('.replay-map')).toHaveAttribute('data-legs','2');
 await page.getByLabel('回放进度').fill('4');
 await expect(replay.locator('.viewer-info')).toContainText('未定位');
 await expect(replay.locator('.replay-map')).toHaveAttribute('data-anchor','2');
 await page.getByRole('button',{name:'重新播放'}).click();
 await expect(replay).toHaveAttribute('data-scene','intro');
 await expect(replay.locator('.viewer-info h2')).toHaveText('lake');
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'相册',exact:true}).click();
 await expect(page.locator('.memory-album-card .journey-cover')).toHaveCount(1);
 await page.screenshot({path:info.outputPath('covers.png')});
 await page.getByRole('button',{name:'编辑相册'}).click();
 await page.getByLabel('相册封面').selectOption({label:'forest'});
 await page.getByRole('button',{name:'保存相册'}).click();
 await expect(page.locator('.memory-album-card img')).toBeVisible();
 await page.getByRole('button',{name:'照片墙'}).click();
 await page.getByRole('button',{name:'lake 已定位'}).dblclick();
 const full=page.getByRole('dialog',{name:'照片大图'});
 await expect(full.locator('.viewer-info h2')).toHaveText('lake');
 await full.getByRole('button',{name:'放大照片'}).click();
 await expect(full.locator('.viewer-photo.zoomed')).toBeVisible();
 await page.keyboard.press('ArrowRight');
 await expect(full.locator('.viewer-info h2')).toHaveText('mountain');
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'关闭照片详情'}).click();
 await page.getByLabel('位置筛选').selectOption('unlocated');
 await expect(page.getByRole('button',{name:'旅行回放'})).toHaveCount(0);
 await page.getByRole('button',{name:'旅行足迹'}).click();
 await expect(stats).toContainText('已定位 0 张');
 expect(reverse).toEqual([]);
 expect(errors).toEqual([]);
});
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
 await page.getByRole('button',{name:'筛选照片'}).click();
 await page.getByLabel('仅显示此相册').check();
 await expect(pins).toHaveCount(2);
 await expect(stack).toHaveCount(0);
 await page.getByLabel('仅显示此相册').uncheck();
 await page.getByRole('button',{name:'完成',exact:true}).click();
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
 await page.getByRole('button',{name:'筛选照片'}).click();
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
 await page.getByRole('button',{name:'筛选照片'}).click();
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
 await page.getByRole('button',{name:'照片墙',exact:true}).click();await page.getByLabel('选择 mountain',{exact:true}).check();await page.getByRole('button',{name:'移出此相册',exact:true}).click();expect((await state(page)).photos).toHaveLength(4);expect((await state(page)).memberships).toHaveLength(3);await page.getByRole('button',{name:'地图',exact:true}).click();await page.getByRole('button',{name:'筛选照片'}).click();await page.getByLabel('仅显示此相册').check();await page.getByRole('button',{name:'完成',exact:true}).click();await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');await page.waitForTimeout(1000);await page.screenshot({path:'docs/memories-map.png'});
});

