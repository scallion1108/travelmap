import {test,expect,chromium} from '@playwright/test';
import {resolve} from 'node:path';
import {hotelUrl} from '../../apps/web/src/services/hotels';

const job={city:37,cityName:'丽江',name:'古城花园酒店(南门店)',checkin:'2031-12-31',checkout:'2032-01-02',rooms:2};
function card(name:string,value:string){
  return '<article><div role="group" aria-label="Photo gallery for '+name+'"></div>'+
    '<div>'+name+'</div><div>会员价</div><span aria-label="Original price ¥3,000">¥3,000</span>'+
    '<div><span role="group" aria-label="Current price ¥'+value+'">¥'+value+'</span>起</div><button>查看详情</button></article>';
}
const result=card('古城花园酒店（南门店）','1,715');
const other=card('古城花园酒店（北门店）','99');
const header='<div><input placeholder="目的地" value="丽江" id="destinationInput">'+
  '<input id="checkInInput" value="12月31日(周三)"><input id="checkOutInput" value="1月2日(周五)">'+
  '<button>2间, 2成人, 0儿童</button><input id="destinationInput" placeholder="位置/品牌/酒店 (选填)">'+
  '<button id="search">搜索</button></div>';

test('hotel full-name lookup submits an ignored keyword once, returns the matching current price and focuses TravelMap',async({baseURL})=>{
  const dir=resolve('extensions/flight-reader');
  const browser=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  try{
    const page=browser.pages()[0];
    await browser.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===baseURL)return route.fulfill({contentType:'text/html;charset=utf-8',body:
        '<button id="ask">查价</button><p></p><script>const b=document.querySelector("#ask");b.dataset.hotelQuery=JSON.stringify('+JSON.stringify(job)+');'+
        'window.onmessage=e=>{if(e.data.type==="travelmap:hotel-price"&&e.data.id===b.dataset.hotelRequest)document.querySelector("p").innerText=JSON.stringify(e.data)}</script>'});
      if(url.hostname==='hotels.ctrip.com')return route.fulfill({contentType:'text/html;charset=utf-8',body:header+'<main>'+other+'</main>'+
        '<script>let typed="";document.querySelector("[placeholder*=品牌]").oninput=e=>typed=e.target.value;'+
        'document.querySelector("#search").onclick=()=>{if(typed!=='+JSON.stringify(job.name)+')return;document.querySelector("main").innerHTML='+JSON.stringify(result+other)+';}</script>'});
      return route.continue();
    });
    await page.goto(baseURL!);
    const worker=browser.serviceWorkers()[0]??await browser.waitForEvent('serviceworker');
    const active=()=>worker.evaluate(async()=> (await (globalThis as any).chrome.tabs.query({active:true,lastFocusedWindow:true}))[0].id);
    const owner=await active();
    const [tab]=await Promise.all([browser.waitForEvent('page'),page.locator('#ask').click()]);
    await expect(tab).toHaveURL(hotelUrl(job));
    await expect(page.locator('p')).toContainText('"value":1715',{timeout:10000});
    await expect(page.locator('p')).toContainText('"estimate":true');
    await expect(page.locator('p')).toContainText('"basis":"night"');
    await expect.poll(active).toBe(owner);
  }finally{await browser.close();}
});

test('rejects ambiguous branches, wrong dates, unrelated fares and room mismatches',async({page,baseURL})=>{
  await page.route('**/sample?*',r=>r.fulfill({body:'<main></main>',contentType:'text/html'}));
  await page.goto(baseURL+'/sample?checkin=2031-12-31&checkout=2032-01-02');
  await page.addScriptTag({type:'module',content:'import {matchingQuote} from "/@fs/'+resolve('extensions/flight-reader/hotel-price.js').replaceAll('\\','/')+'";window.matchQuote=matchingQuote;'});
  await page.waitForFunction(()=>typeof (window as any).matchQuote==='function');
  const values=await page.evaluate(({header,result,other,job})=>{
    const root=document.querySelector('main')!;
    return [header+result+other,header+result+result,header+other,
      header.replace('2间','1间')+result,header.replace('1月2日','1月3日')+result,
      header.replace('丽江','成都')+result,header+result.replace('Current price','Original price'),
      header+result.replace('会员价','已订完'),header+result.replace('¥1,715</span>','¥500</span>')].map(html=>{
      root.innerHTML=html;
      return (window as any).matchQuote(root,job)?.value??null;
    });
  },{header,result,other,job});
  expect(values).toEqual([1715,null,null,null,null,null,null,null,null]);
});
