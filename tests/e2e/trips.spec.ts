import {test, expect} from './fixtures';
const custom = [{id: 'custom-plan-a', sourceId: 'custom-plan-a', name: '计划 A 起点', source: 'user', category: 'viewpoint', address: '云南 · 合成测试', updatedAt: '2026-12-10', coordinate: {longitude: 100.2, latitude: 26.8, coordinateSystem: 'WGS84'}},
  {id: 'custom-plan-b', sourceId: 'custom-plan-b', name: '计划 A 终点', source: 'user', category: 'hotel', address: '云南 · 合成测试', updatedAt: '2026-12-10', coordinate: {longitude: 100.3, latitude: 26.9, coordinateSystem: 'WGS84'}}];
const initial = {tripId: 'trip-plan-a', tripName: '云南自驾', days: [{id: 'day-1'}], activeDayId: 'day-1', customPlaces: custom, stops: custom.map(p => ({placeId: p.id, role: 'visit', dayId: 'day-1'}))};

test('multiple plans preserve roads, strategy, dates and edits across switching, copies, deletion and reload', async ({page}) => {
  let requests = 0;
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(d => {if (!localStorage.getItem('travelmap-phase2-v1')) localStorage.setItem('travelmap-phase2-v1', JSON.stringify(d));}, initial);
  await page.route('**/api/routes/driving', async route => {
    requests++; const {points, dayId, strategy} = route.request().postDataJSON();
    await route.fulfill({json: {id: `road-${dayId}`, dayId, strategy, coordinateSystem: 'WGS84', provider: 'fixture', updatedAt: new Date().toISOString(), complete: true, totalDistanceMeters: 1600, totalDurationSeconds: 240,
      segments: [{id: 'leg', originId: points[0].id, destinationId: points[1].id, originName: points[0].name, destinationName: points[1].name, status: 'ready', geometry: points.map((p: any) => [p.coordinate.longitude, p.coordinate.latitude]), roads: ['合成道路'], warnings: [], distanceMeters: 1600, durationSeconds: 240, updatedAt: new Date().toISOString()}]}});
  });
  await page.goto('/'); await page.getByRole('button', {name: /我的行程/}).click();
  const map = page.getByTestId('map-canvas'), selector = page.getByRole('combobox', {name: '当前旅行计划'});
  await expect(map).toHaveAttribute('data-route-segment-count', '1'); await page.getByLabel('出发日期').fill('2026-12-20');
  await page.getByRole('combobox', {name: '路线偏好'}).selectOption('avoid-highway'); await expect.poll(() => requests).toBe(2); await expect(map).toHaveAttribute('data-route-segment-count', '1');
  await page.getByRole('button', {name: '保存草稿'}).click();
  await page.getByRole('button', {name: /管理旅行/}).click(); const dialog = page.getByRole('dialog', {name: '行程管理'});
  await dialog.getByLabel('新旅行名称').fill('川西环线'); await dialog.getByRole('button', {name: '新建行程'}).click();
  await expect(page.getByLabel('旅行名称', {exact: true})).toHaveValue('川西环线'); await expect(map).toHaveAttribute('data-route-segment-count', '0');
  const secondId = await selector.inputValue(); expect(secondId).not.toBe('trip-plan-a');
  await page.getByRole('button', {name: '新增旅行日'}).click(); await expect(page.getByRole('combobox', {name: '当前旅行日'}).locator('option')).toHaveCount(3);
  await selector.selectOption('trip-plan-a'); await expect(map).toHaveAttribute('data-route-view', 'overview'); await expect(map).toHaveAttribute('data-route-segment-count', '1');
  await page.getByRole('combobox', {name: '当前旅行日'}).selectOption('day-1'); await expect(page.getByLabel('出发日期')).toHaveValue('2026-12-20'); await expect(page.getByRole('combobox', {name: '路线偏好'})).toHaveValue('avoid-highway'); expect(requests).toBe(2);
  await page.getByRole('button', {name: /管理旅行/}).click(); await dialog.locator('.trip-card').filter({hasText: '云南自驾'}).getByRole('button', {name: '复制行程', exact: true}).click();
  const copyId = await selector.inputValue(); expect(copyId).not.toBe('trip-plan-a');
  await page.getByRole('combobox', {name: '当前旅行日'}).selectOption('day-1'); await page.getByRole('button', {name: '移除计划 A 终点'}).click(); await expect(map).toHaveAttribute('data-route-segment-count', '0');
  await page.getByRole('button', {name: /管理旅行/}).click(); const copyCard = dialog.locator('.trip-card').filter({hasText: '云南自驾 · 副本'});
  await copyCard.getByRole('button', {name: '重命名行程'}).click(); await copyCard.getByLabel('行程新名称').fill('短途旅行'); await copyCard.getByRole('button', {name: '保存行程名称'}).click(); await expect(dialog.locator('.trip-card').filter({hasText: '短途旅行'})).toBeVisible();
  await page.screenshot({path: 'docs/multiple-trips-desktop.png'}); await dialog.getByRole('button', {name: '关闭旅行计划管理'}).click();
  await page.reload(); await page.getByRole('button', {name: /我的行程/}).click(); await expect(selector).toHaveValue(copyId); await expect(selector.locator('option')).toHaveCount(3);
  await selector.selectOption(secondId); await expect(page.getByRole('combobox', {name: '当前旅行日'}).locator('option')).toHaveCount(3); await expect(page.getByLabel('出发日期')).toHaveValue('');
  await selector.selectOption('trip-plan-a'); await expect(map).toHaveAttribute('data-route-segment-count', '1'); expect(requests).toBe(2);
  await page.getByRole('button', {name: /管理旅行/}).click(); const originalCard = dialog.locator('.trip-card').filter({hasText: '云南自驾'}); await originalCard.getByRole('button', {name: '删除行程', exact: true}).click(); await originalCard.getByRole('button', {name: '确认删除行程'}).click(); await expect(dialog.locator('.trip-card')).toHaveCount(2);
  await page.setViewportSize({width: 390, height: 844}); await page.screenshot({path: 'docs/multiple-trips-mobile.png'}); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await dialog.getByRole('button', {name: '关闭旅行计划管理'}).click(); await page.getByRole('button',{name:'草稿',exact:true}).click(); await expect(page.locator('.favorite-route-card')).toHaveCount(1);
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('travelmap-trips-v1')!))).plans.some((p: any) => p.trip.tripId === 'trip-plan-a')).toBe(false); expect(errors).toEqual([]);
});

test('favorite editing creates a durable plan and v2 backup includes all plans with v1 compatibility', async ({page}, info) => {
  await page.goto('/'); await page.getByRole('button', {name: /我的行程/}).click(); await page.getByLabel('旅行名称', {exact: true}).fill('原始计划'); await page.getByLabel('旅行名称', {exact: true}).press('Enter');
  await page.getByRole('button', {name: '保存草稿'}).click(); await page.getByRole('button',{name:'草稿',exact:true}).click(); await page.getByRole('button', {name:/预览草稿/}).click();
  await page.getByRole('button', {name: '继续编辑', exact: true}).click(); await page.getByRole('button',{name:'更多行程操作'}).click(); await page.getByRole('button',{name:'另存为新草稿'}).click(); await page.getByLabel('新草稿名称').fill('独立收藏副本');await page.getByRole('button',{name:'确认另存为'}).click(); await page.getByRole('button', {name: '新增旅行日'}).click(); await page.getByRole('combobox', {name: '驾车路线偏好'}).selectOption('highway');
  const id = await page.getByRole('combobox', {name: '当前旅行计划'}).inputValue(); await page.getByRole('combobox',{name:'当前旅行计划'}).selectOption({index:0}); await expect(page.getByRole('combobox', {name: '当前旅行计划'}).locator('option')).toHaveCount(2);
  await page.reload(); await page.getByRole('button', {name: /我的行程/}).click(); await page.getByRole('combobox', {name: '当前旅行计划'}).selectOption(id); await expect(page.getByLabel('旅行名称', {exact: true})).toHaveValue('独立收藏副本');
  await page.getByRole('combobox', {name:'当前旅行日'}).selectOption({index:1}); await expect(page.getByRole('combobox', {name:'驾车路线偏好'})).toHaveValue('highway');
  await page.getByRole('button', {name: '备份与恢复', exact: true}).click(); const backup = page.getByRole('dialog', {name: '备份与恢复'});
  const downloaded = page.waitForEvent('download'); await backup.getByRole('button', {name: '下载完整备份'}).click(); const file = await downloaded; const stream = await file.createReadStream(); const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk as Buffer); const data = JSON.parse(Buffer.concat(chunks).toString());
  expect(data.version).toBe(2); expect(data.plans).toHaveLength(2); expect(data.activeTripId).toBe(id);
  const upload = (value: any) => ({name: 'plans.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value))});
  await backup.getByLabel('选择备份文件').setInputFiles(upload(data)); await expect(backup.locator('.backup-preview')).toContainText('2 份计划'); await backup.getByLabel('同时恢复备份中的旅行计划').check(); await expect(backup.locator('.backup-preview')).toContainText('2 份重复计划'); await backup.getByRole('button', {name: '确认导入'}).click(); await expect(backup.getByRole('status')).toContainText('导入完成');
  const legacy = {...data, version: 1}; delete legacy.plans; delete legacy.activeTripId;
  await backup.getByLabel('选择备份文件').setInputFiles(upload(legacy)); await expect(backup.locator('.backup-preview')).toContainText('已兼容读取旧版备份');
  await backup.getByRole('button', {name: '取消导入'}).click(); expect((await page.evaluate(() => JSON.parse(localStorage.getItem('travelmap-trips-v1')!))).plans).toHaveLength(2);
  // Simulate a fresh browser after the old page has flushed its route strategy.
  await page.addInitScript(() => localStorage.clear()); await page.reload(); await page.getByRole('button', {name: '备份与恢复', exact: true}).click();
  await backup.getByLabel('选择备份文件').setInputFiles(upload(data)); await backup.getByLabel('同时恢复备份中的旅行计划').check(); await backup.getByLabel('重复收藏处理').selectOption('replace');
  await backup.getByRole('button', {name: '确认导入'}).click(); await expect(backup.getByRole('status')).toContainText('导入完成'); await backup.getByRole('button', {name: '关闭备份与恢复'}).click();
  await expect(page.getByRole('combobox', {name:'当前旅行计划'}).locator('option')).toHaveCount(2); await expect(page.getByLabel('旅行名称', {exact:true})).toHaveValue('独立收藏副本');
  const originalId=data.plans.find((p:any)=>p.trip.tripName==='原始计划').trip.tripId;
  await page.getByRole('combobox', {name:'当前旅行计划'}).selectOption(originalId); await expect(page.getByLabel('旅行名称', {exact:true})).toHaveValue('原始计划');
  await expect(page.getByRole('combobox', {name:'当前旅行日'}).locator('option')).toHaveCount(2);

});
