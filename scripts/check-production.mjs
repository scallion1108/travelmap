import {chromium} from '@playwright/test';
const base=process.env.SMOKE_BASE_URL||'http://127.0.0.1:5174';
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  // Test production static/API wiring without spending the user's service quota.
  const health=await page.request.get(`${base}/healthz`);if(health.status()!==200||await health.text()!=='ok')throw new Error('Health check failed');
  const status=await page.request.get(`${base}/api/places/status`);if(status.status()!==200||typeof (await status.json()).configured!=='boolean')throw new Error('API status failed');
  await page.route('**/api/places/search**',route=>route.fulfill({status:503,json:{error:{code:'TEST',message:'部署测试不调用在线服务'}}}));
  await page.goto(base);
  await page.getByRole('textbox',{name:'搜索区域或景点'}).fill('大理古城');
  await page.getByRole('textbox',{name:'搜索区域或景点'}).press('Enter');
  const detail=page.getByRole('region',{name:'景点详情'});
  await detail.getByRole('heading',{name:'大理古城',exact:true}).waitFor();
  await page.waitForFunction(()=>{const image=document.querySelector('img.place-photo');return image?.complete&&image.naturalWidth>0;});
  await detail.getByRole('button',{name:'加入行程',exact:true}).click();
  await page.reload();await page.getByRole('button',{name:/我的行程/}).click();
  await page.locator('.itinerary-list .stop-title').filter({hasText:'大理古城'}).waitFor();
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('Production smoke passed: health, same-origin API, compiled UI, local photo, trip restore.');
}finally{await browser.close();}
