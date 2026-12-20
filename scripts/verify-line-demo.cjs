const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1360,height:848},reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 for (const url of [pathToFileURL('apps/web/line-demo.html').href,'http://127.0.0.1:5173/line-demo.html']){
 await page.goto(url,{waitUntil:'load',timeout:8000});
 console.log(await page.title(),url,errors);
 const pins=page.locator('.memory-pin');
 await pins.first().waitFor({timeout:3000});
 assert.equal(await pins.count(),6);
 assert.deepEqual(await pins.first().evaluate(el=>[el.offsetWidth,el.offsetHeight]),[58,54]);
 await page.locator('.pin-frame img').evaluateAll(imgs=>Promise.all(imgs.map(img=>img.decode())));
 const same=page.getByRole('checkbox',{name:'同日连线'}),cross=page.getByRole('checkbox',{name:'跨日连线'});
 async function configure(s,c){
  await page.getByRole('button',{name:'编辑相册'}).click();
  await same.setChecked(s);await cross.setChecked(c);
  await page.getByRole('button',{name:'保存相册'}).click();
  await page.waitForFunction(([same,cross])=>['same','cross'].every((id,i)=>document.querySelector('.leg.'+id).classList.contains('off')!==[same,cross][i]),[s,c]);
 }
 for(const [s,c] of [[true,true],[true,false],[false,true],[false,false]]){
  await configure(s,c);
  assert.deepEqual(await page.locator('.memory-day-label time').allTextContents(),['10/01','10/02','10/03']);
  const result=await page.evaluate(()=>[...document.querySelectorAll('.leg')].filter(el=>getComputedStyle(el).opacity==='1').map(el=>el.dataset.from+'-'+el.dataset.to));
  assert.deepEqual(result,['大理古城-洱海','洱海-沙溪古镇','沙溪古镇-丽江古城','丽江古城-虎跳峡','虎跳峡-香格里拉'].filter((_,i)=>i%2?c:s));
  console.log(await page.locator('#status').textContent());
  if(s&&c)await page.screenshot({path:'docs/line-demo.png'});
 }
 await page.getByRole('button',{name:'查看洱海照片'}).click();
 await page.locator('dialog img').evaluate(img=>img.decode());
 await page.keyboard.press('Escape');
 await configure(true,true);
 await page.setViewportSize({width:1024,height:680});await page.screenshot({path:'test-results/lines-small.png'});
 await page.setViewportSize({width:1360,height:848});
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1})
