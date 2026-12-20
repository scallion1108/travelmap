import {plannerData} from './planner-data';
import {test,expect} from './fixtures';
import type {RoutingPoint} from '../../packages/shared-types/src';
const customPlaces=['a','b'].map((id,i)=>({id:`custom-${id}`,name:`多日测试${id}`,source:'user',sourceId:`custom-${id}`,address:'合成测试地点',updatedAt:'2026-12-10',category:'viewpoint',coordinate:{longitude:100.2+i*.05,latitude:26.8+i*.03,coordinateSystem:'WGS84'}}));
test('legacy draft becomes multiple days with independent routes, codes, moves, deletion and restore',async({page})=>{
  const calls:{points:RoutingPoint[];dayId:string}[]=[];
  await page.addInitScript(places=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify({favorites:['custom-b'],customPlaces:places,stops:['lijiang','custom-a','meili','custom-b'].map(placeId=>({placeId,role:'visit'}))}));},customPlaces);
  await page.route('**/api/routes/driving',async request=>{
    const body=request.request().postDataJSON();calls.push(body);const points=body.points as RoutingPoint[];
    const segments=points.slice(1).map((p,i)=>({id:`${points[i].id}>${p.id}`,originId:points[i].id,destinationId:p.id,originName:points[i].name,destinationName:p.name,status:'ready',distanceMeters:1000,durationSeconds:120,geometry:[[points[i].coordinate.longitude,points[i].coordinate.latitude],[p.coordinate.longitude,p.coordinate.latitude]],roads:[],warnings:[],updatedAt:'2026-12-10'}));
    await request.fulfill({json:{id:'multi-day-fixture',dayId:body.dayId,strategy:body.strategy,segments,complete:true,totalDistanceMeters:segments.length*1000,totalDurationSeconds:segments.length*120,coordinateSystem:'WGS84',updatedAt:'2026-12-10',provider:'amap'}});
  });
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();
  const day=page.getByRole('combobox',{name:'当前旅行日'}),map=page.getByTestId('map-canvas');
  await expect(day).toHaveValue('day-1');await expect(page.locator('.stop-number')).toHaveText(['S1','C1','S2','C2']);await expect(map).toHaveAttribute('data-route-segment-count','3');
  await page.getByLabel('出发日期',{exact:true}).fill('2026-12-31');await page.getByRole('button',{name:'新增旅行日'}).click();const second=(await day.inputValue());
  await expect(map).toHaveAttribute('data-route-status','empty');await expect(page.locator('.itinerary-list li')).toHaveCount(0);await expect(day.locator('option:checked')).toContainText('2027-01-01');
  await day.selectOption('day-1');await page.getByLabel('移动多日测试b到其他日期').selectOption(second);await page.getByLabel('移动梅里雪山到其他日期').selectOption(second);
  await expect(page.locator('.stop-number')).toHaveText(['S1','C1']);await day.selectOption(second);
  await expect(page.locator('.stop-number')).toHaveText(['C1','S1']);await expect.poll(()=>calls.at(-1)?.points.map(p=>p.id)).toEqual(['custom-b','meili']);expect(calls.at(-1)?.dayId).toBe(second);
  await page.getByRole('button',{name:'下移多日测试b'}).click();await expect.poll(()=>calls.at(-1)?.points.map(p=>p.id)).toEqual(['meili','custom-b']);await expect(page.locator('.stop-number')).toHaveText(['S1','C1']);
  await expect(map).toHaveAttribute('data-route-status','ready');await page.getByRole('button',{name:'查看整条路线'}).click();await page.waitForTimeout(800);await page.getByRole('region',{name:'旅行日管理'}).scrollIntoViewIfNeeded();await page.screenshot({path:'docs/phase5-days-desktop.png'});
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(day).toHaveValue(second);await expect(page.getByLabel('出发日期',{exact:true})).toHaveValue('2026-12-31');await expect(page.locator('.stop-title')).toHaveText(['梅里雪山自然景观','多日测试b观景台']);
  await day.selectOption('day-1');await expect(page.locator('.itinerary-list li')).toHaveCount(2);await expect(page.locator('.stop-title').first()).toContainText('丽江古城');await expect(page.locator('.stop-title').last()).toContainText('多日测试a');
  await day.selectOption(second);await page.getByRole('button',{name:'删除当前旅行日'}).click();await page.getByRole('button',{name:'取消删除旅行日'}).click();await expect(day.locator('option:not([value=overview])')).toHaveCount(2);
  await page.getByRole('button',{name:'删除当前旅行日'}).click();await page.getByRole('button',{name:'确认删除这一天'}).click();await expect(day).toHaveValue('day-1');await expect(page.getByRole('button',{name:'删除当前旅行日'})).toBeDisabled();
  await page.getByRole('button',{name:'探索',exact:true}).click();await expect(page.locator('.poi-list-item[data-place-id="custom-b"]')).toContainText('多日测试b');
  const saved=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(saved.favorites).toContain('custom-b');expect(saved.days).toMatchObject([{id:'day-1'}]);expect(saved.stops.map((s:{placeId:string})=>s.placeId)).toEqual(['lijiang','custom-a']);
});

test('mobile day controls allow repeat visits and block duplicate moves without losing places',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify({days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-2',stops:[{placeId:'lijiang',role:'visit',dayId:'day-1'}]})));
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  await page.getByRole('button',{name:'探索',exact:true}).click();await page.locator('.poi-list-item[data-place-id="lijiang"] .poi-row').click();
  const detail=page.getByRole('region',{name:'景点详情'});await expect(detail).toContainText('当前安排：第 2 天');await detail.getByRole('button',{name:'加入行程',exact:true}).click();
  await page.getByRole('button',{name:'展开旅行面板'}).click();await page.getByRole('button',{name:/我的行程/}).click();
  await expect(page.locator('.stop-number')).toHaveText(['S1']);await expect(page.getByLabel('移动丽江古城到其他日期').locator('option[value="day-1"]')).toBeDisabled();
  await page.getByRole('combobox',{name:'当前旅行日'}).selectOption('day-1');await expect(page.locator('.stop-number')).toHaveText(['S1']);
  await page.getByRole('button',{name:'移除丽江古城'}).click();await expect(page.locator('.itinerary-list li')).toHaveCount(0);await page.getByRole('combobox',{name:'当前旅行日'}).selectOption('day-2');await expect(page.locator('.stop-number')).toHaveText(['S1']);
  await page.getByLabel('出发日期',{exact:true}).fill('2026-12-31');await page.getByRole('region',{name:'旅行日管理'}).scrollIntoViewIfNeeded();await page.screenshot({path:'docs/phase5-days-mobile.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
