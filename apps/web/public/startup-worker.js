// Only handle repeat navigation when the origin is waking up. No app data or pages are cached.
const waitingPage = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TravelMap · 正在连接</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;background:#f5f9f7;color:#23443c;font:14px system-ui,sans-serif}
strong{font-size:24px;letter-spacing:-1px}span{color:#137260}
button{border:0;border-radius:10px;background:#156e5d;color:white;padding:10px 24px;font:inherit;cursor:pointer}
</style></head>
<body><strong>Travel<span>Map</span></strong>
<p role="status">正在连接旅行地图，稍后会自动重试。</p>
<button type="button">立即重试</button>
<script>
  const statusText=document.querySelector('p');
  const button=document.querySelector('button');
  const delays=[3,5,8,12,15,20];
  let timer;
  async function retry(){
    clearTimeout(timer);
    button.disabled=true;
    try{
      const result=await fetch('/healthz',{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(result.ok&&(await result.text()).trim()==='ok'){
        const page=await fetch(location.pathname,{
          cache:'no-store',headers:{Accept:'text/html'},signal:AbortSignal.timeout(8000)
        });
        if(page.ok&&(await page.text()).includes('application-version')){
          location.reload();
          return;
        }
      }
    }catch{}
    button.disabled=false;
    schedule();
  }
  function schedule(){
    if(!delays.length){
      statusText.textContent='暂时无法连接，请稍后重试。';
      return;
    }
    timer=setTimeout(retry,delays.shift()*1000);
  }
  button.onclick=retry;
  schedule();
</script></body></html>`;

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET'||request.mode!=='navigate')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||!['/','/memories','/memories/'].includes(url.pathname))return;
  event.respondWith((async()=>{
    try{
      const response=await fetch(request);
      if(![502,503,504].includes(response.status))return response;
    }catch{}
    return new Response(waitingPage,{headers:{
      'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'
    }});
  })());
});
