import {test,expect} from './fixtures';

test('budget splits, reuses road data, survives reload and stays with its own trip',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const places=['山谷','酒店'].map((name,i)=>({id:'custom-t'+i,sourceId:'custom-t'+i,name,source:'user',category:'viewpoint',address:'云南',updatedAt:'2026-12-10',
    coordinate:{longitude:100.24+i,latitude:26.87,coordinateSystem:'WGS84'}}));
  const flight={origin:'sha',destination:'bjs',from:'浦东',to:'大兴',date:'2031-03-01',number:'MU1234',depart:'06:30',arrive:'10:00',overnight:false,price:500,captured:10000,source:'page'};
  const seed={tripId:'budget-one',tripName:'预算测试',startDate:flight.date,days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-1',customPlaces:places,
    stops:places.map((p,i)=>({dayId:'day-1',placeId:p.id,role:i?'lodging':'visit'})),flights:[flight]};
  await page.addInitScript(data=>{if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(data));},seed);
  let jobs=0;
  await page.route('**/api/routes/driving',route=>{
    const {dayId,points,strategy}=route.request().postDataJSON();jobs++;
    return route.fulfill({json:{id:dayId,dayId,provider:'fixture',strategy,coordinateSystem:'WGS84',updatedAt:new Date().toISOString(),complete:true,totalDistanceMeters:100000,totalDurationSeconds:3600,segments:[{
      id:'leg',status:'ready',originId:points[0].id,destinationId:points[1].id,durationSeconds:3600,distanceMeters:100000,tollYuan:35.5,geometry:points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]),warnings:[],roads:[]
    }]}});
  });
  await page.goto('/');
  const open=()=>page.getByRole('button',{name:'旅行预算',exact:true}).click();
  const trip=()=>page.getByRole('button',{name:/我的行程/}).click();
  const dlg=page.getByRole('dialog',{name:'旅行预算'});
  const total=dlg.getByTestId('budget-total');
  const fill=(label:string,v:string)=>dlg.getByLabel(label,{exact:true}).fill(v);
  const show=(text:string)=>dlg.locator('summary').filter({hasText:text}).click();
  await trip();
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','1');
  await open();
  await expect(total).toHaveText('¥535.50');
  await fill('出行人数','2');await fill('总预算上限','2000');
  await fill('餐饮 / 人 / 天','60');await fill('住宿 / 晚（全员）','300');
  await show('自驾费用');await fill('租车 / 天','150');await fill('油价（元 / 升）','7.5');
  await fill('第 1 天过路费','0');await expect(total).toHaveText('¥1,900');
  await fill('第 1 天过路费','');
  await show('景点门票');await fill('山谷','90');
  await show('其他费用');await dlg.getByText('添加费用').click();
  await fill('费用名称','停车');await fill('金额','40');await dlg.getByLabel('费用日期').selectOption('day-2');
  await dlg.getByLabel('分摊方式').selectOption('person');await expect(total).toHaveText('¥2,195.50');
  await dlg.getByLabel('分摊方式').selectOption('group');
  await expect(total).toHaveText('¥2,155.50');await expect(dlg.getByTestId('budget-average')).toHaveText('¥1,077.75');
  await expect(dlg.locator('.budget-over')).toContainText('¥155.50');
  await dlg.getByText('每日明细').click();
  await expect(dlg.locator('article').first()).toContainText('¥1,845.50');
  await expect(dlg.locator('article').last()).toContainText('¥310');
  await dlg.screenshot({path:test.info().outputPath('budget-daily.png')});
  await dlg.getByText('费用设置').click();
  await dlg.screenshot({path:test.info().outputPath('budget-settings.png')});
  await dlg.getByText('保存预算').click();
  await page.reload();await trip();await open();await expect(total).toHaveText('¥2,155.50');
  await fill('出行人数','3');await dlg.getByText('取消').click();
  await open();await expect(total).toHaveText('¥2,155.50');await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/管理旅行/}).click();
  const manager=page.getByRole('dialog',{name:'我的旅行计划'});
  await manager.getByLabel('新旅行名称').fill('新行程');await manager.getByRole('button',{name:'新建旅行计划'}).click();
  await open();await expect(total).toHaveText('¥0');await page.keyboard.press('Escape');
  await page.getByRole('combobox',{name:'当前旅行计划'}).selectOption('budget-one');
  await open();await expect(total).toHaveText('¥2,155.50');
  expect(jobs).toBe(1);expect(errors).toEqual([]);
});
