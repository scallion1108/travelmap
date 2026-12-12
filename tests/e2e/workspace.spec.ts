import {test,expect} from './fixtures';
import {readFileSync} from 'node:fs';

test('timeline scroll, photo selection and wall filters survive round trips',async({page})=>{
  await page.setViewportSize({width:1120,height:770});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.goto('/memories');
  await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
  const data=readFileSync('tests/fixtures/memories/lake.jpg');
  await page.getByTestId('memory-files').setInputFiles(Array.from({length:18},(_,i)=>({
    name:'view'+i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.concat([data,Buffer.from([i])])
  })));
  await expect(page.locator('.memory-feedback')).toContainText('导入 18 张',{timeout:15000});
  const roundTrip=async()=>{
    await page.getByRole('link',{name:'旅行规划'}).click();
    await expect(page.getByTestId('map-canvas')).toBeVisible();
    await page.getByRole('link',{name:'旅行记忆'}).click();
    await expect(page.locator('.memory-workspace')).toBeVisible();
  };
  const track=page.locator('.timeline-track');
  await track.evaluate(el=>el.scrollLeft=el.scrollWidth);
  await expect.poll(()=>track.evaluate(el=>el.scrollLeft)).toBeGreaterThan(100);
  const offset=await track.evaluate(el=>el.scrollLeft);
  await roundTrip();
  await expect.poll(()=>track.evaluate(el=>el.scrollLeft)).toEqual(offset);
  await page.getByRole('button',{name:'照片墙',exact:true}).click();
  await page.getByLabel('位置筛选').selectOption('located');
  await page.getByLabel('照片日期').fill('2026-10-01');
  await page.locator('.memory-photo-open').first().click();
  const field=page.getByLabel('照片名称',{exact:true});
  await field.fill('暂未保存的标题');
  await roundTrip();
  await expect(field).toHaveValue('暂未保存的标题');
  await expect(page.getByLabel('位置筛选')).toHaveValue('located');
  await expect(page.getByLabel('照片日期')).toHaveValue('2026-10-01');
});

test('one canvas and two independent cameras survive rapid navigation',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.goto('/');
  const plan=page.getByRole('link',{name:'旅行规划'});
  const memories=page.getByRole('link',{name:'旅行记忆'});
  const map=page.getByTestId('map-canvas');
  const canvas=page.locator('.workspace-canvas canvas.maplibregl-canvas');
  await expect(page.getByRole('status')).toContainText('地图已就绪');
  const original=await canvas.elementHandle();
  const search=page.getByRole('textbox',{name:'搜索区域或景点'});
  await search.fill('四姑娘山');
  await search.press('Enter');
  await expect(page.getByRole('region',{name:'景点详情'})).toBeVisible();
  await expect(page.locator('.map-status')).toContainText('10.5');
  await memories.click();
  await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
  await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'新建相册',exact:true}).click();
  await page.getByLabel('相册名称').fill('湖光山色');
  await page.getByRole('button',{name:'保存相册'}).click();
  await page.getByTestId('memory-files').setInputFiles(['lake','forest','mountain'].map(n=>'tests/fixtures/memories/'+n+'.jpg'));
  await expect(page.locator('.memory-feedback')).toContainText('导入 3 张');
  await page.getByRole('button',{name:'关闭提示'}).click();
  const pin=page.locator('.memory-pin[aria-label="lake"]');
  await expect(pin).toBeInViewport();
  await page.getByRole('button',{name:'照片时间轴',exact:true}).click();
  await page.locator('.memory-map-canvas').click({position:{x:245,y:140}});
  await expect(page.locator('.map-selection-popup')).toHaveCount(0);
  const position=async()=>{const b=await pin.boundingBox();return b?[b.x,b.y]:[-999,-999];};
  const [x,y]=await position();
  await plan.click();
  await expect(map).toBeVisible();
  await expect(page.getByRole('region',{name:'景点详情'})).toBeVisible();
  await expect(page.locator('.memory-marker:visible')).toHaveCount(0);
  await expect(page.locator('.map-status')).toContainText('10.5');
  await page.getByRole('button',{name:'关闭景点详情'}).click();
  await map.click({position:{x:165,y:300}});
  await expect(page.getByRole('region',{name:'地图选点'})).toBeVisible();
  await memories.click();
  await expect(page.locator('.map-selection-popup')).toBeHidden();
  await expect(page.locator('.journey-heading h2')).toHaveText('湖光山色');
  await expect(page.getByRole('button',{name:'照片时间轴',exact:true})).toHaveAttribute('aria-expanded','false');
  await expect.poll(async()=>{const [ax,ay]=await position();return Math.hypot(ax-x,ay-y);}).toBeLessThan(3);
  await page.screenshot({path:info.outputPath('returned.png')});
  for(let i=0;i<3;i++){
    await plan.click();
    await expect(map).toBeVisible();
    await memories.click();
    await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
  }
  await expect.poll(async()=>{const [ax,ay]=await position();return Math.hypot(ax-x,ay-y);}).toBeLessThan(3);
  await page.goBack();
  await expect(map).toBeVisible();
  await expect(page.getByRole('region',{name:'地图选点'})).toBeVisible();
  await expect(canvas).toHaveCount(1);
  expect(await canvas.evaluate((el,first)=>el===first,original)).toBe(true);
  expect(errors).toEqual([]);
});
