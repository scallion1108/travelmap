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
    expect(requests).toBe(0); await viewer.screenshot({path: 'docs/share-view-desktop.png'});
    await viewer.setViewportSize({width: 390, height: 844});
    await viewer.getByRole('button', {name: '保存为我的行程'}).scrollIntoViewIfNeeded();
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await viewer.screenshot({path: 'docs/share-view-mobile.png'});
    await viewer.getByRole('button', {name: '保存为我的行程'}).click();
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
