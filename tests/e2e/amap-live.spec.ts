// Opt-in real service check. Normal test runs skip this and spend no Amap quota.
import {test,expect} from '@playwright/test';
test('live Amap search and reverse geocoding through the local server',async({page})=>{
  test.skip(process.env.TRAVELMAP_LIVE_AMAP!=='1','Set TRAVELMAP_LIVE_AMAP=1 for a deliberate small real-service check.');
  const direct:string[]=[];page.on('request',request=>{if(new URL(request.url()).hostname.endsWith('amap.com'))direct.push(request.url());});
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByRole('textbox',{name:'搜索区域或景点'}).fill('丽江古城大水车');
  const results=page.getByLabel('地点搜索结果');await results.getByRole('button',{name:/大水车/}).first().click({timeout:25000});
  const detail=page.getByRole('region',{name:'景点详情'});await expect(detail).toContainText('地点资料 © 高德地图');await page.waitForTimeout(850);
  await page.screenshot({path:'docs/phase3-live-search.png'});
  const map=page.getByTestId('map-canvas'),bounds=(await map.boundingBox())!;
  await map.click({position:{x:bounds.width/2+40,y:bounds.height/2+140}});
  const marker=page.getByRole('img',{name:'临时地图选点准星'}),longitude=await marker.getAttribute('data-longitude'),latitude=await marker.getAttribute('data-latitude');
  await expect(page.getByRole('region',{name:'地图选点'}).getByText('© 高德地图')).toBeVisible({timeout:25000});
  expect(await marker.getAttribute('data-longitude')).toBe(longitude);expect(await marker.getAttribute('data-latitude')).toBe(latitude);
  await page.screenshot({path:'docs/phase3-live-reverse.png'});expect(direct).toEqual([]);
});

test('live driving route between two real parking areas',async({page})=>{
  test.skip(process.env.TRAVELMAP_LIVE_AMAP!=='1','Requires deliberate real-service verification.');
  const response=await page.request.get(`/api/places/search?q=${encodeURIComponent('丽江古城停车场')}`);expect(response.ok()).toBe(true);
  const places=(await response.json()).places.slice(0,2);expect(places).toHaveLength(2);
  await page.addInitScript(onlinePlaces=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify({customPlaces:[],favorites:[],onlinePlaces,stops:onlinePlaces.map((p:{id:string})=>({placeId:p.id,role:'visit'}))})),places);
  const routeResponse=page.waitForResponse(response=>response.url().includes('/api/routes/driving')&&response.status()===200);
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();const route=await (await routeResponse).json();
  expect(route.provider).toBe('amap');expect(route.complete).toBe(true);expect(route.totalDistanceMeters).toBeGreaterThan(0);expect(route.segments[0].geometry.length).toBeGreaterThan(2);
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-status','ready');await expect(page.getByRole('img',{name:'道路起点',exact:true})).toHaveCount(1);await expect(page.getByRole('img',{name:'道路终点',exact:true})).toHaveCount(1);
  await page.getByRole('button',{name:'查看整条路线'}).click();await page.waitForTimeout(1000);await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.screenshot({path:'docs/phase4-live-route.png'});
});


test('live three-day overview preserves all actual roads while switching days',async({page})=>{
  test.skip(process.env.TRAVELMAP_LIVE_AMAP!=='1','Requires deliberate real-service verification.');test.setTimeout(90000);
  const response=await page.request.get(`/api/places/search?q=${encodeURIComponent('丽江古城停车场')}`);expect(response.ok()).toBe(true);const places=(await response.json()).places.slice(0,4);expect(places).toHaveLength(4);
  const days=[{id:'day-1'},{id:'day-2'},{id:'day-3'}];
  await page.addInitScript(({places,days})=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify({tripId:'live-three-days',tripName:'丽江三日道路验收',days,activeDayId:'day-1',onlinePlaces:places,stops:days.flatMap((d,i)=>places.slice(i,i+2).map((p:{id:string})=>({placeId:p.id,dayId:d.id,role:'visit'})))})),{places,days});
  const responses:Promise<any>[]=[];page.on('response',response=>{if(response.url().includes('/api/routes/driving'))responses.push(response.json());});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();const map=page.getByTestId('map-canvas');await expect(map).toHaveAttribute('data-route-segment-count','3',{timeout:60000});
  const actual=await Promise.all(responses);expect(actual).toHaveLength(3);expect(actual.every(r=>r.complete&&r.provider==='amap'&&r.segments[0].geometry.length>2)).toBe(true);
  for(const day of days){await page.getByRole('combobox',{name:'当前旅行日'}).selectOption(day.id);await expect(map).toHaveAttribute('data-route-segment-count','3');}
  await page.getByRole('button',{name:/^(返回)?路线总览$/}).click();await expect(map).toHaveAttribute('data-route-view','overview');await page.waitForTimeout(1200);expect(responses).toHaveLength(3);
  await page.getByRole('region',{name:'旅行日管理'}).scrollIntoViewIfNeeded();await page.screenshot({path:'docs/phase6-live-overview.png'});
  console.log(JSON.stringify(actual.map(r=>({dayId:r.dayId,distanceMeters:r.totalDistanceMeters,durationSeconds:r.totalDurationSeconds,vertices:r.segments[0].geometry.length}))));
});
