import {test,expect} from './fixtures';
import {plannerData} from './planner-data';

test('late place suggestions respect typed names, waypoint time survives reload',async({page})=>{
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/places/reverse?*',async r=>{
    await wait;
    await r.fulfill({json:{address:'示例地址',nearby:[{name:'自动名称',address:''}],provider:'amap'}});
  });
  await page.goto('/');
  await expect(page.locator('.map-status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByTestId('map-canvas').click({position:{x:340,y:320}});
  const field=page.getByLabel('自定义地点名称');
  await field.fill('手动名称');
  release();
  await expect(page.locator('.selection-location summary')).toContainText('示例地址');
  await expect(field).toHaveValue('手动名称');
  await page.getByLabel('添加为途经点').click();
  await page.getByLabel('停留时间',{exact:true}).selectOption('30');
  await plannerData(page,'travelmap-phase2-v1');
  await page.reload();
  await page.locator('.journey-entry').click();
  await page.locator('.stop-title').first().click();
  await expect(page.getByLabel('停留时间',{exact:true})).toHaveValue('30');
  await expect(page.getByLabel('地点类型',{exact:true})).toHaveValue('waypoint');
});

test('suggest a name, change the date, role and dwell time without losing the stop',async({page},info)=>{
  await page.route('**/api/places/reverse?*',async r=>{
    const p=new URL(r.request().url()).searchParams;
    await r.fulfill({json:{address:'四川省甘孜藏族自治州康定市塔公镇',nearby:[{name:'塔公草原观景台',address:''}],
      coordinate:{longitude:Number(p.get('longitude')),latitude:Number(p.get('latitude')),coordinateSystem:'WGS84'},provider:'amap'}});
  });
  await page.goto('/');
  await expect(page.locator('.map-status')).toContainText('地图已就绪',{timeout:30000});
  const map=page.getByTestId('map-canvas'),card=page.getByRole('region',{name:'景点详情'});
  await map.click({position:{x:340,y:320}});
  await expect(page.getByLabel('自定义地点名称')).toHaveValue('塔公草原观景台');
  await page.getByRole('button',{name:'添加为自定义目的地'}).click();
  await expect(card.getByRole('heading')).toHaveText('塔公草原观景台');
  const saved=async()=>JSON.parse((await plannerData(page,'travelmap-phase2-v1'))!);
  const original=await saved();
  await page.getByLabel('新增旅行日').click();
  await map.click({position:{x:730,y:520}});
  await expect(page.getByLabel('自定义地点名称')).toHaveValue('塔公草原观景台 2');
  await page.getByLabel('自定义地点名称').fill('停车场');
  await page.getByRole('button',{name:'添加为途经点'}).click();
  await card.getByLabel('地点类型').selectOption('visit');
  await card.getByLabel('停留时间').selectOption('45');
  await card.getByLabel('地点所属日期').selectOption('day-1');
  await expect(page.getByLabel('当前旅行日',{exact:true})).toHaveValue('day-1');
  await expect(page.locator('.stop-number')).toHaveText(['C1','C2']);
  await expect(card.getByLabel('停留时间')).toHaveValue('45');
  await card.screenshot({path:info.outputPath('fields.png')});
  await card.getByLabel('地点类型').selectOption('lodging');
  await expect(card.getByLabel('停留时间')).toHaveCount(0);
  const edited=await saved();
  expect(edited.stops[0]).toEqual(original.stops[0]);
  expect(edited.stops[1]).toMatchObject({placeId:edited.customPlaces[1].id,dayId:'day-1',role:'lodging',carryOver:true});
  expect(edited.customPlaces[1].name).toBe('停车场');
});

test('drag a selected custom bubble, recalculate once on release, undo and redo with the address',async({page},info)=>{
  const points=['观景点','停车场','客栈','湖畔'].map((name,i)=>({
    name,id:'custom-test'+i,sourceId:'custom-test'+i,source:'user',address:'原地址',category:'viewpoint',updatedAt:'2026-12-10',
    coordinate:{longitude:100.1+i*.15,latitude:26.8+i*.1,coordinateSystem:'WGS84'}
  }));
  await page.addInitScript(customPlaces=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify({
    days:[{id:'day-1'},{id:'day-2'}],customPlaces,stops:customPlaces.map((p,i)=>({placeId:p.id,role:'visit',dayId:i<2?'day-1':'day-2'}))
  })),points);
  const requests:string[]=[];
  await page.route('**/api/routes/driving',async r=>{
    const {points,dayId,strategy}=r.request().postDataJSON(),[a,b]=points;
    requests.push(dayId);
    const updatedAt=new Date().toISOString();
    await r.fulfill({json:{id:'road-'+dayId,dayId,strategy,complete:true,coordinateSystem:'WGS84',provider:'amap',updatedAt,
      totalDistanceMeters:20000,totalDurationSeconds:1800,segments:[{id:'leg',originId:a.id,destinationId:b.id,
        originName:a.name,destinationName:b.name,status:'ready',distanceMeters:20000,durationSeconds:1800,
        geometry:points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]),roads:[],warnings:[],updatedAt}]}});
  });
  await page.route('**/api/places/reverse?*',r=>r.fulfill({json:{address:'新地址',provider:'amap',nearby:[]}}));
  await page.goto('/');
  await expect(page.locator('.map-status')).toContainText('地图已就绪',{timeout:30000});
  await page.locator('.journey-entry').click();
  await expect.poll(()=>requests.length).toBe(2);
  await page.locator('.stop-title').first().click();
  const marker=page.locator('.custom-grab');
  await expect(marker).toBeInViewport();
  await page.waitForTimeout(850);
  const before=(await marker.boundingBox())!,x=before.x+before.width/2,y=before.y+before.height/2;
  const popup=page.getByRole('region',{name:'景点详情'});
  await page.screenshot({path:info.outputPath('before.png')});
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+125,y+70,{steps:10});
  await expect(popup).toBeHidden();
  expect(requests).toHaveLength(2);
  await page.mouse.up();
  await expect(popup).toContainText('新地址');
  await expect.poll(()=>requests.length).toBe(3);
  expect(requests[2]).toBe('day-1');
  const after=(await marker.boundingBox())!;
  expect(after.x-before.x).toBeCloseTo(125,0);
  expect(after.y-before.y).toBeCloseTo(70,0);
  const load=async()=>JSON.parse((await plannerData(page,'travelmap-phase2-v1'))!).customPlaces[0];
  const moved=await load();
  expect(moved.coordinate).not.toEqual(points[0].coordinate);
  expect(moved.id).toBe(points[0].id);
  await page.getByLabel('撤销',{exact:true}).click();
  expect(await load()).toEqual(points[0]);
  await page.getByLabel('重做',{exact:true}).click();
  expect(await load()).toEqual(moved);
});
