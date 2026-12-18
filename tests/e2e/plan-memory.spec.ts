import {test,expect} from './fixtures';

test('only promoted favorites create albums with stop and free photo placement',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const places=['古城','观景台','湖畔'].map((name,i)=>({
    id:'custom-stop'+i,sourceId:'custom-stop'+i,name,source:'user',category:'viewpoint',address:'云南',updatedAt:'2026-12-10',
    coordinate:{longitude:100.2+i*.5,latitude:26.87+i*.3,coordinateSystem:'WGS84'}
  }));
  const seed={tripId:'memory-trip',tripName:'滇西两日',days:[{id:'day-1'},{id:'day-2'}],startDate:'2031-05-01',activeDayId:'day-1',customPlaces:places,
    stops:places.map((p,i)=>({placeId:p.id,dayId:i===2?'day-2':'day-1',role:i===1?'waypoint':'visit'}))};
  await page.addInitScript(data=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data));},seed);
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.route('**/api/routes/driving',async r=>{
    const {points,dayId,strategy}=r.request().postDataJSON();
    const geometry=points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]);
    await r.fulfill({json:{id:dayId,dayId,strategy,provider:'fixture',coordinateSystem:'WGS84',complete:true,
      updatedAt:new Date().toISOString(),totalDistanceMeters:2000,totalDurationSeconds:480,
      segments:[{id:'road',originId:points[0].id,destinationId:points[1].id,originName:'古城',destinationName:'观景台',
        status:'ready',geometry,roads:[],warnings:[],distanceMeters:2000,durationSeconds:480,tollYuan:0}]}});
  });
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  const data=()=>page.evaluate(()=>new Promise<any>(resolve=>{
    const db=indexedDB.open('travelmap-memories-v1');
    db.onsuccess=()=>{const r=db.result.transaction('state').objectStore('state').get('library');
      r.onsuccess=()=>{resolve(r.result);db.result.close();};};
  }));
  async function upload(selector:string,file:string){
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),click(selector)]);
    await picker.setFiles('tests/fixtures/memories/'+file+'.jpg');
    await expect(page.locator('.memory-feedback')).toContainText('导入 1 张');
    await expect.poll(async()=> (await data()).photos.some((p:any)=>p.title===file)).toBe(true);
  }
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click({timeout:10000});
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','1');
  await click('保存草稿');
  await expect(page.locator('.save-guide[data-kind=route]')).toContainText('草稿');
  await click('计划');
  await expect(page.getByRole('heading',{name:'旅行计划（0）'})).toBeVisible();
  await expect(page.getByRole('tab',{name:/路线收藏/})).toHaveCount(0);
  await click('前往草稿');
  await expect(page.getByRole('heading',{name:'路线草稿（1）'})).toBeVisible();
  await expect(page.getByRole('tab',{name:/地点收藏/})).toHaveCount(0);
  await expect(page.locator('.favorite-route-card')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'导入旅行记忆'})).toHaveCount(0);
  await click('加入旅行计划');
  await expect(page.locator('.save-guide[data-kind=plan]')).toContainText('计划');
  await expect(page.getByRole('heading',{name:'旅行计划（1）'})).toBeVisible();
  await page.getByRole('button',{name:'草稿',exact:true}).click();
  await click('查看旅行计划');
  await expect(page.locator('.save-guide')).toHaveCount(0);
  await expect(page.locator('.favorite-route-card')).toHaveCount(1);
  await page.waitForTimeout(350);
  await page.screenshot({path:test.info().outputPath('plans.png')});
  await click('导入旅行记忆');
  await expect(page).toHaveURL(/memories$/);
  await expect(page.locator('.save-guide[data-kind=memory]')).toContainText('旅行记忆 › 我的相册');
  await expect(page.locator('.memory-stop-pin')).toHaveCount(3);
  await expect(page.locator('.plan-stop-list span')).toHaveText(['古城','观景台','湖畔']);
  await page.waitForTimeout(1250);
  await page.screenshot({path:test.info().outputPath('album.png')});
  await upload('第 1 天 · 在观景台上传照片','lake');
  const first=await data();
  expect(first.albums[0].route.roads).toHaveLength(1);
  expect(first.albums[0].endDate).toBe('2031-05-02');
  expect(first.photos[0].coordinate).toEqual(places[1].coordinate);
  expect(first.photos[0].originalCoordinate).not.toBeNull();
  await upload('第 2 天 · 湖畔 · 上传照片','forest');
  expect((await data()).photos[1].coordinate).toEqual(places[2].coordinate);
  await upload('导入照片','no-gps');
  await click('照片墙');await click('no-gps 待定位');await click('在地图上定位');
  await page.locator('.memory-map-canvas canvas').click({position:{x:290,y:330}});
  await click('确认位置');
  await expect.poll(async()=>(await data()).photos[2].locationSource).toBe('manual');
  expect((await data()).memberships).toHaveLength(3);
  await page.getByRole('link',{name:'旅行规划'}).click();
  await expect(page.locator('.memory-stop-pin')).toHaveCount(0);
  await click('导入旅行记忆');
  await expect(page.locator('.plan-stops')).toBeVisible();
  await expect(page.locator('.save-guide')).toHaveCount(0);
  expect((await data()).albums).toHaveLength(1);
  await page.getByRole('link',{name:'旅行规划'}).click();
  await page.getByRole('button',{name:'草稿',exact:true}).click();
  await click('更多草稿操作');await click('删除草稿');await click('确认删除草稿');
  await page.reload();await click('计划');
  await expect(page.getByRole('heading',{name:'旅行计划（1）'})).toBeVisible();
  await click('导入旅行记忆');
  await expect(page.locator('.plan-stops')).toBeVisible();
  expect((await data()).albums).toHaveLength(1);
  await page.reload();
  await page.locator('.memory-album-row').filter({hasText:'滇西两日'}).click();
  await expect(page.locator('.memory-stop-pin')).toHaveCount(3);
  await click('隐藏路线');await expect(page.locator('.memory-stop-pin')).toHaveCount(0);
  await click('显示路线');await expect(page.locator('.memory-stop-pin')).toHaveCount(3);
  expect(errors).toEqual([]);
});
