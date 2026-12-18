import {test,expect} from './fixtures';

test('place feedback travels to the visible favorites tab and dismisses without consuming clicks',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.goto('/');
  const search=page.getByRole('textbox',{name:'搜索区域或景点'});
  await search.fill('梅里雪山');
  await search.press('Enter');
  const save=page.getByRole('button',{name:'收藏景点',exact:true});
  const guide=page.locator('.save-guide');
  await save.click();
  await expect(guide).toContainText('收藏');
  await expect(guide).toHaveCSS('pointer-events','none');
  const travel=await guide.evaluate(el=>{
    const badge=el.querySelector('.save-guide-badge')!;
    const animation=badge.getAnimations()[0];
    const target=document.querySelector('[data-save-target=favorites]')!.getBoundingClientRect();
    const ring=el.querySelector('.save-guide-ring')!.getBoundingClientRect();
    return {frames:(animation?.effect as KeyframeEffect)?.getKeyframes().length,
      distance:Math.hypot(target.x+target.width/2-ring.x-ring.width/2,target.y+target.height/2-ring.y-ring.height/2)};
  });
  expect(travel.frames).toBeGreaterThan(10);
  expect(travel.distance).toBeLessThan(2);
  await expect(page.locator('.save-guide-note')).toHaveCSS('opacity','1');
  await page.screenshot({path:test.info().outputPath('arrival.png')});
  await page.getByRole('button',{name:'取消收藏',exact:true}).click();
  await expect(guide).toHaveCount(0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await save.click();
  await expect(guide).toHaveCount(1);
  expect(await guide.evaluate(el=>el.getAnimations({subtree:true}).length)).toBe(0);
  await expect(guide).toHaveCount(0,{timeout:4000});
});

test('no success animation when a favorite cannot be saved',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
  await page.getByLabel('旅行名称',{exact:true}).fill('本地测试');await page.getByLabel('旅行名称',{exact:true}).press('Enter');
  await page.evaluate(()=>{
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='travelmap-route-library-v1')throw new Error('quota');
      return save.call(this,key,value);
    };
  });
  await page.getByRole('button',{name:'保存草稿'}).click();
  await expect(page.getByRole('alert').filter({hasText:/空间不足/})).toBeVisible();
  await expect(page.locator('.save-guide')).toHaveCount(0);
});
