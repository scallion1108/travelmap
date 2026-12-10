import {test,expect} from './fixtures';
import type {DrivingRoute,RoutingPoint,RouteStrategy} from '../../packages/shared-types/src';
const customPlaces=[0,1,2].map(i=>({id:`custom-route-${i}`,name:`测试停靠${i+1}`,source:'user',sourceId:`custom-route-${i}`,address:'合成测试地点',updatedAt:'2026-12-09',category:'viewpoint',coordinate:{longitude:100.2+i*.05,latitude:26.8+i*.03,coordinateSystem:'WGS84'}}));
function planned(points:RoutingPoint[],strategy:RouteStrategy,partial=false):DrivingRoute{
  const segments=points.slice(1).map((point,i)=>({id:`${points[i].id}>${point.id}`,originId:points[i].id,destinationId:point.id,originName:points[i].name,destinationName:point.name,status:partial&&i===1?'unavailable' as const:'ready' as const,distanceMeters:partial&&i===1?null:1000*(i+1),durationSeconds:partial&&i===1?null:600*(i+1),geometry:partial&&i===1?[]:[[points[i].coordinate.longitude,points[i].coordinate.latitude],[points[i].coordinate.longitude+.01,point.coordinate.latitude],[point.coordinate.longitude,point.coordinate.latitude]] as [number,number][],roads:['测试道路'],warnings:[],error:partial&&i===1?'附近没有可达道路，请改选入口。':undefined,updatedAt:'2026-12-09T00:00:00Z'}));
  return {id:'synthetic-route',dayId:'day-1',strategy,segments,complete:!partial,totalDistanceMeters:segments.reduce((n,s)=>n+(s.distanceMeters??0),0),totalDurationSeconds:segments.reduce((n,s)=>n+(s.durationSeconds??0),0),coordinateSystem:'WGS84',updatedAt:'2026-12-09T00:00:00Z',provider:'amap'};
}
test.beforeEach(async({page})=>{
  await page.addInitScript(places=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify({favorites:[],customPlaces:places,stops:places.map(p=>({placeId:p.id,role:'visit'}))}));},customPlaces);
});
test('ordered route, strategies, sorting and deletion stay in sync with map geometry',async({page})=>{
  const calls:{points:RoutingPoint[];strategy:RouteStrategy}[]=[];
  await page.route('**/api/routes/driving',async route=>{const body=route.request().postDataJSON();calls.push(body);await route.fulfill({json:planned(body.points,body.strategy)});});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();
  const map=page.getByTestId('map-canvas'),panel=page.getByRole('region',{name:'驾车路线'});
  await expect(map).toHaveAttribute('data-route-status','ready');await expect(map).toHaveAttribute('data-route-segment-count','2');await expect(page.getByTestId('route-summary')).toContainText('3.0 公里');await expect(panel).toContainText('30 分钟');
  await panel.getByRole('button',{name:'查看整条路线'}).click();await page.waitForTimeout(800);await page.screenshot({path:'docs/phase4-route-fixture.png'});
  // Keep both rows visible before starting a real pointer drag in the scrollable sidebar.
  await page.locator('.itinerary-list').scrollIntoViewIfNeeded();
  const source=await page.locator('.stop-drag-handle').last().boundingBox();
  const target=await page.locator('.stop-drag-handle').first().boundingBox();
  expect(source).not.toBeNull();expect(target).not.toBeNull();
  await page.mouse.move(source!.x+source!.width/2,source!.y+source!.height/2);
  await page.mouse.down();
  await page.mouse.move(source!.x+source!.width/2,source!.y-10,{steps:5});
  await page.mouse.move(target!.x+target!.width/2,target!.y+target!.height/2,{steps:15});
  await page.mouse.up();
  await expect.poll(()=>calls.at(-1)?.points.map(p=>p.id)).toEqual(['custom-route-2','custom-route-0','custom-route-1']);await expect(map).toHaveAttribute('data-route-status','ready');
  await panel.getByRole('combobox',{name:'驾车路线偏好'}).selectOption('less-tolls');await expect.poll(()=>calls.at(-1)?.strategy).toBe('less-tolls');await expect(map).toHaveAttribute('data-route-status','ready');
  await page.getByRole('button',{name:'移除测试停靠2'}).click();await expect(map).toHaveAttribute('data-route-segment-count','1');await expect(page.getByTestId('route-summary')).toContainText('1.0 公里');
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(panel.getByRole('combobox')).toHaveValue('less-tolls');await expect(map).toHaveAttribute('data-route-status','ready');
  await page.getByRole('button',{name:'移除测试停靠1'}).click();await expect(map).toHaveAttribute('data-route-status','empty');await expect(map).toHaveAttribute('data-route-segment-count','0');await expect(panel).toContainText('至少加入两个地点');
});
test('failed recalculation marks previous route stale and retry restores current route',async({page})=>{
  let fail=false;
  await page.route('**/api/routes/driving',async route=>{const body=route.request().postDataJSON();if(fail)await route.fulfill({status:429,json:{error:{message:'路线服务额度不足'}}});else await route.fulfill({json:planned(body.points,body.strategy)});});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();const map=page.getByTestId('map-canvas'),panel=page.getByRole('region',{name:'驾车路线'});await expect(map).toHaveAttribute('data-route-status','ready');
  fail=true;await panel.getByRole('combobox').selectOption('avoid-highway');await expect(panel).toContainText('路线服务额度不足');await expect(panel).toContainText('已过期');await expect(map).toHaveAttribute('data-route-status','stale');await expect(map).toHaveAttribute('data-route-segment-count','2');
  await page.setViewportSize({width:390,height:844});await panel.scrollIntoViewIfNeeded();await page.screenshot({path:'docs/phase4-route-mobile.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  fail=false;await panel.getByRole('button',{name:'重新规划'}).click();await expect(map).toHaveAttribute('data-route-status','ready');await expect(panel).not.toContainText('已过期');
});
test('unreachable legs stay disconnected and only successful legs contribute to totals',async({page})=>{
  await page.route('**/api/routes/driving',async route=>{const body=route.request().postDataJSON();await route.fulfill({json:planned(body.points,body.strategy,true)});});
  await page.goto('/');await page.getByRole('button',{name:/我的行程/}).click();const map=page.getByTestId('map-canvas'),panel=page.getByRole('region',{name:'驾车路线'});
  await expect(map).toHaveAttribute('data-route-status','partial');await expect(map).toHaveAttribute('data-route-segment-count','1');await expect(panel).toContainText('路线不完整');await expect(panel).toContainText('附近没有可达道路');await expect(page.getByTestId('route-summary')).toContainText('1.0 公里');
});
