import {plannerData} from './planner-data';
import {chromium,expect,test} from '@playwright/test';
import {resolve} from 'node:path';

test('hotel sidebar previews locations and imports only the matching Ctrip quote into the booking',async({baseURL})=>{
  test.setTimeout(70000);
  const dir=resolve('extensions/flight-reader');
  const browser=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,viewport:{width:1366,height:850},
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--enable-webgl','--ignore-gpu-blocklist']});
  try{
    const page=browser.pages()[0];
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    const hotels=['山间客栈','古城花园酒店'].map((name,i)=>({id:'amap-HOTEL10'+i,sourceId:'HOTEL10'+i,name,source:'amap',category:'hotel',
      address:'云南省丽江市古城区祥和路'+(22+i)+'号',updatedAt:'2026-12-10',coordinate:{longitude:100.24+i*.01,latitude:26.87,coordinateSystem:'WGS84'}}));
    await page.addInitScript(()=>{
      if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify({
        days:[{id:'day-1'},{id:'day-2'}],activeDayId:'day-1',tripId:'hotel-tour',startDate:'2031-03-01',stops:[],budget:{room:900}
      }));
    });
    await browser.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.hostname==='hotels.ctrip.com')return r.fulfill({contentType:'text/html; charset=utf-8',body:
        '<input value="丽江" placeholder="城市"><input type="date" value="2031-03-01"><input type="date" value="2031-03-03"><div class="room-count">2间房</div>'+
        '<article><h3>山间客栈</h3>每间每晚 ¥999</article><article><h3>古城花园酒店</h3><b>整段总价 ¥1,200.01</b></article><div>押金 ¥200</div>'});
      if(url.pathname==='/api/places/search')return r.fulfill({json:{places:hotels}});
      if(url.protocol==='chrome-extension:'||url.origin===baseURL&&!url.pathname.startsWith('/api/'))return r.continue();
      return r.abort();
    });
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    const drawer=page.getByRole('dialog',{name:'住宿安排'});
    const open=async()=>{await page.getByRole('button',{name:/我的行程/}).click();await click('住宿');};
    await page.goto(baseURL!);await open();
    await drawer.getByLabel('退房',{exact:true}).selectOption('2');
    await drawer.getByLabel('房间数').fill('2');
    await drawer.getByLabel('酒店名称').fill('丽江');await click('搜索');
    await expect(page.locator('.hotel-map-pin')).toHaveCount(2);
    await page.getByLabel('在地图上选择 山间客栈',{exact:true}).click({timeout:6000});
    await expect(drawer.locator('.journey-summary')).toHaveText('山间客栈');
    await drawer.locator('.hotel-results button').last().click();
    const pin=page.locator('.hotel-map-pin[aria-pressed=true]');
    await expect(pin).toHaveText('古城花园酒店');
    await expect.poll(async()=>pin.evaluate(el=>{
      const a=el.getBoundingClientRect(),b=el.closest('.workspace-canvas')!.getBoundingClientRect();
      return Math.abs(a.x+a.width/2-b.x-b.width/2);
    })).toBeLessThan(3);
    await expect(page.locator('.map-selection-popup')).toHaveCount(0);
    await expect(drawer.getByRole('button',{name:'携程查价'})).toHaveAttribute('data-hotel-query',/古城花园酒店/);
    await page.screenshot({path:test.info().outputPath('preview.png')});
    const [tab]=await Promise.all([browser.waitForEvent('page'),click('携程查价')]);
    await expect(tab).toHaveURL(/cityId=37.*checkin=2031-03-01.*checkout=2031-03-03.*crn=2/);
    await expect(drawer.getByLabel('整段总价（元）')).toHaveValue('1200.01',{timeout:8000});
    await expect(drawer.locator('footer')).toContainText('¥1,200.01');
    expect(await plannerData(page,'travelmap-phase2-v1').then(raw=>JSON.parse(raw!).stops)).toHaveLength(0);
    await page.bringToFront();
    await click('保存住宿');
    await expect(page.locator('.hotel-map-pin')).toHaveCount(0);
    await click('旅行预算');await expect(page.getByTestId('budget-total')).toHaveText('¥1,200.01');
    await page.reload();await open();
    await expect(drawer.getByLabel('整段总价（元）')).toHaveValue('1200.01');
    await drawer.getByLabel('房间数').fill('1');
    const [wrong]=await Promise.all([browser.waitForEvent('page'),click('携程查价')]);
    await wrong.waitForLoadState('domcontentloaded');
    await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('');
    await expect(drawer.getByText(/等待携程报价/)).toBeVisible();
    // A mismatching room count must not import a total automatically.
    await wrong.waitForTimeout(2000);
    await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('');
    await wrong.locator('article').first().evaluate(el=>{
      const text=el.lastChild!,range=document.createRange();
      range.setStart(text,text.textContent!.indexOf('¥'));
      range.setEnd(text,text.textContent!.length);
      window.getSelection()!.removeAllRanges();window.getSelection()!.addRange(range);
    });
    // The assistant is isolated in a closed shadow root. Click the visible
    // per-night action relative to its bottom-left edge.
    const overlay=wrong.locator('body > div').last();
    await expect.poll(async()=> (await overlay.boundingBox())?.height??0).toBeGreaterThan(140);
    const box=(await overlay.boundingBox())!;
    await wrong.mouse.click(box.x+56,box.y+box.height-32);
    await expect(drawer.getByLabel('每间每晚（元）')).toHaveValue('999');
    await drawer.getByLabel('每间每晚（元）').fill('150');
    await expect(drawer.getByText(/等待携程报价/)).toHaveCount(0);
    await click('粘贴报价');
    await drawer.getByLabel('携程房价').fill('每间每晚 ¥380');
    await click('带入每间每晚 ¥380');
    await expect(drawer.locator('footer')).toContainText('¥760');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    expect(errors).toEqual([]);
  }finally{await browser.close();}
});
