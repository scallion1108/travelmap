import {readFileSync} from 'node:fs';
import {test,expect,type Page} from './fixtures';

const jpg=(name:string)=>'tests/fixtures/memories/'+name+'.jpg';
const open=(page:Page)=>page.getByRole('button',{name:'地图总览',exact:true}).click();
async function album(page:Page,name:string){
  await page.getByRole('button',{name:'新建相册',exact:true}).click();
  await page.getByLabel('相册名称').fill(name);
  await page.getByRole('button',{name:'保存相册'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
test.beforeEach(async({page})=>{
  await page.setViewportSize({width:1240,height:800});
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
  await page.goto('/memories');
  await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
});
test('clicking the selected album again eases to all photos on the same map',async({page})=>{
  const files=page.getByTestId('memory-files');
  await files.setInputFiles(jpg('forest'));
  await expect(page.locator('.memory-feedback')).toContainText('导入 1 张');
  await album(page,'湖畔');
  await files.setInputFiles(jpg('lake'));
  await expect(page.locator('.memory-feedback')).toContainText('导入 1 张，重复 0 张');
  const row=page.locator('.memory-album-list button').first();
  const pins=page.locator('.memory-pin');
  await expect(row).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'筛选照片'}).click();
  await page.getByLabel('仅显示此相册').check();
  await page.getByLabel('照片日期').fill('2026-10-01');
  await page.getByRole('button',{name:'完成',exact:true}).click();
  await expect(pins).toHaveCount(1);
  await expect(pins).toHaveAttribute('aria-label','lake');
  await expect(pins).toBeInViewport();
  const canvas=page.locator('.memory-map-canvas canvas.maplibregl-canvas');
  await canvas.evaluate(el=>{
    const samples:number[]=[];
    const stage=el.closest('.memory-stage')!;
    const sample=()=>{
      const pin=stage.querySelector('.memory-pin[aria-label="lake"]');
      samples.push(pin?.getBoundingClientRect().x??-1);
      if(stage.querySelectorAll('.memory-pin').length<2&&samples.length<250)requestAnimationFrame(sample);
      else el.setAttribute('data-positions',JSON.stringify(samples));
    };
    sample();
  });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.journey-heading h2')).toHaveText('地图总览');
  await expect(page.getByLabel('照片日期')).toHaveValue('');
  await expect(page.locator('.album-overview-entry')).toHaveAttribute('aria-current','page');
  await expect(pins).toHaveCount(2);
  await expect(page.locator('.memory-pin.dimmed,.memory-pin.focused')).toHaveCount(0);
  for(const pin of await pins.all())await expect(pin).toBeInViewport();
  await expect(canvas).toHaveAttribute('data-positions',/.+/);
  const xs:number[]=JSON.parse((await canvas.getAttribute('data-positions'))!);
  expect(xs).not.toContain(-1);
  expect(new Set(xs.map(Math.round)).size).toBeGreaterThan(3);
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed','true');
  await expect(pins).toHaveCount(1);
  await expect(page.locator('.journey-heading h2')).toHaveText('湖畔');
});

test('overview spans albums and loose photos, preserves filters and opens each stacked photo',async({page},info)=>{
  const files=page.getByTestId('memory-files');
  await album(page,'湖畔');
  await files.setInputFiles([jpg('lake'),jpg('no-gps')]);
  await expect(page.locator('.memory-feedback')).toContainText('导入 2 张');
  await album(page,'重访');
  await files.setInputFiles(jpg('lake'));
  await expect(page.locator('.memory-feedback')).toContainText('重复 1 张');
  await page.locator('.memory-sidebar').getByRole('button',{name:/全部旅行记忆/}).click();
  await files.setInputFiles([
    {name:'forest.jpg',mimeType:'image/jpeg',buffer:readFileSync(jpg('forest'))},
    {name:'copy.jpg',mimeType:'image/jpeg',buffer:Buffer.concat([readFileSync(jpg('lake')),Buffer.from([1])])}
  ]);
  await expect(page.locator('.memory-feedback')).toContainText('导入 2 张，重复 0 张');
  await page.locator('.memory-album-list').getByRole('button',{name:/湖畔/}).click();
  await page.getByRole('button',{name:'筛选照片'}).click();
  await page.getByLabel('位置筛选').selectOption('unlocated');
  await page.getByRole('button',{name:'相册',exact:true}).click();
  await page.screenshot({path:info.outputPath('albums.png')});
  await open(page);
  const overview=page.getByRole('dialog',{name:'地图总览'});
  await expect(overview).toContainText('已定位 3 张');
  const pins=overview.locator('.memory-pin');
  await expect(pins).toHaveCount(2);
  await expect(overview.locator('.pin-count')).toHaveText('2');
  for(const pin of await pins.all())await expect(pin).toBeInViewport({ratio:1});
  await page.screenshot({path:info.outputPath('overview.png')});
  await overview.locator('.memory-pin.stacked').click();
  await expect(overview.locator('.cluster-photo')).toHaveCount(2);
  await overview.locator('.cluster-photo').getByText('copy').click();
  const gallery=page.getByRole('dialog',{name:'照片大图'});
  await expect(gallery.locator('h2')).toHaveText('copy');
  await page.keyboard.press('Escape');
  await expect(gallery).toHaveCount(0);
  await expect(overview).toBeVisible();
  await overview.getByRole('button',{name:'forest'}).click();
  await expect(gallery.locator('h2')).toHaveText('forest');
  await page.keyboard.press('Escape');
  await overview.getByLabel('总览相册').selectOption({label:'湖畔'});
  await expect(pins).toHaveCount(1);
  await expect(pins).toHaveAttribute('aria-label','lake');
  await overview.getByRole('button',{name:'查看全貌'}).click();
  await page.keyboard.press('Escape');
  await expect(overview).toHaveCount(0);
  await expect(page.locator('.journey-heading h2')).toHaveText('湖畔');
  await expect(page.getByLabel('位置筛选')).toHaveValue('unlocated');
  await expect(page.locator('.memory-album-grid')).toBeVisible();
});

test('empty and pending states link to manual placement and reflect saved coordinates',async({page})=>{
  await open(page);
  const overview=page.getByRole('dialog',{name:'地图总览'});
  await expect(overview.locator('.overview-empty')).toContainText('导入照片');
  await overview.getByRole('button',{name:'关闭地图总览'}).click();
  await page.getByTestId('memory-files').setInputFiles(jpg('no-gps'));
  await expect(page.locator('.memory-feedback')).toContainText('导入 1 张');
  await open(page);
  await expect(overview.locator('.memory-pin')).toHaveCount(0);
  await overview.getByRole('button',{name:'去定位'}).click();
  await page.getByRole('button',{name:'no-gps 待定位'}).click();
  await page.getByRole('button',{name:'在地图上定位'}).click();
  await expect(page.locator('.memory-map')).toHaveAttribute('data-ready','true');
  await page.locator('.memory-map-canvas').click({position:{x:255,y:165}});
  const lng=await page.getByLabel('照片临时位置').getAttribute('data-longitude');
  await page.getByRole('button',{name:'确认位置'}).click();
  await open(page);
  const pin=overview.locator('.memory-pin');
  await expect(pin).toBeInViewport();
  await expect(pin).toHaveAttribute('data-longitude',lng!);
  await expect(overview).not.toContainText('待定位');
});

test('overview includes every page of the wall even with a date filter',async({page})=>{
  await page.getByRole('button',{name:'照片墙',exact:true}).click();
  const original=readFileSync(jpg('lake'));
  await page.getByTestId('memory-files').setInputFiles(Array.from({length:50},(_,i)=>({
    name:'burst'+i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.concat([original,Buffer.from([i])])
  })));
  await expect(page.locator('.memory-feedback')).toContainText('导入 50 张',{timeout:20000});
  await expect(page.locator('.memory-photo-card')).toHaveCount(48);
  await page.getByLabel('照片日期',{exact:true}).fill('2020-01-01');
  await expect(page.locator('.memory-photo-card')).toHaveCount(0);
  await open(page);
  const overview=page.getByRole('dialog',{name:'地图总览'});
  await overview.getByRole('button',{name:'50 张照片'}).click();
  await expect(overview.locator('.cluster-photo')).toHaveCount(50);
  await overview.locator('.cluster-photo').last().click();
  await expect(page.getByRole('dialog',{name:'照片大图'})).toBeVisible();
});
