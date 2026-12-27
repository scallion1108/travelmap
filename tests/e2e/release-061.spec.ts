import {test,expect} from './fixtures';
import {resolve} from 'node:path';
import {unzipSync,strFromU8} from 'fflate';
import {readFileSync} from 'node:fs';

test.beforeEach(async({page})=>{
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({path:'tests/fixtures/memories/tile.png',contentType:'image/png'}));
});

test('continue frames a single stop and separates browser and draft status',async({page})=>{
  await page.goto('/');
  await expect(page.locator('.map-status')).toContainText('地图已就绪',{timeout:25000});
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await click('第 1 天添加梅里雪山');
  const entry=page.locator('.journey-entry');
  await expect(entry).toContainText('未存为草稿');
  await expect(page.locator('.phase-label')).toContainText('已保存到此浏览器');
  await entry.click();
  await expect(page.locator('.map-status')).toContainText('缩放 12.0',{timeout:10000});
  await click('保存草稿');
  await expect(entry).not.toContainText('未存为草稿');
  await click('新增旅行日');
  await expect(entry).toContainText('草稿待更新');
});

test('album export and full ZIP restore use original files and preserve albums',async({page,browser},info)=>{
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await page.goto('/memories');
  await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
  for(const name of ['lake','forest']){
    await click('新建相册');
    await page.getByLabel('相册名称').fill(name);
    await click('保存相册');
    await page.getByTestId('memory-files').setInputFiles(resolve('tests/fixtures/memories/'+name+'.jpg'));
    await expect(page.locator('.memory-feedback')).toContainText('导入 1 张');
    await expect(page.getByRole('button',{name:new RegExp(name+'.*1 张')})).toBeVisible();
  }
  await click('记忆备份');
  const save=async(label:string)=>{
    const download=page.waitForEvent('download');
    await click(label);
    const path=info.outputPath(label+'.zip');
    await (await download).saveAs(path);
    return path;
  };
  const all=await save('下载完整备份');
  await page.getByLabel('备份范围').selectOption({label:'lake'});
  const one=await save('下载相册备份');
  const files=unzipSync(readFileSync(one));
  const single=JSON.parse(strFromU8(files['manifest.json']));
  expect(single.albums.map((a:{name:string})=>a.name)).toEqual(['lake']);
  expect(single.photos).toHaveLength(1);
  expect(Buffer.from(files['photos/'+single.photos[0].id])).toEqual(readFileSync('tests/fixtures/memories/lake.jpg'));
  const restored=await browser.newPage();
  try{
    await restored.goto(new URL('/memories',page.url()).href);
    await expect(restored.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
    restored.on('dialog',dialog=>dialog.accept());
    await restored.getByTestId('memory-restore').setInputFiles(all);
    await expect(restored.locator('.memory-feedback')).toContainText('备份已恢复');
    await expect(restored.getByRole('button',{name:/全部旅行记忆.*2 张照片.*2 本相册/})).toBeVisible();
  }finally{await restored.close();}
});

test('304 MB of originals round-trip through two ZIPs in reverse order',async({page,browser})=>{
  test.skip(process.env.TRAVELMAP_LARGE_BACKUP!=='1','Opt-in large browser storage test');
  test.setTimeout(180000);
  await page.goto('/memories');
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await expect(page.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
  await click('新建相册');
  await page.getByLabel('相册名称').fill('长途旅行');
  await click('保存相册');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const jpeg=readFileSync('tests/fixtures/memories/lake.jpg').toString('base64');
  await page.getByTestId('memory-files').evaluate((input:HTMLInputElement,source)=>{
    const bytes=Uint8Array.from(atob(source),c=>c.charCodeAt(0));
    const padding=new Blob([new Uint8Array(38*1024*1024)]);
    const batch=new DataTransfer();
    for(let i=0;i<8;i++)batch.items.add(new File([bytes,padding,String(i)],i+'.jpg',{type:'image/jpeg'}));
    input.files=batch.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },jpeg);
  await expect(page.locator('.memory-feedback')).toContainText('导入 8 张',{timeout:60000});
  await click('记忆备份');
  await click('下载完整备份');
  const volumes=page.locator('.backup-volumes button');
  await expect(volumes).toHaveCount(2,{timeout:15000});
  const paths:string[]=[];
  for(const button of await volumes.all()){
    const download=page.waitForEvent('download',{timeout:35000});
    await button.click();
    paths.push(await (await download).path());
  }
  const restored=await browser.newPage();
  try{
    await restored.goto(new URL('/memories',page.url()).href);
    await expect(restored.getByRole('button',{name:'导入照片',exact:true})).toBeEnabled();
    restored.on('dialog',dialog=>dialog.accept());
    await restored.getByTestId('memory-restore').setInputFiles(paths.reverse());
    await expect(restored.locator('.memory-feedback')).toContainText('备份已恢复',{timeout:60000});
    await expect(restored.getByRole('button',{name:/长途旅行.*8 张/})).toBeVisible();
  }finally{await restored.close();}
});
