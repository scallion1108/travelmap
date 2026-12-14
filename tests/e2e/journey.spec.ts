import {test,expect} from './fixtures';
test('hotel handoff, rental, daily timeline, budget and reload use the same saved trip',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const places=['古城','雪山'].map((name,i)=>({id:'custom-t'+i,sourceId:'custom-t'+i,name,source:'user',category:'viewpoint',address:'云南',updatedAt:'2026-12-10',
    coordinate:{longitude:100.24+i/10,latitude:26.87,coordinateSystem:'WGS84'}}));
  const seed={tripId:'journey-one',tripName:'滇西',startDate:'2031-03-01',days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-1',customPlaces:places,
    stops:places.map((p,i)=>({dayId:'day-'+(i+1),placeId:p.id,role:'visit'})),budget:{room:999,rental:400}};
  await page.addInitScript(data=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data));},seed);
  const hotel={...places[0],id:'amap-HOTEL123',sourceId:'HOTEL123',source:'amap',category:'hotel',name:'山间客栈',coordinate:{...places[0].coordinate,longitude:100.255}};
  await page.route('**/api/places/hotels?*',r=>r.fulfill({json:{places:[hotel]}}));
  const jobs:string[][]=[];
  await page.route('**/api/routes/driving',route=>{
    const {dayId,points,strategy}=route.request().postDataJSON();
    jobs.push(points.map((p:any)=>p.name));
    return route.fulfill({json:{id:dayId,dayId,provider:'fixture',strategy,coordinateSystem:'WGS84',updatedAt:new Date().toISOString(),complete:true,totalDistanceMeters:10000,totalDurationSeconds:1800,segments:[{
      id:'leg',status:'ready',originName:points[0].name,destinationName:points[1].name,originId:points[0].id,destinationId:points[1].id,durationSeconds:1800,distanceMeters:10000,tollYuan:0,geometry:points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]),warnings:[],roads:[]
    }]}});
  });
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  const open=()=>page.getByRole('button',{name:/我的行程/}).click();
  const dialog=page.getByRole('dialog');
  const input=(label:string,v:string)=>dialog.getByLabel(label,{exact:true}).fill(v);
  await page.goto('/');await open();await click('住宿');
  await click('查找「古城」附近住宿');await dialog.getByText('山间客栈').click();
  await input('房间数','2');await input('每间每晚（元）','250');await click('保存住宿');
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','2');
  expect(jobs).toContainEqual(['山间客栈','雪山']);
  await click('租车');await input('取车地点','取车门店');await input('还车地点','还车门店');
  await input('取车时间','10:00');await input('还车时间','10:00');await input('日租金（元）','180');await input('异地还车费（元）','80');
  await expect(dialog).toContainText('计租 1 天');await click('保存租车');
  await click('时间轴');await dialog.getByText('调整出发与停留时间').click();await input('古城 · 分钟','45');
  await expect(dialog.locator('li').filter({hasText:'山间客栈'})).toContainText('11:15');
  await click('下一天');await expect(dialog).toContainText('从住宿出发');
  await expect(dialog).toContainText('赶不上还车');await page.keyboard.press('Escape');
  await click('旅行预算');await expect(dialog.getByTestId('budget-total')).toHaveText('¥760');
  await page.keyboard.press('Escape');await page.reload();await open();await click('时间轴');
  await expect(dialog.locator('li').filter({hasText:'山间客栈'})).toContainText('11:15');
  await page.keyboard.press('Escape');await click('住宿');await click('移除此段住宿');
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','0');
  expect(jobs).toHaveLength(2);expect(errors).toEqual([]);
});
