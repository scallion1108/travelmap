import {plannerData} from './planner-data';
import {test,expect} from './fixtures';

test('rename and delete same-named custom places from the catalog and details',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    if(localStorage.getItem('travelmap-phase2-v1'))return;
    const customPlaces=['a','b'].map((id,i)=>({id:`custom-${id}`,name:'自定义地点',source:'user',sourceId:`custom-${id}`,address:'地图手动选点',updatedAt:'2026-12-09',category:'viewpoint',coordinate:{longitude:98.7+i*.1,latitude:28.5,coordinateSystem:'WGS84'}}));
    localStorage.setItem('travelmap-phase2-v1',JSON.stringify({customPlaces,favorites:['custom-a'],stops:customPlaces.map(p=>({placeId:p.id,role:'visit'}))}));
  });
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  const first=page.locator('.poi-list-item[data-place-id="custom-a"]'),second=page.locator('.poi-list-item[data-place-id="custom-b"]');
  await first.locator('.poi-row').click();
  const detail=page.getByRole('region',{name:'景点详情'});
  await first.getByRole('button',{name:'重命名自定义地点',exact:true}).click();
  await first.getByRole('textbox',{name:'地点名称'}).fill('  ');await expect(first.getByRole('button',{name:'保存名称'})).toBeDisabled();
  await first.getByRole('textbox',{name:'地点名称'}).fill('  山间停车与观景点  ');await first.getByRole('button',{name:'保存名称'}).click();
  await expect(first.locator('strong')).toHaveText('山间停车与观景点');await expect(second.locator('strong')).toHaveText('自定义地点');await expect(detail.getByRole('heading')).toHaveText('山间停车与观景点');await expect(page.getByRole('region',{name:'地图选点'})).toHaveCount(0);
  const before=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(before.stops.map((s:{placeId:string})=>s.placeId)).toEqual(['custom-a','custom-b']);
  // Cancel a name change in details without affecting the selected place.
  await detail.getByRole('button',{name:'更多地点操作'}).click();
  await detail.getByRole('button',{name:'重命名山间停车与观景点'}).click();await detail.getByRole('textbox',{name:'地点名称'}).fill('不保存');await detail.getByRole('textbox').press('Escape');await expect(detail.getByRole('heading')).toHaveText('山间停车与观景点');
  await page.reload();await expect(first.locator('strong')).toHaveText('山间停车与观景点');
  await first.locator('.poi-row').click();await first.getByRole('button',{name:'删除山间停车与观景点',exact:true}).click();await first.getByRole('button',{name:'取消',exact:true}).click();await expect(first).toHaveCount(1);
  await first.getByRole('button',{name:'删除山间停车与观景点',exact:true}).click();await first.getByRole('button',{name:'确认删除',exact:true}).click();
  await expect(first).toHaveCount(0);await expect(second).toHaveCount(1);await expect(detail).toHaveCount(0);await expect(page.getByRole('region',{name:'地图选点'})).toHaveCount(0);
  await page.getByRole('button',{name:/我的行程/}).click();await expect(page.locator('.stop-number')).toHaveText(['C1']);
  await page.reload();await page.getByRole('button',{name:'探索',exact:true}).click();await expect(first).toHaveCount(0);await expect(second).toHaveCount(1);
  const saved=await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!));expect(saved.favorites).toEqual([]);expect(saved.stops.map((s:{placeId:string})=>s.placeId)).toEqual(['custom-b']);
  // The same operations remain usable in a narrow sidebar.
  await page.setViewportSize({width:390,height:844});await second.getByRole('button',{name:'重命名自定义地点'}).click();await second.getByRole('textbox',{name:'地点名称'}).fill('手机上的观景点');
  await page.screenshot({path:'docs/custom-place-edit-mobile.png'});
  await second.getByRole('button',{name:'保存名称'}).click();await expect(second.locator('strong')).toHaveText('手机上的观景点');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
});
