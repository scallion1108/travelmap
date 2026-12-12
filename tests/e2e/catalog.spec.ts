import {test,expect} from './fixtures';
import places from '../../data/poi/places.json';
import images from '../../data/poi/images.json';
test('expanded catalog loads every photo and supports regional search, favorites and scenic numbering',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await expect(page.locator('.poi-row')).toHaveCount(62);
  // Decode the shipped assets in-browser, catching corrupt files and static-asset paths.
  const failures=await page.evaluate(async ids=>{
    const results=await Promise.all(ids.map(id=>new Promise<string|null>(resolve=>{
      const img=new Image();img.onload=()=>resolve(img.naturalWidth>0?null:id);img.onerror=()=>resolve(id);img.src=`/images/${id}.jpg`;
    })));return results.filter(Boolean);
  },Object.keys(images));
  expect(failures).toEqual([]);
  const search=page.getByRole('textbox',{name:'搜索区域或景点'}),detail=page.getByRole('region',{name:'景点详情'});
  for(const name of ['大理古城','黄龙风景区','大昭寺']){
    await search.fill(name);await search.press('Enter');
    await expect(detail.getByRole('heading',{name,exact:true})).toBeVisible();
    await expect.poll(()=>detail.getByAltText(`${name}风景`).evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
    await expect(detail.locator('.photo-credit a').first()).toHaveAttribute('href',/^https:\/\/commons.wikimedia.org\/wiki\/File:/);
  }
  await detail.getByRole('button',{name:'加入行程',exact:true}).click();
  await expect(page.getByLabel('地点编号 S1')).toBeVisible();
  await detail.getByRole('button',{name:'收藏景点',exact:true}).click();
  await page.getByRole('button',{name:'我的收藏',exact:true}).click();
  const saved=page.locator('.saved-place-card');await expect(saved).toContainText('大昭寺');
  await expect.poll(()=>saved.getByAltText('大昭寺',{exact:true}).evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await page.screenshot({path:'docs/catalog-desktop.png'});
  await page.reload();await page.getByRole('button',{name:'我的收藏',exact:true}).click();
  await expect(saved).toContainText('大昭寺');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'收起旅行面板'}).click();
  await search.fill('洱海');await search.press('Enter');
  await expect(detail.getByAltText('洱海风景')).toBeVisible();
  await expect.poll(()=>detail.getByAltText('洱海风景').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({path:'docs/catalog-mobile.png'});
});
