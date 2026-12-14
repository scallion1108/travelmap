import {test,expect} from './fixtures';
import {chromium} from '@playwright/test';
import {resolve} from 'node:path';

test('Ctrip extension reads only initiated queries, sorts, saves and isolates dates',async({baseURL})=>{
  test.setTimeout(90000);
  const dir=resolve('extensions/flight-reader');
  const browser=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir],viewport:{width:1330,height:850}});
  try{
    const page=browser.pages()[0];
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await browser.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.hostname==='flights.ctrip.com')return r.fulfill({contentType:'text/html; charset=utf-8',
        body:url.searchParams.get('depdate')==='2031-03-04'?'whaleguard blockId: example':
          '<main><div>02-28周五 ¥510</div><div>03-01周六 ¥500</div><div>03-02周日 ¥390低</div><div>东航 MU1234<br>07:30 虹桥机场T2<br>10:50 三义机场 <div>接送机最高60元满减券</div><strong>¥1,200</strong>起</div><div>9C5678<br>23:55 02:30 +1天 <span>￥580</span></div><div>CA1000 中转 12:00 20:30 ¥200</div></main>'});
      if(url.protocol==='chrome-extension:' || url.origin===baseURL && !url.pathname.startsWith('/api/'))return r.continue();
      return r.abort();
    });
    await page.goto(baseURL!);
    const open=async()=>{
      await page.getByRole('button',{name:/我的行程/}).click();
      await page.getByRole('button',{name:'机票比价',exact:true}).click();
      await expect(page.getByText(/助手已连接/)).toBeVisible();
    };
    await open();
    await expect(page.getByRole('button',{name:'查机票'})).toHaveCSS('color','rgb(255, 255, 255)');
    const destination=page.getByRole('combobox',{name:'到达城市'});
    await destination.fill('上海');
    await page.getByRole('option',{name:/上海 · 全部机场/}).click();
    await expect(page.locator('.flight-go')).toBeDisabled();
    await destination.fill('ljg');
    await page.getByRole('option',{name:/丽江三义/}).click();
    await page.getByLabel('乘机日期').fill('2031-03-01');
    const [tab]=await Promise.all([browser.waitForEvent('page',{timeout:8000}),
      page.getByRole('button',{name:'查机票'}).click()]);
    await expect(tab).toHaveURL(/oneway-sha-ljg\?depdate=2031-03-01/);
    const cards=page.locator('.flight-results article');
    await expect(cards).toHaveCount(2,{timeout:9000});
    await expect(cards.first()).toContainText('9C5678');
    const worker=browser.serviceWorkers()[0];
    const active=()=>worker.evaluate(async()=> (await (globalThis as any).chrome.tabs.query({active:true,lastFocusedWindow:true}))[0].id);
    const owner=await worker.evaluate(async()=>Object.values(await (globalThis as any).chrome.storage.session.get(null))[0] as {tab:number});
    expect(await active()).toEqual(owner.tab);
    await expect(page).toHaveURL(baseURL+'/');
    await page.getByLabel('航班排序').selectOption('time');
    await expect(cards.first()).toContainText('MU1234');
    await page.getByLabel('加入备选 MU1234').click();
    await page.getByLabel('加入行程 MU1234',{exact:true}).click();
    await expect(page.getByLabel('已加入行程 MU1234')).toBeDisabled();
    await page.locator('.flight-dialog').screenshot({path:test.info().outputPath('flights.png')});
    await tab.locator('strong').evaluate(e=>e.textContent='¥980');
    await expect(cards.first()).toContainText('¥980');
    await expect.poll(()=>tab.isClosed(),{timeout:9000}).toBe(true);
    expect(await active()).toEqual(owner.tab);
    await page.locator('.flight-filters>button').click();
    await page.getByLabel('航空公司').selectOption('9C');
    await expect(cards).toHaveCount(1);
    await page.getByLabel('最高票价').fill('500');
    await expect(cards).toHaveCount(0);
    await page.locator('.flight-filters').getByText('重置').click();
    await expect(cards).toHaveCount(2);
    await page.getByRole('button',{name:'往返',exact:true}).click();
    await page.locator('.flight-legs button').last().click();
    await expect(page.getByLabel('出发城市',{exact:true})).toHaveValue(/丽江/);
    await page.getByRole('button',{name:'异地往返'}).click();
    await page.locator('.flight-legs button').last().click();
    await page.getByLabel('出发城市',{exact:true}).fill('天府');
    await page.getByRole('option',{name:/成都天府/}).click();
    await expect(page.locator('.flight-go')).toHaveAttribute('data-flight-query',/ctu-sha/);
    await page.getByRole('button',{name:'单程',exact:true}).click();
    await expect(cards).toHaveCount(2);
    await page.getByText('同步行程日期').click();
    await page.getByText('确认调整').click();
    const cheap=page.getByRole('button',{name:'2031-03-02 ¥390'});
    await expect(cheap).toHaveAttribute('data-low','true');
    const [another]=await Promise.all([browser.waitForEvent('page'),cheap.click()]);
    await expect(another).toHaveURL(/2031-03-02/);
    await page.getByLabel('乘机日期').fill('2031-03-03');
    await expect.poll(()=>another.isClosed()).toBe(true);
    await expect(cards).toHaveCount(0);
    await page.getByLabel('乘机日期').fill('2031-03-04');
    await page.locator('.flight-go').click();
    await expect(page.locator('.flight-dialog [role=status]')).toContainText('携程限制了本次访问');
    await expect(page.locator('.flight-go')).toBeEnabled();
    await page.reload(); await open();
    await page.getByText(/行程备选/).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('2031-03-01');
    await expect(cards.first()).toContainText('¥1200');
    await page.getByLabel('移除备选 MU1234').click();
    await expect(cards).toHaveCount(0);
    await page.getByLabel('关闭机票比价').click();
    await expect(page.locator('.trip-flight')).toContainText('MU1234');
    await expect(page.locator('.trip-flight')).toContainText('¥1200');
    await expect(page.getByLabel('出发日期',{exact:true})).toHaveValue('2031-03-01');
    await expect(page.locator('.trip-flight')).toContainText('第 1 天');
    await page.getByLabel('新增旅行日').click();
    await expect(page.locator('.trip-flight')).toHaveCount(0);
    await page.getByRole('combobox',{name:'当前旅行日'}).selectOption('overview');
    await page.getByLabel('移除航班 MU1234').click();
    await expect(page.locator('.trip-flight')).toHaveCount(0);
    expect(errors).toEqual([]);
  }finally{await browser.close();}
});

test('without extension, paste remains available',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
  await page.getByRole('button',{name:'机票比价',exact:true}).click();
  await expect(page.locator('.flight-go')).toBeDisabled();
  await expect(page.locator('.flight-form a')).toHaveCount(0);
  await page.getByText('粘贴航班信息',{exact:true}).click();
  await page.getByLabel('航班信息',{exact:true}).fill('CA2222 07:30 10:30 ¥620');
  await page.getByText('识别报价',{exact:true}).click();
  await expect(page.locator('.flight-results')).toContainText('¥620');
  await page.keyboard.press('Escape');
  await expect(page.locator('.flight-dialog')).toHaveCount(0);
});
