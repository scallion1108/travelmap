import {test,expect} from './fixtures';

test('long route names and primary actions fit both panels at narrow widths',async({page})=>{
  await page.goto('/');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await click('第 1 天添加梅里雪山');
  await click('第 1 天 · 1 站');
  const name='川滇藏自驾 · 丽江古城、虎跳峡与梅里雪山 · YunnanRoadTrip2027';
  await page.getByLabel('旅行名称',{exact:true}).fill(name);
  await click('保存草稿');await click('前往草稿');await click('加入旅行计划');
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:850});
    const sizes=[];
    for(const tab of ['草稿','计划']){
      await click(tab);
      const card=page.locator('.favorite-route-card');
      await expect(card.locator('h3')).toHaveText(name);
      await expect(card.locator('.to-memory')).toHaveCSS('height','40px');
      sizes.push(await card.evaluate(el=>{
        const title=getComputedStyle(el.querySelector('h3')!);
        return [title.fontFamily,title.fontWeight,title.fontSize,title.lineHeight];
      }));
      for(const selector of ['.favorite-route-open','.route-facts','.plan-actions','.to-memory']){
        const item=card.locator(selector).first();
        await expect(item).toBeVisible();
        expect(await item.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      }
      await card.screenshot({path:test.info().outputPath(tab+width+'.png'),animations:'disabled'});
    }
    expect(sizes[0]).toEqual(sizes[1]);
  }
});
