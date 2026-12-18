import {test,expect,chromium} from '@playwright/test';
import {resolve} from 'node:path';

// One page replaces the previous cards after every scroll. Only the first
// batch exists at startup. The final response arrives after the old 4s cutoff.
for(const nested of [false,true]){
  test('Ctrip background '+(nested?'nested list':'document')+' collects late batches without switching focus',async({baseURL})=>{
    const dir=resolve('extensions/flight-reader');
    const browser=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
      args:['--disable-extensions-except='+dir,'--load-extension='+dir],viewport:{width:1330,height:850}});
    try{
      const page=browser.pages()[0];
      await browser.route('**/*',r=>{
        const url=new URL(r.request().url());
        if(url.hostname==='flights.ctrip.com')return r.fulfill({contentType:'text/html; charset=utf-8',body:
          '<main class="flight-list" style="'+(nested?'height:340px;overflow-y:auto':'')+'"><section></section><aside></aside></main>'+
          '<script>'+
          'const scroller='+(nested?'document.querySelector("main")':'window')+';'+
          'const list=document.querySelector("section"),status=document.querySelector("aside");'+
          'let batch=0;function paint(){list.innerHTML="<article>MU"+(1000+batch)+" 07:30 虹桥机场T2 10:50 三义机场 <span>已减¥30</span><div>景点玩乐95折立减券</div><strong>¥620起</strong></article><div>CA2222 中转 12:00 18:00 ¥200</div>";'+
          'list.style.height=((scroller===window?innerHeight:scroller.clientHeight)*(1.6+batch*0.7))+"px"}'+
          (nested?'list.style.height="450px";batch=-1;':'paint();')+
          'scroller.addEventListener("scroll",()=>{if(batch>=9)return;batch++;paint();if(batch===9){status.textContent="航班加载中";'+
          'setTimeout(()=>{status.innerHTML="<article>MU1000 07:30 虹桥机场T2 10:50 三义机场 ¥500起</article><article>9C8888 8:50 12:30 ¥600起</article>没有更多航班"},4600)}});'+
          '</script>'});
        if(url.protocol==='chrome-extension:' || url.origin===baseURL&&!url.pathname.startsWith('/api/'))return r.continue();
        return r.abort();
      });
      await page.goto(baseURL!);
      await page.getByRole('button',{name:/我的行程/}).click();
      await page.getByRole('button',{name:'机票比价',exact:true}).click();
      await expect(page.getByText(/助手已连接/)).toBeVisible();
      const start=Date.now();
      const [popup]=await Promise.all([browser.waitForEvent('page'),page.locator('.flight-go').click()]);
      const cards=page.locator('.flight-results article');
      await expect(cards.first()).toContainText('MU1000',{timeout:5000});
      const first=Date.now()-start;
      await expect(cards).toHaveCount(10,{timeout:8500});
      console.log('first/10 quotes (ms)',first,Date.now()-start);
      await expect(cards).toHaveCount(11,{timeout:9000});
      await expect(cards.first()).toContainText('¥500');
      await expect(cards.nth(1)).toContainText('9C8888');
      await expect.poll(()=>popup.isClosed(),{timeout:6000}).toBe(true);
      await expect(page.locator('.flight-go')).toBeEnabled();
      await expect(page).toHaveURL(baseURL+'/');
    }finally{await browser.close()}
  });
}
