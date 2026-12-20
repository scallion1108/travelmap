import {plannerData} from './planner-data';
import {test,expect,type Page} from './fixtures';

async function openHotels(page:Page,overnight=false){
  const places=['古城','观景台','雪山','湖畔','山间客栈'].map((name,i)=>({
    id:'custom-o'+i,sourceId:'custom-o'+i,name,source:'user',category:'viewpoint',address:'云南',updatedAt:'2026-12-10',
    coordinate:{longitude:100.2+i*.04,latitude:26.87,coordinateSystem:'WGS84'}
  }));
  const days=[{id:'day-1'},{id:'day-2'},{id:'day-3'}];
  const seed={tripId:'origin-trip',startDate:'2031-03-01',days,activeDayId:'day-1',routeViewMode:'overview',customPlaces:places,
    stops:[...places.slice(0,4).map((v,i)=>({placeId:v.id,dayId:i===3?'day-2':'day-1',role:i===1?'waypoint':'visit'})),
      ...overnight?days.slice(0,2).map(day=>({dayId:day.id,placeId:places[4].id,role:'lodging',stay:{bookingId:'booked',rooms:2,rate:188}})):[]]};
  await page.addInitScript(data=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data)),seed);
  const queries:URLSearchParams[]=[];
  await page.route('**/api/places/hotels?*',async r=>{
    const params=new URL(r.request().url()).searchParams;
    const n=queries.push(params);
    const longitude=Number(params.get('longitude')),latitude=Number(params.get('latitude'));
    const matches=[.012,.001].map((delta,i)=>({...places[0],name:'酒店'+n+'-'+i,category:'hotel',
      source:'amap',id:'amap-HOTEL12'+i,sourceId:'HOTEL12'+i,coordinate:{longitude:longitude+delta,latitude,coordinateSystem:'WGS84'}}));
    if(n===2)await new Promise(resolve=>setTimeout(resolve,650));
    await r.fulfill({json:{places:matches}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
  await page.getByRole('button',{name:'住宿',exact:true}).click();
  const drawer=page.getByRole('dialog',{name:'住宿安排'});
  const map=page.getByTestId('map-canvas');
  const day=drawer.getByLabel('查看旅行日');
  const origin=drawer.getByLabel('查找附近住宿',{exact:true});
  const checkin=drawer.getByLabel('入住',{exact:true}),checkout=drawer.getByLabel('退房',{exact:true});
  return {drawer,map,day,origin,checkin,checkout,queries,places,seed};
}

test('hotel origins follow the day, map picks search once and never create a route stop',async({page})=>{
  const {drawer,map,day,origin,checkin,checkout,queries,places,seed}=await openHotels(page);
  await expect(map).toHaveAttribute('data-route-view','day-1');
  await expect(origin.locator('option')).toHaveText(['1 · 起点 · 古城','2 · 途经点 · 观景台','3 · 终点 · 雪山','在地图上选点']);
  await expect(origin).toHaveValue('stop-2');
  await origin.selectOption('stop-1');
  const results=drawer.locator('.hotel-results b');
  await expect(results).toHaveText(['酒店1-1','酒店1-0']);
  expect(Number(queries[0].get('longitude'))).toBe(places[1].coordinate.longitude);
  await expect(page.getByLabel('住宿搜索中心 · 观景台')).toBeVisible();
  await results.first().click();
  await drawer.getByLabel('每间每晚（元）').fill('168');
  await origin.selectOption('stop-0');
  await expect.poll(()=>queries.length).toBe(2);
  await day.selectOption('1');
  await expect(map).toHaveAttribute('data-route-view','day-2');
  await expect(origin.locator('option')).toHaveText(['1 · 终点 · 湖畔','在地图上选点']);
  await expect(checkin).toHaveValue('1');
  await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('');
  await expect(page.locator('.hotel-map-pin,.hotel-search-center')).toHaveCount(0);
  await drawer.getByRole('button',{name:'查找「湖畔」附近住宿'}).click();
  await expect(results.first()).toHaveText('酒店3-1');
  expect(Number(queries[2].get('longitude'))).toBe(places[3].coordinate.longitude);
  await checkout.selectOption('3');
  await expect(day).toHaveValue('1');
  await origin.selectOption('pick');
  await page.keyboard.press('Escape');
  await expect(origin).toHaveValue('stop-0');
  await expect(results.first()).toHaveText('酒店3-1');
  await checkin.selectOption('2');
  await expect(day).toHaveValue('2');
  await expect(map).toHaveAttribute('data-route-view','day-3');
  await expect(origin.locator('option')).toHaveText(['当天暂无行程地点','在地图上选点']);
  await origin.selectOption('pick');
  await expect(map).toHaveClass(/hotel-picking/);
  const canvas=map.locator('canvas.maplibregl-canvas');
  const box=(await canvas.boundingBox())!;
  await canvas.click({position:{x:box.width*.62,y:box.height*.6}});
  await expect(results).toHaveText(['酒店4-1','酒店4-0']);
  await expect(page.locator('.map-selection-popup')).toHaveCount(0);
  await expect(origin).toHaveValue('custom');
  const coordinate=queries[3];
  expect(coordinate.get('coordinateSystem')).toBe('WGS84');
  expect(Number(coordinate.get('longitude'))).not.toBe(places[3].coordinate.longitude);
  await expect(origin.locator('option:checked')).toHaveText('自选 · '+Number(coordinate.get('longitude')).toFixed(4)+', '+Number(coordinate.get('latitude')).toFixed(4));
  await expect(page.getByLabel('住宿搜索中心 · 地图选点')).toBeVisible();
  await expect(map).not.toHaveClass(/hotel-picking/);
  await page.screenshot({path:test.info().outputPath('origin.png')});
  await origin.selectOption('pick');
  await day.selectOption('0');
  await expect(map).not.toHaveClass(/hotel-picking/);
  await expect(origin).toHaveValue('stop-2');
  await expect(page.locator('.hotel-map-pin,.hotel-search-center')).toHaveCount(0);
  await drawer.getByLabel('关闭安排').click();
  await expect(page.getByLabel('当前旅行日',{exact:true})).toHaveValue('day-1');
  await canvas.click({position:{x:box.width*.7,y:box.height*.65}});
  await expect(page.locator('.map-selection-popup')).toBeVisible();
  expect(queries).toHaveLength(4);
  expect(await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!).stops)).toEqual(seed.stops);
});

test('a second night uses the viewed day stops without rewriting the multi-night booking',async({page})=>{
  const {drawer,map,day,origin,checkin,checkout,queries,places}=await openHotels(page,true);
  await day.selectOption('1');
  await expect(map).toHaveAttribute('data-route-view','day-2');
  await expect(origin.locator('option')).toHaveText(['1 · 起点 · 山间客栈','2 · 终点 · 湖畔','3 · 住宿 · 山间客栈','在地图上选点']);
  await expect(origin).toHaveValue('stop-1');
  await expect(checkin).toHaveValue('0');
  await expect(checkout).toHaveValue('2');
  await drawer.getByRole('button',{name:'查找「湖畔」附近住宿'}).click();
  await expect.poll(()=>queries.length).toBe(1);
  expect(Number(queries[0].get('longitude'))).toBe(places[3].coordinate.longitude);
  await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('188');
  await checkin.selectOption('2');
  await expect(map).toHaveAttribute('data-route-view','day-3');
  await expect(day).toHaveValue('2');
  await expect(origin.locator('option')).toHaveText(['当天暂无行程地点','在地图上选点']);
  await day.selectOption('1');
  await expect(checkin).toHaveValue('0');
  await expect(checkout).toHaveValue('2');
  await drawer.getByLabel('关闭安排').click();
  await page.getByRole('button',{name:'住宿',exact:true}).click();
  await expect(drawer.locator('.journey-summary')).toHaveText('山间客栈');
  await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('188');
  await expect(checkout).toHaveValue('2');
});
