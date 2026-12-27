import {plannerData,freshPlanner} from './planner-data';
import {test,expect} from './fixtures';
test('guided planning adds places in the list and leads to the corresponding draft and plan',async({page})=>{
  await page.goto('/');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click({timeout:6500});
  const capture=async(name:string)=>page.screenshot({path:test.info().outputPath(name+'.png'),clip:{x:0,y:55,width:344,height:850},animations:'disabled'});
  await click('收藏');await expect(page.getByLabel('搜索收藏地点')).toHaveCount(0);
  await click('去探索景点');
  await click('第 1 天添加梅里雪山');
  await click('从第 1 天移除梅里雪山');
  await expect(page.locator('.poi-list .in-plan')).toHaveCount(0);
  await expect(page.getByRole('region',{name:'景点详情'})).toHaveCount(0);
  await click('第 1 天添加梅里雪山');await click('第 1 天添加虎跳峡');
  await expect(page.locator('.poi-list .in-plan')).toHaveText(['S1','S2']);
  await click('第 1 天 · 2 站');await expect(page.locator('.itinerary-list li')).toHaveCount(2);
  await click('保存草稿');await capture('editor');
  await click('前往草稿');
  await expect(page.locator('[data-draft-id][data-target=true]')).toHaveCount(1);
  await capture('draft-list');
  await click('加入旅行计划');await capture('plan-list');
  await click('编辑计划');await click('前往计划');
  await expect(page.getByRole('button',{name:'导入旅行记忆'})).toBeEnabled();
});
test('an empty plan offers to save the active trip and supports clearing a failed search',async({page})=>{
  await page.goto('/');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click({timeout:6000});
  await click('计划');await click('去探索景点');await click('第 1 天添加梅里雪山');
  await click('计划');await click('保存并前往草稿');
  await expect(page.locator('[data-draft-id]')).toHaveCount(1);
  await page.getByRole('textbox',{name:'搜索草稿'}).fill('不存在的草稿');
  await click('清除筛选');await click('加入旅行计划');
  await expect(page.getByRole('heading',{name:'旅行计划（1）'})).toBeVisible();
});
test('the four planning panels share heading and counter typography',async({page})=>{
  await page.goto('/');
  const styles=[];
  for(const [tab,title] of [['探索','精选景点'],['草稿','路线草稿'],['计划','旅行计划'],['收藏','地点收藏']]){
    await page.getByRole('button',{name:tab,exact:true}).click();
    const heading=page.getByRole('heading',{name:new RegExp('^'+title)});
    await expect(heading).toBeVisible();
    await expect(heading.locator('.count-pill')).toHaveText(/^\d+$/);
    styles.push(await heading.evaluate(el=>[el,el.querySelector('.count-pill')!].map(node=>{
      const s=getComputedStyle(node);
      const rect=node.getBoundingClientRect();
      return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.letterSpacing,s.columnGap,s.color,s.backgroundColor,s.borderRadius,rect.left,rect.top-el.closest(".places-section,.favorites-center")!.getBoundingClientRect().top,rect.height];
    })));
    await page.screenshot({path:test.info().outputPath(tab+'.png'),clip:{x:0,y:190,width:344,height:330}});
  }
  for(const style of styles.slice(1))expect(style).toEqual(styles[0]);
});
test('empty entry starts a journey and the active route resumes by name',async({page})=>{
  await page.goto('/');
  const entry=page.getByRole('button',{name:/我的行程/});
  await expect(entry).toContainText('点击开启新旅程');
  await expect(page.locator('.panel-tabs button')).toHaveText(['探索','草稿','计划','收藏']);
  await page.screenshot({path:test.info().outputPath('empty.png')});
  await entry.click();
  const name=page.getByLabel('旅行名称',{exact:true});
  await name.fill('雪山之行');await name.press('Enter');
  await expect(entry).toContainText('继续');
  await expect(entry).toContainText('雪山之行');
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();
  await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeDisabled();
  await page.reload();await expect(entry).toContainText('雪山之行');
  await entry.click();await expect(name).toHaveValue('雪山之行');
  await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeDisabled();
});

test('restoring just an old route draft does not replace the empty workspace or lose the route',async({page})=>{
  await page.addInitScript(()=>{
    if(sessionStorage.getItem('seeded'))return;
    sessionStorage.setItem('seeded','1');
    localStorage.setItem('travelmap-phase2-v1',JSON.stringify({tripId:'trip-local',tripName:'雪山旧路线',
      stops:[{placeId:'meili',dayId:'day-1',role:'visit'}],days:[{id:'day-1'}],activeDayId:'day-1'}));
  });
  await page.goto('/');
  const entry=page.getByRole('button',{name:/我的行程/});
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await entry.click();await click('保存草稿');await click('备份与恢复');
  const downloaded=page.waitForEvent('download');
  await click('下载完整备份');
  const file=await downloaded;
  const path=await file.path();
  // Clear after the previous page's pagehide handler flushes its work.
  await freshPlanner(page);
  await expect(entry).toContainText('点击开启新旅程');
  await click('备份与恢复');await page.getByLabel('选择备份文件').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:await (await import('node:fs/promises')).readFile(path)});
  await click('确认导入');await click('关闭备份与恢复');
  await expect(entry).toContainText('点击开启新旅程');
  await click('草稿');await click('继续编辑');
  await expect(entry).toContainText('雪山旧路线');
  await expect(page.getByLabel('旅行名称',{exact:true})).toHaveValue('雪山旧路线');
  await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeDisabled();
});

test('draft overwrite, re-save, explicit update and plan deletion keep destination and plan identities',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify({
      tripId:'working-trip',tripName:'梅里雪山之旅',stops:[{placeId:'meili',dayId:'day-1',role:'visit'}],days:[{id:'day-1'}],activeDayId:'day-1'}));
  });
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const click=(name:string)=>button(name).click({timeout:7000});
  const entry=page.getByRole('button',{name:/我的行程/});
  const plan=async()=>plannerData(page,'travelmap-trips-v1').then(raw=>JSON.parse(raw!).plans.filter((p:any)=>p.sourceFavoriteId));
  const drafts=async()=>plannerData(page,'travelmap-route-library-v1').then(raw=>JSON.parse(raw!).favorites);
  await page.goto('/');await entry.click();
  await click('保存草稿');await expect(button('已保存')).toBeDisabled();
  const first=(await drafts())[0];
  await page.screenshot({path:test.info().outputPath('journey.png')});
  await click('草稿');await click('加入旅行计划');
  const id=(await plan())[0].trip.tripId;
  await click('草稿');await click('继续编辑');
  await click('新增旅行日');await click('保存修改');
  expect(await drafts()).toHaveLength(1);expect((await drafts())[0].id).toBe(first.id);
  await click('草稿');
  await page.screenshot({path:test.info().outputPath('draft.png')});
  await click('更新旅行计划');await click('取消');
  expect((await plan())[0].trip.days).toHaveLength(1);
  await click('更新旅行计划');await click('确认更新计划');
  expect((await plan())[0].trip.days).toHaveLength(2);
  await click('草稿');await click('更多草稿操作');await click('删除草稿');await click('确认删除草稿');
  expect(await drafts()).toHaveLength(0);
  await page.reload();await entry.click();await click('保存草稿');
  await click('草稿');await click('查看旅行计划');
  await expect(page.locator('.favorite-route-card[data-target=true]')).toHaveCount(1);
  expect(await plan()).toHaveLength(1);expect((await plan())[0].trip.tripId).toBe(id);
  await click('更多计划操作');await click('删除计划');await click('取消');
  expect(await plan()).toHaveLength(1);
  await click('更多计划操作');await click('删除计划');await click('确认删除计划');
  expect(await plan()).toHaveLength(0);expect(await drafts()).toHaveLength(1);
  await click('草稿');await click('加入旅行计划');expect(await plan()).toHaveLength(1);
  await entry.click();await click('更多行程操作');await click('另存为新草稿');
  await page.getByLabel('新草稿名称').fill('另一条路线');await click('确认另存为');
  expect(await drafts()).toHaveLength(2);
  await click('草稿');await expect(page.locator('[data-draft-id]')).toHaveCount(2);
  await expect(button('加入旅行计划')).toHaveCount(1);
  await expect(button('查看旅行计划')).toHaveCount(1);
  expect(errors).toEqual([]);
});
