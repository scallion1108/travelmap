import {createReadStream} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import {resolve, relative, isAbsolute, extname, sep} from 'node:path';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {createApiHandler} from './handler.ts';
import type {AmapClient} from './amap.ts';

const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.geojson':'application/geo+json; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const inside=(root:string,target:string)=>{const path=relative(root,target);return !isAbsolute(path)&&path!=='..'&&!path.startsWith(`..${sep}`);};

/** Serve only the compiled website. Source files and server configuration are never a static root. */
export function createWebHandler(client:AmapClient,publicRoot:string){
  const api=createApiHandler(client),root=resolve(publicRoot);
  return async(req:IncomingMessage,res:ServerResponse)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    const send=(status:number,message:string)=>{res.statusCode=status;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/plain; charset=utf-8');res.end(req.method==='HEAD'?undefined:message);};
    try{
      let pathname:string;
      try{pathname=decodeURIComponent((req.url??'/').split('?')[0]);}catch{send(400,'Invalid URL');return;}
      if(!pathname.startsWith('/')||pathname.startsWith('//')||pathname.includes('\\')||pathname.includes('\0')||pathname.split('/').some(part=>part.startsWith('.'))){send(404,'Not found');return;}
      if(pathname.startsWith('/api/')){await api(req,res);return;}
      if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');send(405,'Method not allowed');return;}
      if(pathname==='/healthz'){send(200,'ok');return;}
      let target=resolve(root,pathname==='/'?'index.html':pathname.slice(1));
      if(!inside(root,target)){send(404,'Not found');return;}
      let info;
      try{info=await stat(target);}catch(error){
        if(!['ENOENT','ENOTDIR'].includes((error as NodeJS.ErrnoException).code??''))throw error;
        // Client-side routes receive the shell, missing assets/API endpoints stay 404.
        if(!extname(pathname)&&!/^\/(?:assets|images|data|api)(?:\/|$)/.test(pathname)&&req.headers.accept?.includes('text/html')){
          target=resolve(root,'index.html');info=await stat(target);
        }else{send(404,'Not found');return;}
      }
      if(!info.isFile()||!inside(await realpath(root),await realpath(target))){send(404,'Not found');return;}
      res.setHeader('Content-Type',mime[extname(target).toLowerCase()]??'application/octet-stream');
      res.setHeader('Content-Length',info.size);
      // Non-hashed photos and HTML revalidate on reload, allowing catalog updates.
      res.setHeader('Cache-Control',/^\/assets\/.+-[\w-]{8,}\.(js|css)$/.test(pathname)?'public, max-age=31536000, immutable':'no-cache');
      if(req.method==='HEAD'){res.end();return;}
      const stream=createReadStream(target);
      stream.on('error',()=>{if(res.headersSent)res.destroy();else{res.removeHeader('Content-Length');send(500,'File unavailable');}});
      res.on('close',()=>stream.destroy());stream.pipe(res);
    }catch{
      if(res.headersSent){res.destroy();return;}
      res.removeHeader('Content-Length');send(500,'Service unavailable');
    }
  };
}
