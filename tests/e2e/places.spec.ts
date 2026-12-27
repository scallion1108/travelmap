import {test,expect} from './fixtures';
import places from '../../data/poi/places.json';
async function search(page:import('@playwright/test').Page,name:string){await page.getByRole('textbox',{name:'搜索区域或景点'}).fill(name);await page.getByRole('textbox',{name:'搜索区域或景点'}).press('Enter');await expect(page.getByRole('region',{name:'景点详情'}).getByRole('heading',{name,exact:true})).toBeVisible();}
test('map bubbles, details, favorites, itinerary and restore',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await expect(page.getByLabel('当前行政区划')).toHaveCount(0);
  await search(page,'梅里雪山');
  await expect.poll(()=>page.getByAltText('梅里雪山风景').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
  await page.getByRole('button',{name:'收藏景点',exact:true}).click();
  await page.getByRole('button',{name:'加入行程',exact:true}).click();
  await expect(page.getByRole('button',{name:'从第 1 天移除'})).toBeEnabled();
  await expect(page.locator('.itinerary-list li')).toHaveCount(1);
  await page.waitForTimeout(850);
  await page.screenshot({path:'docs/phase2-detail.png'});
  // Open the actual WebGL bubble after closing its detail card.
  await page.getByRole('button',{name:'关闭景点详情'}).click();
  const canvas=page.getByTestId('map-canvas');const box=(await canvas.boundingBox())!;
  await canvas.click({position:{x:box.width/2-120,y:box.height/2}});
  await expect(page.getByRole('region',{name:'景点详情'})).toBeVisible();
  await page.getByRole('button',{name:'从第 1 天移除'}).click();
  await expect(page.locator('.itinerary-list li')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'取消收藏',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'加入行程',exact:true}).click();
  await expect(page.getByLabel('地点编号 S1')).toBeVisible();
  await page.getByRole('button',{name:'关闭景点详情'}).click();
  await search(page,'丽江古城');await page.getByRole('button',{name:'加入行程',exact:true}).click();
  await page.getByRole('button',{name:'上移丽江古城'}).click();
  await expect(page.locator('.itinerary-list li').first()).toContainText('丽江古城');
  await page.locator('.itinerary-list li').first().dragTo(page.locator('.itinerary-list li').last());
  await expect(page.locator('.itinerary-list li').first()).toContainText('梅里雪山');
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();
  await expect(page.locator('.itinerary-list li')).toHaveCount(2);await expect(page.locator('.itinerary-list li').first()).toContainText('梅里雪山');
  await page.getByRole('button',{name:'收藏',exact:true}).click();await expect(page.locator('.saved-place-card')).toHaveCount(1);
  await expect(page.locator('.saved-place-card')).toContainText('梅里雪山');
  await page.getByRole('button',{name:/我的行程/}).click();await page.getByRole('button',{name:'移除梅里雪山'}).click();await expect(page.locator('.itinerary-list li')).toHaveCount(1);
  expect(errors).toEqual([]);
});
test('blank-map point creates lodging, nearby list and mobile details',async({page})=>{
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByTestId('map-canvas').click({position:{x:470,y:300}});
  await expect(page.getByRole('region',{name:'地图选点'})).toBeVisible();
  await page.getByRole('textbox',{name:'自定义地点名称'}).fill('今晚住宿');

  await page.getByRole('button',{name:'设置为住宿地点'}).click();
  await expect(page.locator('.itinerary-list')).toContainText('今晚住宿');await expect(page.locator('.itinerary-list')).toContainText('住宿');
  await search(page,'香格里拉');await page.getByRole('button',{name:'查看附近已收录地点'}).click();
  await expect(page.getByText('200 公里内 · 按直线距离排序')).toBeVisible();await expect(page.locator('.poi-list')).toContainText('松赞林寺');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'收起旅行面板'}).click();
  await search(page,'泸沽湖');await expect(page.getByRole('button',{name:'加入行程',exact:true})).toBeVisible();
  await page.waitForTimeout(850);await page.screenshot({path:'docs/phase2-mobile.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();await expect(page.locator('.itinerary-list')).toContainText('今晚住宿');
});
test('category filters and clustering operate without creating DOM markers',async({page})=>{
  await page.goto('/');await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await expect(page.locator('.maplibregl-marker')).toHaveCount(0);
  // Restrict to cultural sites and click the compact Lhasa cluster. Its points
  // come from the catalog, so adding distant destinations does not break this test.
  await page.getByRole('combobox',{name:'景点分类'}).selectOption('culture');
  await page.waitForTimeout(500);
  const canvas=page.getByTestId('map-canvas'),box=(await canvas.boundingBox())!;
  const world=512*Math.pow(2,5.3),projectY=(lat:number)=>(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2;
  const cluster=places.filter(p=>p.category==='culture'&&p.coordinate.longitude>91&&p.coordinate.longitude<91.6);
  expect(cluster.length).toBeGreaterThan(1);
  const lng=cluster.reduce((sum,p)=>sum+p.coordinate.longitude,0)/cluster.length;
  const y=cluster.reduce((sum,p)=>sum+projectY(p.coordinate.latitude),0)/cluster.length;
  await canvas.click({position:{x:box.width/2+(lng-98.5)/360*world,y:box.height/2+(y-projectY(29.8))*world}});
  await expect(page.getByRole('status')).not.toContainText('缩放 5.3');
  await expect(page.getByRole('region',{name:'地图选点'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'景点详情'})).toHaveCount(0);
  await page.getByRole('combobox',{name:'景点分类'}).selectOption('lake');
  await expect(page.locator('.poi-row')).toHaveCount(places.filter(p=>p.category==='lake').length);
  await page.getByRole('combobox',{name:'景点分类'}).selectOption('fuel');
  await expect(page.getByText('此类别暂未收录地点')).toBeVisible();
  await page.getByRole('combobox',{name:'景点分类'}).selectOption('all');
  await page.screenshot({path:'docs/phase2-overview.png'});
});

