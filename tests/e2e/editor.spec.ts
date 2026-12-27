import {test,expect,type Page} from './fixtures';

const stops=['梅里雪山','虎跳峡','丽江古城','香格里拉','飞来寺','松赞林寺'].map((name,i)=>({
  name,id:'custom-u'+i,sourceId:'custom-u'+i,source:'user',category:'viewpoint',address:'云南',updatedAt:'2026-12-10',
  coordinate:{longitude:100.15+i*.09,latitude:26.8+(i%3)*.1,coordinateSystem:'WGS84'}
}));
const trip={tripId:'undo-test',tripName:'滇西北雪山之旅',startDate:'2027-05-03',activeDayId:'day-1',routeViewMode:'overview',
  days:[1,2,3].map(i=>({id:'day-'+i})),customPlaces:stops,
  stops:stops.map((p,i)=>({placeId:p.id,dayId:'day-'+(1+Math.floor(i/2)),role:'visit'}))};
const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true});
test.beforeEach(async({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.addInitScript(t=>{
    if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify(t));
  },trip);
  await page.route('**/api/routes/driving',async r=>{
    const {points,dayId,strategy}=r.request().postDataJSON(),[a,b]=points;
    const updatedAt=new Date().toISOString();
    await r.fulfill({json:{id:'road-'+dayId,dayId,strategy,complete:true,coordinateSystem:'WGS84',provider:'amap',updatedAt,
      totalDistanceMeters:135000,totalDurationSeconds:9900,
      segments:[{id:a.id+'>'+b.id,originId:a.id,destinationId:b.id,originName:a.name,destinationName:b.name,status:'ready',
        distanceMeters:135000,durationSeconds:9900,geometry:points.map((p:any)=>[p.coordinate.longitude,p.coordinate.latitude]),
        roads:[],warnings:[],updatedAt}]}});
  });
  await page.goto('/');
  await page.locator('.journey-entry').click();
  await expect(page.getByTestId('overview-summary')).toContainText('405.0 公里');
});

test('edit, undo and redo reorder and deletion with route refresh and history navigation',async({page},info)=>{
  const capture=(name:string)=>page.locator('.sidebar').screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
  const day=page.getByLabel('当前旅行日',{exact:true}),rows=page.locator('.itinerary-list li');
  const undo=button(page,'撤销'),redo=button(page,'重做');
  await expect(undo).toBeDisabled();
  await expect(button(page,'机票比价')).toBeInViewport();
  await capture('overview');
  await page.locator('.overview-days article').last().click();
  await expect(day).toHaveValue('day-3');
  await expect(page.getByLabel('旅行名称',{exact:true})).toBeInViewport();
  await button(page,'返回路线总览').click();
  await page.locator('.overview-days article').first().click();
  await expect(day).toHaveValue('day-1');
  await expect(undo).toBeDisabled();
  await capture('day');
  await button(page,'下移梅里雪山').click();
  await expect(rows.first()).toContainText('虎跳峡');
  await page.keyboard.press('Control+z');
  await expect(rows.first()).toContainText('梅里雪山');
  await page.keyboard.press('Control+Shift+z');
  await expect(rows.first()).toContainText('虎跳峡');
  await button(page,'移除梅里雪山').click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','2');
  await undo.click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count','3');
  await redo.click();
  await expect(rows).toHaveCount(1);
  await day.selectOption('day-2');
  await button(page,'删除当前旅行日').click();
  await button(page,'确认删除这一天').click();
  await expect(day.locator('option')).toHaveCount(3);
  await page.keyboard.press('Control+z');
  await expect(day).toHaveValue('day-2');
  await expect(rows.first()).toContainText('丽江古城');
  await page.keyboard.press('Control+y');
  await expect(day.locator('option')).toHaveCount(3);
  await button(page,'编辑历史').click();
  await expect(page.locator('.history-steps button')).toHaveCount(4);
  await page.getByRole('dialog',{name:'编辑历史'}).screenshot({path:info.outputPath('history.png')});
  await page.getByRole('button',{name:/记录起点/}).click();
  await expect(day).toHaveValue('day-1');
  await expect(rows.first()).toContainText('梅里雪山');
  await expect(undo).toBeDisabled();
  await expect(redo).toBeEnabled();
  await button(page,'新增旅行日').click();
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect(day.locator('option')).toHaveCount(4);
  await expect(page.locator('.phase-label')).toContainText('已保存');
  await page.reload();
  await page.locator('.journey-entry').click();
  await expect(undo).toBeDisabled();
  await expect(day.locator('option')).toHaveCount(4);
});

test('editing title leaves native keyboard undo alone and switching trips resets history',async({page})=>{
  await button(page,'新增旅行日').click();
  const field=page.getByLabel('旅行名称',{exact:true});
  await field.focus();
  await field.press('End');
  await field.press('a');
  await field.press('Control+z');
  await expect(field).toHaveValue(trip.tripName);
  await expect(page.getByLabel('当前旅行日',{exact:true}).locator('option')).toHaveCount(5);
  await field.blur();
  await button(page,'更多行程操作').click();
  await page.getByText('新建行程',{exact:true}).click();
  await expect(field).toHaveValue('新旅程');
  await expect(button(page,'撤销')).toBeDisabled();
  await expect(button(page,'重做')).toBeDisabled();
});
