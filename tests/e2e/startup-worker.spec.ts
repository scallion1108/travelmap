import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';

test('return visits recover from a gateway outage and keep the link while auth and APIs bypass the worker',async({page})=>{
  let offline=false;
  const worker=readFileSync('apps/web/public/startup-worker.js');
  const server=createServer((req,res)=>{
    if(req.url==='/startup-worker.js'){
      res.writeHead(200,{'Content-Type':'text/javascript'});res.end(worker);return;
    }
    if(offline){res.writeHead(502,{'Content-Type':'text/plain'});res.end('Bad Gateway');return;}
    if(req.url==='/healthz'){res.end('ok');return;}
    res.writeHead(200,{'Content-Type':'text/html'});
    res.end('<meta name="application-version" content="test"><h1>Ready</h1>');
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const address=server.address();
    if(!address||typeof address==='string')throw Error('No test address');
    const origin='http://127.0.0.1:'+address.port;
    await page.goto(origin);
    await page.evaluate(async()=>{
      await navigator.serviceWorker.register('/startup-worker.js');
      await navigator.serviceWorker.ready;
    });
    offline=true;
    for(const path of ['/auth/reset','/api/places/status']){
      expect((await page.goto(origin+path))?.status()).toBe(502);
    }
    const target=origin+'/memories#sample';
    await page.goto(target);
    await expect(page.getByRole('button',{name:'立即重试'})).toBeVisible();
    offline=false;
    await expect(page.getByRole('heading',{name:'Ready'})).toBeVisible({timeout:10000});
    expect(page.url()).toBe(target);
  }finally{server.closeAllConnections();server.close();}
});
