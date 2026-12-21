import {createServer,request,type Server} from 'node:http';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,basename} from 'node:path';
import {beforeAll,afterAll,it,expect} from 'vitest';
import {AmapClient} from '../apps/api/src/amap';
import {createWebHandler} from '../apps/api/src/web-handler';

it('keeps the web release version consistent',async()=>{
  const [root,web,lock,html,notes]=await Promise.all(
    ['package.json','apps/web/package.json','package-lock.json','apps/web/index.html','docs/versions.md']
      .map(file=>readFile(resolve(file),'utf8'))
  );
  const {version}=JSON.parse(root);
  const {version:locked,packages}=JSON.parse(lock);
  for(const value of [JSON.parse(web).version,locked,packages[''].version,packages['apps/web'].version])
    expect(value).toBe(version);
  expect(html).toContain(`name="application-version" content="${version}"`);
  expect(notes.match(/^## (\d+\.\d+\.\d+)\s*$/m)?.[1]).toBe(version);
});

let folder:string,server:Server,port:number;
beforeAll(async()=>{
  folder=await mkdtemp(join(tmpdir(),'travelmap-web-test-'));
  const root=join(folder,'public');await mkdir(join(root,'assets'),{recursive:true});await mkdir(join(root,'images'));
  await writeFile(join(root,'index.html'),'<!doctype html><title>TravelMap</title>');
  await writeFile(join(root,'assets','app-12345678.js'),'console.log("app")');
  await writeFile(join(root,'images','place.jpg'),Buffer.from([255,216,255,217]));
  await writeFile(join(folder,'.env'),'PRIVATE_SENTINEL');
  server=createServer(createWebHandler(new AmapClient(()=>''),root));
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));port=(server.address() as {port:number}).port;
});
afterAll(async()=>{
  await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  if(dirname(resolve(folder))!==resolve(tmpdir())||!basename(folder).startsWith('travelmap-web-test-'))throw new Error('Unexpected test directory');
  await rm(folder,{recursive:true,force:true});
});
async function call(path:string,method='GET',headers:Record<string,string>={}){
  return new Promise<{status:number;headers:import('node:http').IncomingHttpHeaders;body:string}>((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,path,method,headers},res=>{
      const chunks:Buffer[]=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body:Buffer.concat(chunks).toString()}));
    });req.on('error',reject);req.end();
  });
}
it('serves the compiled shell, SPA routes and correctly typed assets with safe cache behavior',async()=>{
  expect(await call('/')).toMatchObject({status:200,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'}});
  expect(await call('/trips/example','GET',{accept:'text/html'})).toMatchObject({status:200,body:expect.stringContaining('TravelMap')});
  expect(await call('/assets/app-12345678.js')).toMatchObject({status:200,headers:{'content-type':'text/javascript; charset=utf-8','cache-control':'public, max-age=31536000, immutable'}});
  expect(await call('/images/place.jpg','HEAD')).toMatchObject({status:200,body:'',headers:{'content-type':'image/jpeg','content-length':'4'}});
});
it('keeps API errors as JSON and serves health without requiring an API key',async()=>{
  expect(await call('/healthz')).toMatchObject({status:200,body:'ok'});
  const status=await call('/api/places/status');expect(status.status).toBe(200);expect(JSON.parse(status.body)).toEqual({configured:false,provider:'amap'});
  expect(await call('/api/unknown','GET',{accept:'text/html'})).toMatchObject({status:404,headers:{'content-type':'application/json; charset=utf-8'}});
  expect(await call('/api/places/status','GET',{origin:'https://unrelated.example'})).toMatchObject({status:403});
});
it('rejects traversal, hidden files, missing assets and static mutations without exposing configuration',async()=>{
  for(const path of ['/.env','/../.env','/%2e%2e/.env','/%2eenv','/assets/../../.env','/images%5c..%5c.env','/.git/config','/images/missing.jpg','/api','/package.json']){
    const result=await call(path,'GET',{accept:'text/html'});expect(result.status,path).toBe(404);expect(result.body).not.toContain('PRIVATE_SENTINEL');
  }
  expect(await call('/%zz')).toMatchObject({status:400});
  expect(await call('/','POST')).toMatchObject({status:405});
});
