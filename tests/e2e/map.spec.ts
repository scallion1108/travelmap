import { test, expect } from './fixtures';
test('real map loads and exploration controls work', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const tile = page.waitForResponse(r => r.url().includes('tile.openstreetmap.org') && r.status() === 200);
  await page.goto('/');
  await tile;
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await expect(page.getByLabel('当前行政区划')).toHaveCount(0);
  await expect(page.locator('.maplibregl-ctrl-attrib')).not.toContainText('geoBoundaries');
  const map = page.getByTestId('map-canvas');
  const before = await map.boundingBox();
  await page.getByRole('button',{name:'收起旅行面板'}).click();
  await expect(page.getByRole('complementary',{name:'旅行面板'})).toBeHidden();
  expect((await map.boundingBox())!.width).toBeGreaterThan(before!.width);
  await page.getByRole('button',{name:'展开旅行面板'}).click();
  await expect(page.getByRole('complementary',{name:'旅行面板'})).toBeVisible();
  await page.getByRole('textbox',{name:'搜索区域或景点'}).fill('云南');
  await page.getByRole('textbox',{name:'搜索区域或景点'}).press('Enter');
  await expect(page.getByLabel('当前行政区划')).toContainText('云南省');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByRole('button',{name:'地图图层',exact:true}).click();
  await page.getByRole('button',{name:'标准地图',exact:true}).click();
  await expect(page.getByRole('button',{name:'标准地图',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'关闭图层'}).click();
  await map.click({position:{x:500,y:350}});
  await expect(page.getByRole('region',{name:'地图选点'})).toBeVisible();
  await page.getByRole('button',{name:'关闭坐标'}).click();
  await page.getByRole('button',{name:'全屏地图',exact:true}).click();
  await expect(page.getByRole('button',{name:'退出全屏',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'退出全屏',exact:true}).click();
  // Native map gestures: scroll zoom, pan, right-drag rotation.
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  const previousStatus = await page.getByRole('status').innerText();
  await page.mouse.wheel(0,-500);
  await expect(page.getByRole('status')).not.toHaveText(previousStatus);
  await page.mouse.down(); await page.mouse.move(box.x+box.width/2+100,box.y+box.height/2+70,{steps:12}); await page.mouse.up();
  await page.mouse.down({button:'right'}); await page.mouse.move(box.x+box.width/2+200,box.y+box.height/2+100,{steps:12}); await page.mouse.up({button:'right'});
  await page.getByRole('button',{name:'回到川滇藏'}).click();
  await expect(page.getByLabel('当前行政区划')).toContainText('四川省 · 云南省 · 西藏自治区');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByRole('button',{name:'地图图层',exact:true}).click();
  await page.getByRole('button',{name:'浅色地图',exact:true}).click();
  await page.getByRole('button',{name:'关闭图层'}).click();
  await page.screenshot({path:'docs/phase1-desktop.png'});
  expect(errors).toEqual([]);
});
test('region boundaries switch from all entry points and survive style changes', async ({page}) => {
  await page.goto('/');
  await page.locator('.region-hero').click();
  await expect(page.getByLabel('当前行政区划')).toContainText('四川省 · 云南省 · 西藏自治区');
  for (const name of ['云南','四川','西藏','青海','贵州','重庆']) {
    await page.locator('.region-list').getByRole('button',{name:new RegExp(name)}).click();
    await expect(page.getByLabel('当前行政区划')).toContainText(name);
  }
  await page.locator('.region-chips').getByRole('button',{name:'云南',exact:true}).click();
  await expect(page.getByLabel('当前行政区划')).toContainText('云南省');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.getByRole('button',{name:'地图图层',exact:true}).click();
  await page.getByRole('button',{name:'标准地图',exact:true}).click();
  await page.getByRole('button',{name:'关闭图层'}).click();
  await expect(page.getByLabel('当前行政区划')).toContainText('云南省');
  await page.screenshot({path:'docs/region-boundary-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'收起旅行面板'}).click();
  await page.getByRole('textbox',{name:'搜索区域或景点'}).fill('重庆');
  await page.getByRole('textbox',{name:'搜索区域或景点'}).press('Enter');
  await expect(page.getByLabel('当前行政区划')).toContainText('重庆市');
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.screenshot({path:'docs/region-boundary-mobile.png'});
  await page.reload();
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await expect(page.getByLabel('当前行政区划')).toHaveCount(0);
  await expect(page.locator('.maplibregl-ctrl-attrib')).not.toContainText('geoBoundaries');
});
test('mobile panel and help remain usable', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'收起旅行面板'}).click();
  await expect(page.getByRole('textbox',{name:'搜索区域或景点'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button',{name:'使用帮助'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'开始探索'}).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('status')).toContainText('地图已就绪',{timeout:30000});
  await page.screenshot({path:'docs/phase1-mobile.png'});
});
test('tile failures have an explicit recovery action', async ({page}) => {
  await page.route('https://tile.openstreetmap.org/**',route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('部分地图瓦片未能加载',{timeout:30000});
  await expect(page.getByRole('button',{name:'重试',exact:true})).toBeVisible();
});


