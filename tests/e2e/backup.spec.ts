import {readFile} from 'node:fs/promises';
import {test, expect} from './fixtures';
const places = Array.from({length: 6}, (_, i) => ({id: `custom-backup-${i}`, sourceId: `custom-backup-${i}`, source: 'user', name: `备份地点${i + 1}`, address: '云南 · 测试地点', category: i % 2 ? 'hotel' : 'viewpoint', description: '备份备注', updatedAt: '2026-12-10', coordinate: {longitude: 100.2 + i * .05, latitude: 26.8 + i * .04, coordinateSystem: 'WGS84'}}));
const days = [{id: 'day-1'}, {id: 'day-2'}, {id: 'day-3'}];
const draft = {tripId: 'trip-backup', tripName: '三日备份测试', days, activeDayId: 'day-1', customPlaces: places, favorites: [places[0].id], stops: places.map((p, i) => ({placeId: p.id, dayId: days[Math.floor(i / 2)].id, role: i % 2 ? 'lodging' : 'visit'}))};
const upload = (text: string) => ({name: 'TravelMap-test-backup.json', mimeType: 'application/json', buffer: Buffer.from(text)});

test('downloads a complete three-day backup and restores favorites and cached roads into an empty browser', async ({page}, info) => {
  let requests = 0;
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(d => {if (!sessionStorage.getItem('seeded')) {localStorage.setItem('travelmap-phase2-v1', JSON.stringify(d)); sessionStorage.setItem('seeded', '1');}}, draft);
  await page.route('**/api/routes/driving', async route => {
    requests++; const {points, dayId, strategy} = route.request().postDataJSON();
    await route.fulfill({json: {id: `route-${dayId}`, dayId, strategy, provider: 'fixture', coordinateSystem: 'WGS84', updatedAt: new Date().toISOString(), complete: true, totalDistanceMeters: 1200, totalDurationSeconds: 180,
      segments: [{id: 'seg', originId: points[0].id, destinationId: points[1].id, originName: points[0].name, destinationName: points[1].name, status: 'ready', distanceMeters: 1200, durationSeconds: 180,
        geometry: [[points[0].coordinate.longitude, points[0].coordinate.latitude], [points[0].coordinate.longitude + .02, points[1].coordinate.latitude], [points[1].coordinate.longitude, points[1].coordinate.latitude]], warnings: [], roads: ['合成测试道路'], updatedAt: new Date().toISOString()}]}});
  });
  await page.goto('/'); await page.getByRole('button', {name: /我的行程/}).click();
  const map = page.getByTestId('map-canvas'); await expect(map).toHaveAttribute('data-route-segment-count', '3');
  await page.getByRole('button', {name: '收藏整条路线'}).click();
  await page.getByRole('button', {name: '备份与恢复', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '备份与恢复'});
  const downloadPromise = page.waitForEvent('download'); await dialog.getByRole('button', {name: '下载完整备份'}).click();
  const download = await downloadPromise, path = info.outputPath('backup.json'); await download.saveAs(path);
  const text = await readFile(path, 'utf8'), data = JSON.parse(text);
  expect(data.favoritePlaces).toHaveLength(1); expect(data.favoriteRoutes).toHaveLength(1); expect(Object.keys(data.workspace.draft.cache)).toHaveLength(3);
  expect(data.workspace.draft.trip.customPlaces[0].coordinate).toEqual(places[0].coordinate);
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.getByRole('button', {name: '备份与恢复', exact: true}).click();
  await dialog.getByLabel('选择备份文件').setInputFiles(upload(text));
  await expect(dialog.locator('.backup-preview')).toContainText('3 天 · 6 个目的地安排');
  await expect(dialog.getByLabel('同时恢复备份中的旅行计划')).not.toBeChecked();
  await dialog.getByLabel('同时恢复备份中的旅行计划').check();
  await page.screenshot({path: 'docs/backup-preview-desktop.png'});
  const count = requests; await dialog.getByRole('button', {name: '确认导入'}).click();
  await expect(dialog.getByRole('status')).toContainText('行程已恢复');
  await dialog.getByRole('button', {name: '关闭备份与恢复'}).click();
  await expect(page.getByLabel('旅行名称', {exact: true})).toHaveValue('三日备份测试');
  await expect(map).toHaveAttribute('data-route-segment-count', '3'); await expect(map).toHaveAttribute('data-route-view', 'overview');
  await expect(page.getByTestId('overview-summary')).toContainText('3.6 公里');
  await page.getByRole('combobox', {name: '当前旅行日'}).selectOption('day-2'); await expect(map).toHaveAttribute('data-route-segment-count', '3'); expect(requests).toBe(count);
  await page.getByRole('button', {name: '我的收藏', exact: true}).click(); await expect(page.getByRole('tab', {name: '地点收藏（1）'})).toBeVisible(); await expect(page.getByRole('tab', {name: '路线收藏（1）'})).toBeVisible();
  await page.reload(); await page.getByRole('button', {name: '我的收藏', exact: true}).click(); await page.getByRole('tab', {name: /路线收藏/}).click();
  await page.getByRole('button', {name: '打开路线', exact: true}).click(); await expect(map).toHaveAttribute('data-route-segment-count', '3');
  await page.getByRole('button', {name: '备份与恢复', exact: true}).click(); await dialog.getByLabel('选择备份文件').setInputFiles(upload(text));
  await expect(dialog.locator('.backup-preview')).toContainText('2 条重复收藏记录');
  await dialog.getByRole('button', {name: '确认导入'}).click(); await expect(dialog.getByRole('status')).toContainText('当前行程保持不变');
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('travelmap-route-library-v1')!))).favorites).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('invalid files and cancelled imports leave data unchanged, and backup controls fit on mobile', async ({page}) => {
  await page.goto('/'); await page.getByRole('button', {name: '备份与恢复', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '备份与恢复'});
  const saved = await page.evaluate(() => JSON.stringify({...localStorage}));
  await dialog.getByLabel('选择备份文件').setInputFiles(upload('{not json'));
  await expect(dialog.getByRole('alert')).toContainText('JSON'); await expect(dialog.getByRole('button', {name: '确认导入'})).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify({...localStorage}))).toBe(saved);
  const downloaded = page.waitForEvent('download'); await dialog.getByRole('button', {name: '下载完整备份'}).click();
  const file = await downloaded; const stream = await file.createReadStream(); const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  await dialog.getByLabel('选择备份文件').setInputFiles(upload(text)); await expect(dialog.locator('.backup-preview')).toBeVisible();
  await page.setViewportSize({width: 390, height: 844}); await page.screenshot({path: 'docs/backup-preview-mobile.png'});
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const box = await dialog.boundingBox(); expect(Math.abs(box!.x + box!.width / 2 - 195)).toBeLessThan(2);
  await dialog.getByRole('button', {name: '取消导入'}).click(); expect(await page.evaluate(() => JSON.stringify({...localStorage}))).toBe(saved);
  const future = JSON.parse(text); future.version = 999; await dialog.getByLabel('选择备份文件').setInputFiles(upload(JSON.stringify(future))); await expect(dialog.getByRole('alert')).toContainText('版本不支持');
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0);
});
