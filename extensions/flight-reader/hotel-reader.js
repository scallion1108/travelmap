(async()=>{
  const send=m=>chrome.runtime.sendMessage(m);
  const job=await send({type:'hotel-ready'});
  if(!job)return;
  const {matchingQuote,selectedPrice,hotelContext,keywordSearch}=await import(chrome.runtime.getURL('hotel-price.js'));
  const host=document.createElement('div');
  host.style.cssText='position:fixed;right:18px;bottom:22px;z-index:2147483646';
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML='<style>main{width:296px;font:14px/1.55 system-ui;color:#18372f;background:white;border-radius:16px;box-shadow:0 6px 30px #153b2538;padding:16px;border:1px solid #d8e8e2}button{cursor:pointer;font:inherit;color:white;background:#146b59;padding:6px 12px;border:0;border-radius:8px;margin:7px 6px 0 0}#close{float:right;color:#41635b;background:white;margin:0;padding:0 5px}p{font-size:13px;margin:6px 0 0;color:#47635c}b{display:block;overflow-wrap:anywhere;color:#105344}</style><main><button id="close" aria-label="关闭酒店助手">×</button><strong>TravelMap · 导入房价</strong><b></b><span></span><p></p><div hidden><button>每间每晚</button><button>整段总价</button></div></main>';
  const status=root.querySelector('p'),actions=root.querySelector('div');
  root.querySelector('b').textContent=job.name;
  root.querySelector('span').textContent=job.checkin+' 至 '+job.checkout+' · '+job.rooms+' 间';
  let price,autoMessage='',stopped=false,interacted=false;
  const prompt='正在自动匹配酒店和价格，成功后返回 TravelMap。';
  const takeOver=e=>{if(e.isTrusted)interacted=true;};
  const controls=['pointerdown','keydown','wheel','touchstart'];
  for(const event of controls)window.addEventListener(event,takeOver,true);
  status.textContent=prompt;
  document.body.append(host);
  function selection(){
    price=selectedPrice(window.getSelection()?.toString()||'');
    actions.hidden=!price;
    status.textContent=price?'确认 ¥'+price+' 的计价方式':autoMessage||prompt;
  }
  function stop(){
    stopped=true;
    clearInterval(timer);
    for(const event of controls)window.removeEventListener(event,takeOver,true);
    document.removeEventListener('selectionchange',selection);
    host.remove();
  }
  root.querySelector('#close').onclick=stop;
  document.addEventListener('selectionchange',selection);
  async function submit(quote,manual){
    if(stopped)return;
    const ok=await send({type:'hotel-quote',id:job.id,...quote,manual,interacted}).catch(()=>false);
    autoMessage=ok?'已带回 '+(quote.basis==='night'?'每间每晚':'整段总价')+' ¥'+quote.value+'，请在 TravelMap 保存住宿。':'查价已结束，请在 TravelMap 重新发起。';
    status.textContent=autoMessage;
    actions.hidden=true;
    if(manual||!ok)stop();
    else setTimeout(stop,3000);
  }
  actions.onmousedown=e=>e.preventDefault();
  actions.querySelectorAll('button').forEach((btn,i)=>{
    btn.onclick=e=>{if(e.isTrusted&&price)void submit({value:price,basis:i?'total':'night'},true);};
  });
  let last='',attempts=0,busy=false;
  const timer=setInterval(async()=>{
    if(stopped||Date.now()>=job.until)return stop();
    if(busy||price||autoMessage||attempts>=40)return;
    busy=true;
    try{
      attempts++;
      const body=document.body;
      if(/请完成安全验证|请拖动滑块|访问受限|请先登录后查询/.test(body.innerText)){
        status.textContent='请先在携程完成登录或验证。';
        if(attempts===1)await send({type:'hotel-status',id:job.id,status:'verify'});
        return;
      }
      const context=hotelContext(body,job);
      const quote=matchingQuote(body,job,context);
      const key=JSON.stringify(quote);
      if(quote&&last===key){await submit(quote,false);return;}
      last=key;
      if(!quote&&job.primary&&!interacted&&!job.searched&&attempts>=4&&context.valid&&location.pathname.startsWith('/hotels/list')){
        const search=keywordSearch(body,job);
        if(search){
          job.searched=true;
          if(!await send({type:'hotel-search',id:job.id}))return stop();
          status.textContent='正在按酒店全名搜索…';
          if(!interacted&&!stopped)await search();
        }
      }
      if(!quote&&(attempts===14||attempts===39)){
        const reason=!context.cityOK?'city':!context.dateOK?'dates':!context.roomsOK?'rooms':'unmatched';
        status.textContent=({city:'城市未匹配',dates:'日期未匹配',rooms:'间数未匹配',unmatched:'未找到唯一匹配的酒店报价'})[reason]+'，未自动导入。可选中房价数字带回。';
        if(!await send({type:'hotel-status',id:job.id,status:reason}))stop();
      }
    }catch{stop();}finally{busy=false;}
  },600);
})().catch(()=>{});
