import {test,expect} from './fixtures';

test('flights, airport roads and timing survive reload without changing POI routing',async({page})=>{
  const point={id:'custom-stop-1',sourceId:'custom-stop-1',source:'user',category:'viewpoint',address:'丽江',name:'丽江古城',updatedAt:'2026-12-10',coordinate:{longitude:100.24,latitude:26.87,coordinateSystem:'WGS84'}};
  const base={origin:'sha',destination:'ljg',from:'浦东国际机场T2',to:'三义机场',date:'2031-03-01',number:'MU1234',depart:'06:30',arrive:'10:00',overnight:false,price:600,captured:10000,source:'page'};
  const flights=[base,{...base,origin:'ljg',destination:'sha',from:base.to,to:base.from,depart:'14:30',arrive:'17:40',number:'MU4321'}];
  const seed={startDate:base.date,days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-1',customPlaces:[point],stops:[{dayId:'day-1',placeId:point.id,role:'visit'}],flights};
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(data=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data));},seed);
  const jobs:string[]=[];
  await page.route('**/api/routes/driving',route=>{
    const {dayId,points,strategy}=route.request().postDataJSON();
    jobs.push(dayId);
    return route.fulfill({json:{id:dayId,dayId,provider:'fixture',strategy,coordinateSystem:'WGS84',updatedAt:new Date().toISOString(),complete:true,totalDistanceMeters:24000,totalDurationSeconds:1800,segments:[{
      id:'leg',status:'ready',originId:points[0].id,destinationId:points[1].id,durationSeconds:1800,distanceMeters:24000,geometry:points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]),warnings:[],roads:[]
    }]}});
  });
  await page.goto('/');
  const open=()=>page.getByRole('button',{name:/我的行程/}).click();
  await open();
  const map=page.getByTestId('map-canvas');
  await expect(map).toHaveAttribute('data-flight-count','2');
  await expect(map).toHaveAttribute('data-transfer-count','2');
  await expect(map.locator('.flight-port')).toHaveCount(2);
  const pvg=map.locator('.flight-port',{hasText:'PVG'});
  const ljg=map.locator('.flight-port',{hasText:'LJG'});
  await expect(pvg.locator('.flight-port-time')).toHaveText(['起飞 06:30','到达 17:40']);
  await expect(ljg.locator('.flight-port-time')).toHaveText(['到达 10:00','起飞 14:30']);
  await expect(ljg.locator('.flight-port-date')).toHaveText('03/01');
  await expect(map).toHaveAttribute('data-route-segment-count','0');
  await expect(page.locator('.airport-timing')).toContainText('11:30 到首站');
  await page.getByRole('button',{name:'旅行预算'}).click();
  const budget=page.getByRole('dialog',{name:'旅行预算'});
  await expect(budget).toContainText('部分过路费未知');
  await budget.locator('summary').filter({hasText:'自驾费用'}).click();
  await expect(budget).toContainText('48.0 km');
  await budget.getByLabel('油价（元 / 升）').fill('7.5');
  await expect(budget.getByTestId('budget-total')).toHaveText('¥1,228.80');
  await budget.getByLabel('计入机场接驳里程和过路费').uncheck();
  await expect(budget.getByTestId('budget-total')).toHaveText('¥1,200');
  await expect(budget).not.toContainText('部分过路费未知');
  await budget.getByText('取消').click();
  await expect(page.locator('.flight-conflict')).toContainText('30 分钟');
  await page.locator('.airport-timing summary').click();
  const stay=page.getByLabel(/每个游览点/);
  await stay.fill('15');await stay.press('Enter');
  await expect(page.locator('.flight-margin')).toContainText('15 分钟');
  await page.locator('.view-flight').first().click();
  await expect(pvg.locator('.flight-port-card')).toBeInViewport({ratio:0.99});
  await expect(ljg.locator('.flight-port-card')).toBeInViewport({ratio:0.99});
  const days=page.getByRole('combobox',{name:'当前旅行日'});
  await days.selectOption('day-2');
  await expect(page.locator('.trip-flight')).toHaveCount(0);
  await expect(map.locator('.flight-port-time')).toHaveCount(0);
  await days.selectOption('overview');
  await expect(map.locator('.flight-port-time')).toHaveCount(4);
  await expect(page.locator('.trip-flight')).toHaveCount(2);
  await expect(page.locator('.flight-margin')).toContainText('15 分钟');
  await page.getByRole('link',{name:'旅行记忆'}).click();
  await expect(page.locator('.memory-workspace')).toBeVisible();
  await expect(page.locator('.flight-port').first()).toBeHidden();
  await page.getByRole('link',{name:'旅行规划'}).click();
  await expect(map.locator('.flight-port').first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(jobs).toEqual(['airport-transfer','airport-transfer']);
  await page.reload();await open();
  await expect(page.locator('.flight-margin')).toContainText('15 分钟');
  await page.getByLabel('移除航班 MU4321').click();
  await expect(pvg.locator('.flight-port-time')).toHaveText(['起飞 06:30']);
  await expect(ljg.locator('.flight-port-time')).toHaveText(['到达 10:00']);
  await expect(map).toHaveAttribute('data-transfer-count','1');
  await expect(map).toHaveAttribute('data-flight-count','1');
  await page.getByLabel('移除航班 MU1234').click();
  await expect(map.locator('.flight-port')).toHaveCount(0);
  await expect(map).toHaveAttribute('data-transfer-count','0');
  expect(errors).toEqual([]);
});

test('an overnight arrival is shown on the first day and an uncertain airport must be confirmed',async({page})=>{
  const flight={origin:'sha',destination:'ljg',from:'上海',to:'三义机场',date:'2030-12-31',number:'MU5555',depart:'21:00',arrive:'00:15',overnight:true,price:600,captured:10000,source:'paste'};
  await page.addInitScript(data=>{
    if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data));
  },{startDate:'2031-01-01',days:[{id:'day-1'}],activeDayId:'day-1',flights:[flight]});
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
  const map=page.getByTestId('map-canvas');
  await expect(map).toHaveAttribute('data-flight-count','0');
  await page.getByLabel('确认起飞机场').selectOption({label:'上海浦东机场'});
  await expect(map).toHaveAttribute('data-flight-count','1');
  await page.getByRole('combobox',{name:'当前旅行日'}).selectOption('overview');
  const arrival=map.locator('.flight-port',{hasText:'LJG'});
  await expect(arrival.locator('time')).toHaveAttribute('datetime','2031-01-01T00:15');
  await expect(arrival.locator('small')).toHaveText('次日');
  await expect(arrival.locator('.flight-port-date')).toHaveText('01/01');
  await expect(map.locator('.flight-port',{hasText:'PVG'}).locator('time')).toHaveAttribute('datetime','2030-12-31T21:00');
  await expect(page.locator('.trip-flight')).toContainText('2031-01-01 · 第 1 天');
  await page.reload();
  await expect(map.locator('.flight-port',{hasText:'PVG'})).toHaveCount(1);
});

test('different dates share one airport label in overview and follow the selected day',async({page})=>{
  const outbound={origin:'sha',destination:'ljg',from:'浦东',to:'三义',date:'2031-03-01',number:'MU1234',depart:'09:30',arrive:'13:10',overnight:false,price:600,captured:10000,source:'page'};
  const inbound={...outbound,origin:'ljg',destination:'sha',from:'三义',to:'浦东',date:'2031-03-02',number:'MU4321',depart:'06:00',arrive:'09:20'};
  await page.addInitScript(data=>localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data)),
    {startDate:outbound.date,days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-1',flights:[inbound,outbound]});
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
  const airport=page.getByTestId('map-canvas').locator('.flight-port',{hasText:'LJG'});
  const days=page.getByRole('combobox',{name:'当前旅行日'});
  await expect(airport.locator('.flight-port-time')).toHaveText(['到达 13:10']);
  await days.selectOption('day-2');
  await expect(airport.locator('.flight-port-time')).toHaveText(['起飞 06:00']);
  await days.selectOption('overview');
  await expect(airport).toHaveCount(1);
  await expect(airport.locator('.flight-port-date')).toHaveText(['03/01','03/02']);
  await expect(airport.locator('time')).toHaveText(['13:10','06:00']);
});
