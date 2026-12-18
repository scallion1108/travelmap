import {test,expect} from './fixtures';
import type {RoutingPoint} from '../../packages/shared-types/src';
const customPlaces=Array.from({length:6},(_,i)=>({id:`custom-overview-${i}`,name:`总览测试地点${i+1}`,source:'user',sourceId:`custom-overview-${i}`,address:'合成测试地点',updatedAt:'2026-12-10',category:i%2?'hotel':'viewpoint',coordinate:{longitude:100.15+i*.08,latitude:26.8+(i%3)*.1,coordinateSystem:'WGS84'}}));
const days=[{id:'day-1'},{id:'day-2'},{id:'day-3'}];
const draft={tripId:'trip-e2e',tripName:'三日川滇藏测试',startDate:'2026-12-10',days,activeDayId:'day-1',customPlaces,stops:customPlaces.map((p,i)=>({placeId:p.id,dayId:days[Math.floor(i/2)].id,role:i%2?'lodging':'visit'}))};
function planned(body:{points:RoutingPoint[];dayId:string;strategy:string}){const p=body.points;return {id:`route-${body.dayId}`,dayId:body.dayId,strategy:body.strategy,complete:true,coordinateSystem:'WGS84',provider:'amap',updatedAt:new Date().toISOString(),totalDistanceMeters:1200,totalDurationSeconds:180,segments:[{id:`${p[0].id}>${p[1].id}`,originId:p[0].id,destinationId:p[1].id,originName:p[0].name,destinationName:p[1].name,status:'ready',distanceMeters:1200,durationSeconds:180,geometry:[[p[0].coordinate.longitude,p[0].coordinate.latitude],[p[0].coordinate.longitude+.025,p[1].coordinate.latitude],[p[1].coordinate.longitude,p[1].coordinate.latitude]],roads:['合成道路'],warnings:[],updatedAt:new Date().toISOString()}]};}
test('three-day overview, stable highlights, favorite snapshots, read-only reopen and explicit edit/save',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));let requests=0;
  await page.addInitScript(d=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(d));},draft);
  await page.route('**/api/routes/driving',async route=>{requests++;await route.fulfill({json:planned(route.request().postDataJSON())});});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();
  const map=page.getByTestId('map-canvas'),day=page.getByRole('combobox',{name:'当前旅行日'});await expect(map).toHaveAttribute('data-route-segment-count','3');await expect.poll(()=>requests).toBe(3);
  const styles=()=>map.getAttribute('data-route-styles').then(v=>JSON.parse(v!));const before=await styles();
  await day.selectOption('day-2');
  await expect(map).toHaveAttribute('data-route-view','day-2');
  await page.getByRole('link',{name:'旅行记忆'}).click();
  await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
  await expect(page.locator('.route-endpoint-tag:visible')).toHaveCount(0);
  await page.getByRole('link',{name:'旅行规划'}).click();
  await expect(day).toHaveValue('day-2');
  await expect(map).toHaveAttribute('data-route-layer-count','9');
  await expect(page.locator('.route-endpoint-tag:visible')).toHaveCount(6);
  expect(requests).toBe(3);
  for(const id of ['day-1','day-2','day-3']){await day.selectOption(id);await expect(map).toHaveAttribute('data-route-view',id);await expect(map).toHaveAttribute('data-route-segment-count','3');const current=await styles();for(const d of days){expect(current[d.id].opacity).toBe(d.id===id?1:.4);expect(current[d.id].width).toBe(d.id===id?6:4);expect(current[d.id].color).toBe(before[d.id].color);}await expect(page.getByRole('region',{name:'驾车路线'})).toContainText('住宿 · 总览测试地点'+(Number(id.slice(-1))*2));}
  await page.getByRole('button',{name:/^(返回)?路线总览$/}).click();await expect(map).toHaveAttribute('data-route-view','overview');await expect(page.getByTestId('overview-summary')).toContainText('3.6 公里');await expect(page.getByTestId('overview-summary')).toContainText('9 分钟');await expect(page.getByRole('region',{name:'路线总览统计'})).toContainText('3 天 · 6 站');expect(Object.values(await styles()).every((s:any)=>s.opacity===1&&s.width===4)).toBe(true);expect(requests).toBe(3);
  await expect(map).toHaveAttribute('data-route-source-count','3');await expect(map).toHaveAttribute('data-route-layer-count','9');await page.waitForTimeout(800);await page.screenshot({path:'docs/phase6-overview-fixture.png'});
  await page.getByRole('button',{name:'保存草稿'}).click();await expect(page.getByRole('button',{name:'已保存'})).toBeDisabled();
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(page.getByRole('button',{name:'已保存'})).toBeVisible();await expect(map).toHaveAttribute('data-route-segment-count','3');
  await page.getByRole('button',{name:'草稿',exact:true}).click();await expect(page.getByRole('region',{name:'路线草稿'})).toContainText('三日川滇藏测试');await page.screenshot({path:'docs/phase6-favorites-fixture.png'});
  const storedBefore=await page.evaluate(()=>localStorage.getItem('travelmap-phase2-v1'));const snapshotBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-route-library-v1')!).favorites[0].snapshot);const countBefore=requests;
  await page.getByRole('button',{name:'预览草稿三日川滇藏测试'}).click();await expect(day).toHaveValue('overview');await expect(map).toHaveAttribute('data-route-segment-count','3');await expect(page.getByLabel('旅行名称',{exact:true})).toHaveAttribute('readonly','');
  await day.selectOption('day-2');await expect(page.getByRole('button',{name:'移除总览测试地点3'})).toBeDisabled();await expect(page.getByRole('button',{name:'新增旅行日'})).toBeDisabled();await expect(map).toHaveAttribute('data-route-segment-count','3');
  await page.getByRole('button',{name:/^(返回)?路线总览$/}).click();await page.waitForTimeout(900);expect(requests).toBe(countBefore);expect(await page.evaluate(()=>localStorage.getItem('travelmap-phase2-v1'))).toBe(storedBefore);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-route-library-v1')!).favorites[0].snapshot)).toEqual(snapshotBefore);
  await page.getByRole('button',{name:'继续编辑',exact:true}).click();await page.getByRole('button',{name:'更多行程操作'}).click(); await page.getByRole('button',{name:'另存为新草稿'}).click();
  await page.getByLabel('新草稿名称').fill('编辑后的独立副本');await page.getByRole('button',{name:'确认另存为'}).click();
  await page.getByRole('button',{name:'草稿',exact:true}).click(); const cards=page.locator('.favorite-route-card');await expect(cards).toHaveCount(2);
  const first=cards.filter({hasText:'三日川滇藏测试'});
  await first.getByRole('button',{name:'更多草稿操作'}).click();await first.getByRole('button',{name:'重命名'}).click();await first.getByLabel('草稿名称').fill('原草稿的新名称');await first.getByRole('button',{name:'保存名称'}).click();await expect(first).toHaveCount(0);
  for(const name of ['原草稿的新名称','编辑后的独立副本']){
    const draft=cards.filter({hasText:name});
    for(const action of ['更多草稿操作','删除草稿','确认删除草稿'])await draft.getByRole('button',{name:action,exact:true}).click();
  }
  await expect(cards).toHaveCount(0);expect((await page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-phase2-v1')!))).stops).toHaveLength(6);expect(errors).toEqual([]);
});

test('partial routes remain visible, removed days clean their layers, and mobile overview fits',async({page})=>{
  await page.addInitScript(d=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify(d)),draft);
  await page.route('**/api/routes/driving',async route=>{const body=route.request().postDataJSON();if(body.dayId==='day-2')await route.fulfill({status:429,json:{error:{message:'测试额度不足'}}});else await route.fulfill({json:planned(body)});});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();const map=page.getByTestId('map-canvas');await expect(map).toHaveAttribute('data-route-segment-count','2');await page.getByRole('button',{name:/^(返回)?路线总览$/}).click();await expect(page.getByTestId('overview-summary')).toContainText('尚不完整');await expect(page.getByTestId('overview-summary')).toContainText('2.4 公里');
  await page.getByRole('combobox',{name:'当前旅行日'}).selectOption('day-3');await page.getByRole('button',{name:'删除当前旅行日'}).click();await page.getByRole('button',{name:'确认删除这一天'}).click();await expect(map).toHaveAttribute('data-route-source-count','2');await expect(map).toHaveAttribute('data-route-layer-count','6');await expect(map).toHaveAttribute('data-route-segment-count','1');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:/^(返回)?路线总览$/}).click();await page.getByRole('region',{name:'旅行计划'}).scrollIntoViewIfNeeded();await page.screenshot({path:'docs/phase6-overview-mobile.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
