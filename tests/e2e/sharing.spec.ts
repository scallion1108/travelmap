import {test, expect, type Page} from './fixtures';
const places = Array.from({length: 4}, (_, i) => ({id: `custom-share-${i}`, sourceId: `custom-share-${i}`, source: 'user', name: `分享测试地点${i + 1}`, address: '合成测试地址', category: i % 2 ? 'hotel' : 'viewpoint', updatedAt: '2026-12-11', coordinate: {longitude: 100.1 + i * .05, latitude: 27 + i * .03, coordinateSystem: 'WGS84'}}));
const draft = {tripId: 'share-source', tripName: '朋友的两日旅行', days: [{id: 'day-1'}, {id: 'day-2'}], customPlaces: places, stops: places.map((p, i) => ({placeId: p.id, dayId: `day-${Math.floor(i / 2) + 1}`, role: i % 2 ? 'lodging' : 'visit'}))};
async function createLink(page: Page) {
  await page.addInitScript(d => {if (!localStorage.getItem('travelmap-phase2-v1')) localStorage.setItem('travelmap-phase2-v1', JSON.stringify(d));}, draft);
  await page.route('**/api/routes/driving', async r => {
    const b = r.request().postDataJSON(), p = b.points;
    await r.fulfill({json: {id: 'route-' + b.dayId, dayId: b.dayId, strategy: b.strategy, coordinateSystem: 'WGS84', provider: 'amap', complete: true, updatedAt: '2026-12-11', totalDistanceMeters: 1200, totalDurationSeconds: 180,
      segments: [{id: p[0].id + '>' + p[1].id, originId: p[0].id, destinationId: p[1].id, originName: p[0].name, destinationName: p[1].name, status: 'ready', distanceMeters: 1200, durationSeconds: 180, geometry: [[p[0].coordinate.longitude, p[0].coordinate.latitude], [100.22, 27.12], [p[1].coordinate.longitude, p[1].coordinate.latitude]], roads: [], warnings: [], updatedAt: '2026-12-11'}]}});
  });
  await page.goto('/'); await page.getByRole('button', {name: /我的行程/}).click();
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-segment-count', '2');
  await page.getByRole('button', {name: '分享行程', exact: true}).click();
  await page.getByRole('button', {name: '生成分享链接'}).click();
  await expect(page.getByLabel('行程分享链接', {exact: true})).toBeVisible();
  return page.getByLabel('行程分享链接', {exact: true}).inputValue();
}

test('independent browser reads all days without new route requests, preserves local plans and saves an editable copy', async ({page, browser}) => {
  const link = await createLink(page), sender = await page.evaluate(() => localStorage.getItem('travelmap-phase2-v1'));
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  try {
    await context.route('**/api/**', r => r.fulfill({status: 503, json: {error: {message: '验收不调用在线服务'}}}));
    await context.addInitScript(() => {if (!localStorage.getItem('travelmap-phase2-v1')) localStorage.setItem('travelmap-phase2-v1', JSON.stringify({tripId: 'recipient-plan', tripName: '我原来的计划', stops: []}));});
    const viewer = await context.newPage(), errors: string[] = []; let requests = 0;
    viewer.on('pageerror', e => errors.push(e.message)); viewer.on('request', r => {if (r.url().includes('/api/routes/driving')) requests++;});
    await viewer.goto(link);
    const map = viewer.getByTestId('map-canvas');
    await expect(viewer.getByText('分享行程 · 只读查看', {exact: true})).toBeVisible();
    await expect(map).toHaveAttribute('data-route-view', 'overview'); await expect(map).toHaveAttribute('data-route-segment-count', '2');
    await expect(viewer.getByTestId('overview-summary')).toContainText('2.4 公里');
    const original = await viewer.evaluate(() => localStorage.getItem('travelmap-phase2-v1'));
    for (const id of ['day-1', 'day-2']) {
      await viewer.getByRole('combobox', {name: '当前旅行日'}).selectOption(id);
      await expect(map).toHaveAttribute('data-route-view', id); await expect(map).toHaveAttribute('data-route-segment-count', '2');
      await expect(viewer.getByRole('button', {name: '新增旅行日'})).toBeDisabled();
    }
    await expect(viewer.getByRole('button', {name: '移除分享测试地点3'})).toBeDisabled();
    expect(await viewer.evaluate(() => localStorage.getItem('travelmap-phase2-v1'))).toBe(original);
    await viewer.reload(); await expect(map).toHaveAttribute('data-route-view', 'overview'); await expect(map).toHaveAttribute('data-route-segment-count', '2');
    expect(requests).toBe(0); await viewer.screenshot({path: test.info().outputPath('share-view-desktop.png')});
    await viewer.setViewportSize({width: 390, height: 844});
    await viewer.getByRole('button', {name: '使用此路线'}).scrollIntoViewIfNeeded();
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await viewer.screenshot({path: test.info().outputPath('share-view-mobile.png')});
    await viewer.getByRole('button', {name: '使用此路线'}).click();
    await expect(viewer.getByLabel('旅行名称', {exact: true})).not.toHaveAttribute('readonly', '');
    expect(new URL(viewer.url()).hash).toBe('');
    await viewer.getByLabel('旅行名称', {exact: true}).fill('我的独立副本'); await viewer.getByLabel('旅行名称', {exact: true}).press('Enter');
    await viewer.reload(); await viewer.getByRole('button', {name: /我的行程/}).click();
    await expect(viewer.getByLabel('旅行名称', {exact: true})).toHaveValue('我的独立副本');
    await viewer.getByRole('combobox', {name: '当前旅行计划'}).selectOption('recipient-plan');
    await expect(viewer.getByLabel('旅行名称', {exact: true})).toHaveValue('我原来的计划');
    expect(await page.evaluate(() => localStorage.getItem('travelmap-phase2-v1'))).toBe(sender);
    expect(errors).toEqual([]);
  } finally {await context.close();}
});

test('clipboard fallback, return to draft and damaged-link recovery', async ({page}) => {
  const link = await createLink(page);
  await page.evaluate(() => {Object.defineProperty(navigator, 'clipboard', {value: {writeText: () => Promise.reject(new Error('denied'))}, configurable: true});});
  await page.getByRole('button', {name: '复制链接', exact: true}).click();
  await expect(page.getByRole('dialog', {name: '分享行程'})).toContainText('请手动复制');
  await page.goto(link); await expect(page.getByText('分享行程 · 只读查看', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: '返回原行程', exact: true}).click();
  expect(new URL(page.url()).hash).toBe(''); await expect(page.getByLabel('旅行名称', {exact: true})).not.toHaveAttribute('readonly', '');
  const before = await page.evaluate(() => localStorage.getItem('travelmap-phase2-v1'));
  await page.goto('/#trip=v1.corrupt'); await expect(page.getByRole('alert')).toContainText('分享链接');
  await page.getByRole('button', {name: '返回我的地图'}).click();
  expect(new URL(page.url()).hash).toBe('');
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('travelmap-phase2-v1')!))).stops).toEqual(JSON.parse(before!).stops);
});

test('saved originals survive refresh, versions and independent draft edits',async({page})=>{
  const link=await createLink(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const library=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-route-library-v1')!));
  await page.goto(link);
  await button('收藏路线').click();
  await expect(button('已收藏')).toBeVisible();
  await page.reload();
  await expect(button('已收藏')).toBeVisible();
  await button('使用此路线').click();
  await expect(button('前往草稿')).toBeVisible();
  const title=page.getByLabel('旅行名称',{exact:true});
  await title.fill('自己的版本');await title.press('Enter');await button('保存修改').click();
  await page.goto(link);await button('继续编辑草稿').click();
  await expect(title).toHaveValue('自己的版本');
  expect((await library()).favorites).toHaveLength(1);
  await button('收藏').click();await button('路线收藏').click();
  await expect(page.locator('.favorite-route-card h3')).toHaveText('朋友的两日旅行');
  await button('查看路线').click();await expect(title).toHaveValue('朋友的两日旅行');
  await button('返回原行程').click();await expect(title).toHaveValue('自己的版本');
  await page.getByRole('combobox',{name:'当前旅行计划'}).selectOption('share-source');
  await title.fill('朋友的新版');await title.press('Enter');await button('分享行程').click();
  await button('生成分享链接').click();
  const next=await page.getByLabel('行程分享链接',{exact:true}).inputValue();
  await page.goto(next);await button('保留原版').click();
  expect((await library()).bookmarks[0].favoriteName).toBe('朋友的两日旅行');
  await page.reload();await button('更新收藏').click();
  expect((await library()).bookmarks).toHaveLength(1);
  expect((await library()).bookmarks[0].favoriteName).toBe('朋友的新版');
  await button('已收藏').click();expect((await library()).bookmarks).toHaveLength(0);
  await button('继续编辑草稿').click();await expect(title).toHaveValue('自己的版本');
});

test('private file and QR options reset and open from favorites',async({page})=>{
  await createLink(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog',{name:'分享行程'});
  await dialog.getByLabel('住宿地点').uncheck();
  await expect(dialog.locator('.share-trip-summary')).toContainText('2 站');
  await expect(dialog.locator('.route-thumbnail')).toHaveCount(0);
  await dialog.getByLabel('行程日期').uncheck();
  await expect(dialog.getByLabel('航班与票价')).toBeDisabled();
  await expect(page.getByLabel('行程分享链接',{exact:true})).toHaveCount(0);
  await button('二维码').click();await expect(dialog.locator('.share-qr svg')).toBeVisible();
  await dialog.screenshot({path:test.info().outputPath('qr.png')});
  const [file]=await Promise.all([page.waitForEvent('download'),button('导出行程文件').click()]);
  await button('关闭分享行程').click();await button('收藏').click();await button('路线收藏').click();
  await button('导入路线').click();await button('文件').click();
  await page.locator('input[type=file][aria-label="选择行程文件"]').setInputFiles(await file.path());
  await button('查看完整路线').click();
  await expect(button('收藏路线')).toBeVisible();
  await button('收藏路线').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-route-library-v1')!).bookmarks[0].snapshot);
  expect(saved.trip.stops).toHaveLength(2);expect(saved.trip.customPlaces).toHaveLength(2);
  expect(saved.trip.startDate).toBe('');expect(JSON.stringify(saved)).not.toContain('分享测试地点2');
});

test('draft and plan share their own saved content without switching the editor',async({page})=>{
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await createLink(page);await button('关闭分享行程').click();
  await button('保存草稿').click();await button('前往草稿').click();
  await button('加入旅行计划').click();
  await button('更多计划操作').click();await button('重命名计划').click();
  await page.getByLabel('计划名称',{exact:true}).fill('新的正式计划');
  await button('保存名称').click();
  for(const [tab,title] of [['计划','新的正式计划'],['草稿','朋友的两日旅行']]){
    await button(tab).click();await button('更多'+tab+'操作').click();await button('分享行程').click();
    const dialog=page.getByRole('dialog',{name:'分享行程'});
    await expect(dialog.getByRole('heading',{name:title})).toBeVisible();
    await button('生成分享链接').click();
    await expect(dialog.getByLabel('行程分享链接',{exact:true})).toBeVisible();
    await button('关闭分享行程').click();
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('travelmap-phase2-v1')!).tripId)).toBe('share-source');
  }
});

test('import chat text without navigating, save original once and open a read-only map',async({page})=>{
  const calls:string[]=[];
  page.on('request',r=>{if(r.url().includes('example.invalid'))calls.push(r.url());});
  const link=await createLink(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const original=await page.evaluate(()=>localStorage.getItem('travelmap-phase2-v1'));
  const input=page.getByLabel('好友分享链接',{exact:true});
  const dialog=page.getByRole('dialog',{name:'导入路线'});
  const chat='看看这条路线 https://example.invalid/'+new URL(link).hash+'。下周出发！';
  await button('关闭分享行程').click();
  await button('探索').click();
  await page.locator('.sidebar').screenshot({path:test.info().outputPath('entry.png'),animations:'disabled'});
  await button('导入好友分享的路线').click();
  await dialog.screenshot({path:test.info().outputPath('input.png'),animations:'disabled'});
  await input.fill('不含链接');await expect(dialog.getByRole('alert')).toContainText('未找到行程');
  await input.fill(link+' #trip=v1.second');await expect(dialog.getByRole('alert')).toContainText('多条路线');
  await input.fill(chat);
  await expect(dialog.getByRole('heading',{name:draft.tripName})).toBeVisible();
  await expect(dialog).toContainText('2 天 · 4 站 · 2.4 公里');
  await dialog.screenshot({path:test.info().outputPath('recognized.png'),animations:'disabled'});
  await button('收藏路线').click();
  await expect(button('已收藏')).toBeDisabled();
  await button('收藏 › 路线收藏').click();
  await expect(page.locator('.favorite-route-card')).toHaveCount(1);
  await button('导入路线').click();
  await page.evaluate(value=>Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>value},configurable:true}),chat);
  await button('从剪贴板粘贴').click();
  await expect(button('已收藏')).toBeDisabled();
  await button('查看完整路线').click();
  await expect(page.getByTestId('map-canvas')).toHaveAttribute('data-route-view','overview');
  await expect(page.getByLabel('旅行名称',{exact:true})).toHaveAttribute('readonly','');
  expect(await page.evaluate(()=>localStorage.getItem('travelmap-phase2-v1'))).toBe(original);
  expect(calls).toEqual([]);
  expect(new URL(page.url()).hash).toBe('');
  await button('使用此路线').click();
  await expect(page.getByLabel('旅行名称',{exact:true})).not.toHaveAttribute('readonly','');
});

test('read real QR screenshot via upload and paste, reject unrelated files and handle dropped JSON',async({page})=>{
  await createLink(page);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('二维码').click();
  const image=await page.locator('.share-qr svg').screenshot({path:test.info().outputPath('code.png')});
  const [download]=await Promise.all([page.waitForEvent('download'),button('导出行程文件').click()]);
  await button('关闭分享行程').click();
  await button('探索').click();
  await button('导入好友分享的路线').click();
  const dialog=page.getByRole('dialog',{name:'导入路线'});
  await button('二维码').click();
  await page.locator('input[aria-label="二维码图片文件"]').setInputFiles({name:'qr.png',mimeType:'image/png',buffer:image});
  await expect(dialog).toContainText(draft.tripName,{timeout:15000});
  await button('换一条').click();
  await button('分享链接').click();
  await dialog.evaluate((el,base64)=>{
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'paste.png',{type:'image/png'}));
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:dt}));
  },image.toString('base64'));
  await expect(dialog).toContainText(draft.tripName,{timeout:15000});
  await button('换一条').click();
  await button('文件').click();
  await page.locator('input[aria-label="选择行程文件"]').setInputFiles({name:'wrong.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(dialog.getByRole('alert')).toContainText('TravelMap');
  const json=await (await import('node:fs/promises')).readFile(await download.path(),'utf8');
  await dialog.evaluate((el,body)=>{
    const dt=new DataTransfer();
    dt.items.add(new File([body],'trip.json',{type:'application/json'}));
    el.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));
  },json);
  await expect(dialog).toContainText(draft.tripName);
  await page.setViewportSize({width:375,height:700});
  await expect(button('查看完整路线')).toBeInViewport();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
