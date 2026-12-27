import {plannerData} from './planner-data';
import {test,expect,type Page} from './fixtures';
const detail=(page:Page)=>page.getByRole('region',{name:'景点详情'});
const temporary=(page:Page)=>page.getByRole('region',{name:'地图选点'});
async function ready(page:Page){await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});}
async function find(page:Page,name:string){await page.getByRole('textbox',{name:'搜索区域或景点'}).fill(name);await page.getByRole('textbox',{name:'搜索区域或景点'}).press('Enter');await expect(detail(page).getByRole('heading',{name,exact:true})).toBeVisible();await page.waitForTimeout(800);}
async function closeDetail(page:Page){await page.getByRole('button',{name:'关闭景点详情'}).click();await expect(detail(page)).toHaveCount(0);await page.waitForTimeout(120);}
test('bubble center, icon, text edge and transparent halo share deterministic click/hover behavior',async({page})=>{
  await ready(page);await find(page,'四姑娘山');await closeDetail(page);
  const map=page.getByTestId('map-canvas'),box=(await map.boundingBox())!,cx=box.width/2-120,cy=box.height/2;
  for(const [dx,dy] of [[0,0],[-33,0],[48,0],[57,0],[0,24]]){
    await page.mouse.move(box.x+cx+dx,box.y+cy+dy);
    await expect(page.locator('canvas.maplibregl-canvas')).toHaveCSS('cursor','pointer');
    await map.click({position:{x:cx+dx,y:cy+dy}});
    await expect(detail(page).getByRole('heading',{name:'四姑娘山',exact:true})).toBeVisible();await expect(temporary(page)).toHaveCount(0);
    // The same selected bubble toggles details off and must not create a temporary point.
    await map.click({position:{x:cx,y:cy}});await expect(detail(page)).toHaveCount(0);await expect(temporary(page)).toHaveCount(0);await page.waitForTimeout(120);
  }
  // Pointer drag beginning in the halo must pan instead of selecting a place.
  await page.mouse.move(box.x+cx,box.y+cy+24);await page.mouse.down();await page.mouse.move(box.x+cx+90,box.y+cy+100,{steps:12});await page.mouse.up();
  await expect(detail(page)).toHaveCount(0);await expect(temporary(page)).toHaveCount(0);
  // Return to the same point, then test CSS-pixel hit size at another zoom.
  await find(page,'四姑娘山');await closeDetail(page);
  await page.mouse.move(box.x+cx,box.y+cy);await page.mouse.wheel(0,-450);await page.waitForTimeout(900);
  await map.click({position:{x:cx+57,y:cy}});await expect(detail(page)).toBeVisible();await expect(temporary(page)).toHaveCount(0);
  await page.getByRole('button',{name:'收藏景点'}).click();await expect(temporary(page)).toHaveCount(0);
  await page.getByRole('button',{name:'加入行程',exact:true}).click();await expect(page.getByLabel('地点编号 S1')).toBeVisible();await expect(temporary(page)).toHaveCount(0);
  await map.click({position:{x:cx+220,y:cy+170}});await expect(temporary(page)).toBeVisible();
  await map.click({position:{x:cx,y:cy}});await expect(detail(page)).toBeVisible();await expect(temporary(page)).toHaveCount(0);
  await page.screenshot({path:'docs/interaction-scenic.png'});
});
test('temporary crosshair is geographic, movable, cancellable and never persisted before confirmation',async({page})=>{
  await ready(page);const map=page.getByTestId('map-canvas'),box=(await map.boundingBox())!;
  const baseline=await plannerData(page,'travelmap-phase2-v1');
  await map.click({position:{x:340,y:320}});
  const marker=page.getByRole('img',{name:'临时地图选点准星'});
  await expect(marker).toBeVisible();await expect(temporary(page)).toBeVisible();
  const bounds=(await marker.boundingBox())!;expect(bounds.x+bounds.width/2).toBeCloseTo(box.x+340,0);expect(bounds.y+bounds.height/2).toBeCloseTo(box.y+320,0);
  const original=await marker.getAttribute('data-longitude'),latitude=await marker.getAttribute('data-latitude');
  const savedBefore=await plannerData(page,'travelmap-phase2-v1');expect(savedBefore).toBe(baseline);expect(JSON.parse(savedBefore!).temporarySelection).toBeUndefined();
  // Drag away from the popup. Position on screen changes; geographic coordinate does not.
  await page.mouse.move(box.x+750,box.y+500);await page.mouse.down();await page.mouse.move(box.x+820,box.y+560,{steps:12});await page.mouse.up();await page.waitForTimeout(450);
  expect(await marker.getAttribute('data-longitude')).toBe(original);expect(await marker.getAttribute('data-latitude')).toBe(latitude);
  expect(Math.abs((await marker.boundingBox())!.x-bounds.x)).toBeGreaterThan(20);
  await page.mouse.move(box.x+750,box.y+500);await page.mouse.wheel(0,-300);await page.waitForTimeout(700);
  expect(await marker.getAttribute('data-longitude')).toBe(original);expect(await marker.getAttribute('data-latitude')).toBe(latitude);
  await page.getByRole('button',{name:'取消选点'}).click();await expect(marker).toHaveCount(0);await expect(temporary(page)).toHaveCount(0);
  await map.click({position:{x:650,y:340}});await expect(marker).toHaveCount(1);
  const previous=await marker.getAttribute('data-longitude');await map.click({position:{x:350,y:400}});await expect(marker).toHaveCount(1);expect(await marker.getAttribute('data-longitude')).not.toBe(previous);
  await page.screenshot({path:'docs/interaction-temporary.png'});
  await page.getByRole('textbox',{name:'自定义地点名称'}).fill('橙色住宿点');await page.getByRole('button',{name:'设置为住宿地点'}).click();
  await expect(marker).toHaveCount(0);await expect(temporary(page)).toHaveCount(0);await expect(page.getByLabel('地点编号 C1')).toBeVisible();
  await expect(page.locator('.itinerary-list li .stop-number')).toHaveText('C1');await expect(page.locator('.itinerary-list li .stop-number')).toHaveCSS('background-color','rgb(216, 120, 38)');
  await page.screenshot({path:'docs/interaction-custom.png'});
  await map.click({position:{x:120,y:650}});await page.getByRole('textbox',{name:'自定义地点名称'}).fill('途中停靠');await page.getByRole('button',{name:'添加为途经点'}).click();
  await expect(page.getByLabel('地点编号 C2')).toBeVisible();await expect(page.locator('.itinerary-list li').last()).toContainText('途经');await expect(temporary(page)).toHaveCount(0);
});
test('compact pick, reopen the marker and remove only this day, with undo',async({page},info)=>{
  await ready(page);
  const map=page.getByTestId('map-canvas'),position={x:340,y:320};
  await map.click({position});
  const menu=temporary(page),location=menu.locator('details');
  await expect(menu).toBeVisible();
  expect((await menu.boundingBox())!.height).toBeLessThan(210);
  const before=(await menu.boundingBox())!;
  await expect(location.locator('p').first()).not.toBeVisible();
  await location.locator('summary').click();
  await expect(location.getByText(/WGS84/)).toBeVisible();
  await location.locator('summary').click();
  await menu.getByRole('textbox').press('Enter');
  await expect(detail(page).getByRole('heading')).toHaveText('自定义地点');
  await expect(detail(page).getByRole('button',{name:'从第 1 天移除'})).toBeEnabled();
  await expect(map.locator('.map-selection-popup')).toHaveCount(1);
  await expect(page.getByLabel('临时地图选点准星')).toHaveCount(0);
  const after=(await detail(page).boundingBox())!;
  expect(Math.abs(after.x-before.x)).toBeLessThan(2);
  expect(Math.abs(after.y-before.y)).toBeLessThan(2);
  expect(after.width).toBe(before.width);
  await page.screenshot({path:info.outputPath('anchored.png')});
  await closeDetail(page);
  await map.click({position});
  await expect(page.getByLabel('地点编号 C1')).toBeVisible();
  await detail(page).getByRole('button',{name:'收藏景点'}).click();
  await expect(detail(page).locator('.library-feedback')).toHaveCount(0);
  await expect(detail(page).getByRole('button',{name:'取消收藏'})).toBeVisible();
  const box=(await map.boundingBox())!;
  await page.mouse.move(box.x+750,box.y+500);
  await page.mouse.down();await page.mouse.move(box.x+840,box.y+560,{steps:12});await page.mouse.up();
  await expect.poll(async()=>Math.abs((await detail(page).boundingBox())!.x-after.x)).toBeGreaterThan(20);
  await page.getByRole('button',{name:'新增旅行日'}).click();
  await find(page,'自定义地点');
  await detail(page).getByRole('button',{name:'加入行程'}).click();
  await detail(page).screenshot({path:info.outputPath('remove.png')});
  await detail(page).getByRole('button',{name:'从第 2 天移除'}).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.stop-number')).toHaveCount(0);
  await expect(detail(page).getByRole('button',{name:'取消收藏'})).toBeVisible();
  const saved=JSON.parse((await plannerData(page,'travelmap-phase2-v1'))!);
  expect(saved.customPlaces).toHaveLength(1);
  expect(saved.stops).toEqual([expect.objectContaining({placeId:saved.customPlaces[0].id,dayId:saved.days[0].id})]);
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  await expect(page.locator('.stop-number')).toHaveText(['C1']);
});

test('S/C codes remain independent across reorder, deletion and reload',async({page})=>{
  await ready(page);await find(page,'四姑娘山');await page.getByRole('button',{name:'加入行程',exact:true}).click();await closeDetail(page);
  const map=page.getByTestId('map-canvas');
  for(const name of ['自选甲','自选乙']){await map.click({position:{x:name==='自选甲'?300:600,y:350}});await page.getByRole('textbox',{name:'自定义地点名称'}).fill(name);await page.getByRole('button',{name:'添加为自定义目的地'}).click();await closeDetail(page);}
  await find(page,'丽江古城');await page.getByRole('button',{name:'加入行程',exact:true}).click();
  await expect(page.locator('.stop-number')).toHaveText(['S1','C1','C2','S2']);
  const ids=await page.locator('.itinerary-list li').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-place-id')));
  await page.locator('.itinerary-list li').last().dragTo(page.locator('.itinerary-list li').first());
  await expect(page.locator('.stop-number')).toHaveText(['S1','S2','C1','C2']);
  await page.getByRole('button',{name:'上移自选乙'}).click();await expect(page.locator('.stop-number')).toHaveText(['S1','S2','C1','C2']);
  await expect(page.locator('.itinerary-list li').nth(2)).toContainText('自选乙');
  const reorderedIds=await page.locator('.itinerary-list li').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-place-id')));expect([...reorderedIds].sort()).toEqual([...ids].sort());
  await page.getByRole('button',{name:'移除丽江古城'}).click();await expect(page.locator('.stop-number')).toHaveText(['S1','C1','C2']);
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(page.locator('.stop-number')).toHaveText(['S1','C1','C2']);
  const saved=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(saved.stops.every((s:object)=>!('displayCode' in s))).toBe(true);expect(saved.temporarySelection).toBeUndefined();
  await page.getByRole('button',{name:'地图标识'}).click();await expect(page.getByText('自定义地点编号')).toBeVisible();
});
test.describe('touch target',()=>{test.use({hasTouch:true,deviceScaleFactor:2});test('transparent halo responds to touch in CSS pixels',async({page})=>{await ready(page);await find(page,'四姑娘山');await closeDetail(page);const box=(await page.getByTestId('map-canvas').boundingBox())!;await page.touchscreen.tap(box.x+box.width/2-120+57,box.y+box.height/2);await expect(detail(page)).toBeVisible();await expect(temporary(page)).toHaveCount(0);});});

test('coincident planned places respect selected priority and stable visible targets',async({page})=>{
  await page.addInitScript(()=>{
    const customPlaces=['甲','乙'].map((name,i)=>({id:`custom-overlap-${i}`,name:`重叠地点${name}`,source:'user',sourceId:`custom-overlap-${i}`,address:'测试地点',updatedAt:'2026-12-09',category:'viewpoint',coordinate:{longitude:98.7,latitude:28.5,coordinateSystem:'WGS84'}}));
    localStorage.setItem('travelmap-phase2-v1',JSON.stringify({favorites:[],customPlaces,stops:customPlaces.map(p=>({placeId:p.id,role:'visit'}))}));
  });
  await ready(page);await find(page,'重叠地点乙');
  const map=page.getByTestId('map-canvas'),box=(await map.boundingBox())!,position={x:box.width/2-120,y:box.height/2};
  await map.click({position});await expect(detail(page)).toHaveCount(0);await expect(temporary(page)).toHaveCount(0);await page.waitForTimeout(300);
  await map.click({position});await expect(detail(page)).toBeVisible();
  const visibleName=await detail(page).getByRole('heading').innerText();
  for(let i=0;i<3;i++){await closeDetail(page);await map.click({position});await expect(detail(page).getByRole('heading')).toHaveText(visibleName);await expect(temporary(page)).toHaveCount(0);}
  await page.screenshot({path:'docs/interaction-overlap.png'});
});

test('mobile temporary popup fits viewport and can be cancelled',async({page})=>{
  await page.setViewportSize({width:390,height:844});await ready(page);await page.getByRole('button',{name:'收起旅行面板'}).click();
  await page.getByTestId('map-canvas').click({position:{x:190,y:320}});await expect(temporary(page)).toBeVisible();
  const bounds=(await temporary(page).boundingBox())!;expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(390);expect(bounds.y).toBeGreaterThanOrEqual(0);expect(bounds.y+bounds.height).toBeLessThanOrEqual(844);
  await page.screenshot({path:'docs/interaction-mobile.png'});await page.getByRole('button',{name:'取消选点'}).click();await expect(temporary(page)).toHaveCount(0);
});

