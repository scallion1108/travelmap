import {test,expect} from './fixtures';
import additions from '../../data/poi/outdoor-additions.json';
import images from '../../data/poi/images.json';
test('all 24 outdoor destinations open with their sourced coordinates and correct photo state',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  const search=page.getByRole('textbox',{name:'搜索区域或景点'}),detail=page.getByRole('region',{name:'景点详情'});
  for(const place of additions){
    await search.fill(place.name);await search.press('Enter');
    await expect(detail.getByRole('heading',{name:place.name,exact:true})).toBeVisible();
    await expect(detail.locator('.source-note')).toContainText(`${place.coordinate.longitude.toFixed(5)}, ${place.coordinate.latitude.toFixed(5)}`);
    if(place.id in images)await expect.poll(()=>detail.getByAltText(`${place.name}风景`).evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
    else await expect(detail).toContainText('暂无已授权照片');
  }
  await detail.getByRole('button',{name:'加入行程',exact:true}).click();
  await expect(page.getByLabel('地点编号 S1')).toBeVisible();
  await detail.getByRole('button',{name:'收藏景点',exact:true}).click();
  await page.reload();await page.getByRole('button',{name:'我的收藏',exact:true}).click();
  await expect(page.locator('.saved-place-card')).toContainText('岗云杉林');
});
