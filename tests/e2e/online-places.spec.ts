import {plannerData} from './planner-data';
import {test,expect} from './fixtures';
const onlinePlace={id:'amap-BTEST12345',source:'amap',sourceId:'BTEST12345',name:'联网测试观景台',category:'viewpoint',address:'合成测试地址',updatedAt:'2026-12-09',coordinate:{longitude:98.7,latitude:28.5,coordinateSystem:'WGS84'},originalCoordinate:{longitude:98.701,latitude:28.497,coordinateSystem:'GCJ-02'},coordinateConversion:'gcj02-iterative-approx',coordinateRole:'representative'};

test('online search debounces, ignores stale results and saves stable scenic references',async({page})=>{
  const queries:string[]=[];
  await page.route('**/api/places/status',route=>route.fulfill({json:{configured:true,provider:'amap'}}));
  await page.route('**/api/places/search?*',async route=>{
    const q=new URL(route.request().url()).searchParams.get('q')!;queries.push(q);
    if(q==='旧测试')await new Promise(resolve=>setTimeout(resolve,1300));
    await route.fulfill({json:{places:[{...onlinePlace,name:q==='旧测试'?'旧结果':'联网测试观景台'}]}}).catch(()=>{});
  });
  await page.goto('/');const input=page.getByRole('textbox',{name:'搜索区域或景点'});
  await input.fill('旧测试');await expect.poll(()=>queries.includes('旧测试')).toBe(true);await input.fill('联网测试');
  const results=page.getByLabel('地点搜索结果');await results.getByRole('button',{name:/联网测试观景台/}).click();
  const detail=page.getByRole('region',{name:'景点详情'});await expect(detail.getByRole('heading')).toHaveText('联网测试观景台');await expect(detail).toContainText('来源：高德地图');await expect(page.getByRole('region',{name:'地图选点'})).toHaveCount(0);
  await page.getByRole('button',{name:'加入行程',exact:true}).click();await expect(page.getByLabel('地点编号 S1')).toBeVisible();await page.getByRole('button',{name:'收藏景点',exact:true}).click();
  await page.waitForTimeout(1400);await expect(page.getByText('旧结果',{exact:true})).toHaveCount(0);
  await page.screenshot({path:'docs/phase3-online-fixture.png'});
  const saved=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(saved.stops[0].placeId).toBe(onlinePlace.id);expect(saved.onlinePlaces[0].originalCoordinate.coordinateSystem).toBe('GCJ-02');
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(page.locator('.itinerary-list')).toContainText('联网测试观景台');await expect(page.locator('.stop-number')).toHaveText('S1');
  await input.fill('测试');await input.fill('测试较长');await input.fill('测试最终');await expect.poll(()=>queries.includes('测试最终')).toBe(true);expect(queries).not.toContain('测试较长');
});

test('reverse geocode keeps the click coordinate and never applies a stale address',async({page})=>{
  let calls=0;
  await page.route('**/api/places/reverse?*',async route=>{
    const current=++calls,params=new URL(route.request().url()).searchParams;
    if(current===1)await new Promise(resolve=>setTimeout(resolve,1200));
    await route.fulfill({json:{coordinate:{longitude:Number(params.get('longitude')),latitude:Number(params.get('latitude')),coordinateSystem:'WGS84'},address:current===1?'过时地址':'当前测试地址',nearby:[{name:'测试附近地点',address:''}],provider:'amap',updatedAt:'2026-12-09'}}).catch(()=>{});
  });
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  const map=page.getByTestId('map-canvas');await map.click({position:{x:340,y:320}});await expect.poll(()=>calls).toBe(1);
  await map.click({position:{x:750,y:600}});const marker=page.getByRole('img',{name:'临时地图选点准星'});const longitude=await marker.getAttribute('data-longitude'),latitude=await marker.getAttribute('data-latitude');
  const popup=page.getByRole('region',{name:'地图选点'});
  await expect(popup.getByText('当前测试地址')).toBeVisible();
  await expect(popup.getByText(/测试附近地点/)).toBeHidden();
  await popup.locator('summary').click();
  await expect(popup.getByText(/测试附近地点/)).toBeVisible();
  await expect(popup.getByText(/WGS84/)).toBeVisible();
  await page.waitForTimeout(1400);await expect(popup).not.toContainText('过时地址');
  expect(await marker.getAttribute('data-longitude')).toBe(longitude);expect(await marker.getAttribute('data-latitude')).toBe(latitude);
  await popup.getByRole('textbox',{name:'自定义地点名称'}).fill('地址测试点');await popup.getByRole('button',{name:'添加为自定义目的地'}).click();
  await expect(page.getByRole('region',{name:'景点详情'})).toContainText('当前测试地址');await expect(page.getByLabel('地点编号 C1')).toBeVisible();
  const card=map.getByRole('region',{name:'景点详情'});
  await card.locator('summary').click();
  await expect(card.getByText(/WGS84/)).toBeVisible();
  await expect(popup).toHaveCount(0);
  const saved=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(saved.customPlaces[0].coordinate.longitude).toBe(Number(longitude));expect(saved.customPlaces[0].addressProvider).toBe('amap');
});

test('online quota errors and missing configuration leave local workflows usable',async({page})=>{
  await page.route('**/api/places/status',route=>route.fulfill({json:{configured:true,provider:'amap'}}));
  await page.route('**/api/places/search?*',route=>route.fulfill({status:429,json:{error:{code:'QUOTA',message:'高德查询额度已达限制'}}}));
  await page.goto('/');const input=page.getByRole('textbox',{name:'搜索区域或景点'});await input.fill('联网失败');await expect(page.getByLabel('地点搜索结果')).toContainText('高德查询额度已达限制');
  await input.fill('梅里雪山');await input.press('Enter');await expect(page.getByRole('region',{name:'景点详情'}).getByRole('heading')).toHaveText('梅里雪山');
  await page.getByRole('button',{name:'关闭景点详情'}).click();await page.getByTestId('map-canvas').click({position:{x:120,y:650}});
  const popup=page.getByRole('region',{name:'地图选点'});await expect(popup).toContainText('在线地点服务尚未配置');await expect(popup.getByRole('button',{name:'添加为自定义目的地'})).toBeEnabled();
});
