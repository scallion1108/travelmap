(async () => {
  const send = message => chrome.runtime.sendMessage(message);
  const until = await send({type:'ready'});
  if (!until) return;
  const {readCards,readCalendar} = await import(chrome.runtime.getURL('parser.js'));
  const initial = new URL(location.href);
  const date = initial.searchParams.get('depdate');
  const quotes = new Map(), retried = new WeakSet();
  let previous = '', lastChange = Date.now(), bottomSince = 0;
  let takenOver = false, stopped = false, scroller;
  const started=Date.now();
  let triedResume=false, resumedAt=0;
  // An unfocused popup can still report document.hasFocus() at startup.
  // Only real interaction should interrupt automatic scrolling.
  const handOver = e => {
    if(!e.isTrusted || takenOver) return;
    takenOver=true;
    send({type:'interact'}).catch(()=>{});
  };
  const controls = ['pointerdown','wheel','keydown','touchstart'];
  for (const name of controls) window.addEventListener(name,handOver,{capture:true,passive:true});
  const badge = document.createElement('button');
  badge.style.cssText = 'position:fixed;bottom:22px;left:20px;z-index:2147483646;background:#146b59;color:white;border:0;border-radius:12px;padding:12px 16px;font:14px sans-serif;cursor:pointer';
  badge.title = '停止本次读取';
  badge.textContent = 'TravelMap · 等待航班显示   ×';
  badge.onclick = () => { stopped=true; };
  document.body.append(badge);

  function findScroller(card) {
    for(let el=card?.parentElement; el && el!==document.body; el=el.parentElement) {
      if(el.scrollHeight>el.clientHeight+2 && el.clientHeight>0 &&
         /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return document.scrollingElement;
  }

  function advance(card,missing) {
    if(takenOver || !card && !scroller) return false;
    if(card) scroller=findScroller(card);
    if(!scroller?.isConnected) return false;
    // Walk overlapping viewports, even when every card so far is complete.
    // New rows may only be created when the list reaches its lower edge.
    const remaining=scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop;
    if(remaining>2) {
      const top=scroller.scrollTop;
      scroller.scrollBy({top:Math.min(remaining,Math.ceil(scroller.clientHeight*0.78)),behavior:'instant'});
      return scroller.scrollTop>top;
    }
    // A slow placeholder may have left the viewport before its number loaded.
    const retry=missing.find(el=>!retried.has(el));
    if(!retry) return false;
    retried.add(retry);
    retry.scrollIntoView({block:'center',behavior:'instant'});
    return true;
  }

  try {
    while(!stopped && Date.now()<until) {
      const current = new URL(location.href);
      if(current.pathname!==initial.pathname || current.searchParams.get('depdate')!==date) break;
      const text = document.body.innerText;
      const blocked = /whaleguard\s+blockId|访问被拒绝|访问受限/i.test(text);
      if(blocked || /请完成安全验证|请拖动滑块|访问过于频繁|请先登录/.test(text)){
        await send({type:'flights',status:blocked?'blocked':'verification'});
        break;
      }
      let first;
      const missing=[];
      const visible=readCards(document.body,(el,incomplete)=>{
        first??=el;
        if(incomplete) missing.push(el);
      });
      for(const row of visible) quotes.set(row.number+row.depart,row);
      const rows=[...quotes.values()];
      const calendar=readCalendar(text,date);
      const status=rows.length?'ok':/[¥￥]\s*\d+\s*起/.test(text)?'unparsed':'empty';
      const key=status+JSON.stringify([rows,calendar]);
      if(previous!==key) {
        previous=key;
        lastChange=Date.now();
        if(!await send({type:'flights',status,rows,calendar})) return;
        badge.textContent = rows.length ? 'TravelMap · 已同步 '+rows.length+' 条报价   ×' : 'TravelMap · 等待航班显示   ×';
      }
      // Some lists mount an empty spacer before any priced card exists.
      // Anchor the first scroll inside that list, never on a calendar fare.
      if(!first && !scroller && !rows.length) {
        const list=Array.from(document.querySelectorAll('[class*="flight-list"],[class*="flight-item"],[class*="flight-box"]'))
          .find(el=>el.getClientRects().length && (el.scrollHeight>el.clientHeight+2 || el.getBoundingClientRect().bottom>innerHeight));
        first=list?.firstElementChild??list;
      }
      const moving=advance(first,missing);
      const now=Date.now();
      if(moving) bottomSince=0;
      else if(!bottomSince) bottomSince=now;
      const loading=/加载中|正在(?:为您)?(?:查询|加载|搜索)|正在获取航班|更多航班加载/.test(text)
        || !!document.querySelector('[aria-busy="true"]')?.getClientRects().length;
      const settled=now-Math.max(lastChange,bottomSince);
      if(!triedResume && !takenOver && now-started>3200 && now+6000<until &&
          (!rows.length || missing.length && now-lastChange>2000)) {
        triedResume=true;
        if(await send({type:'resume'})){
          resumedAt=Date.now();
          bottomSince=0;
          if(scroller?.isConnected)scroller.scrollTo({top:0,behavior:'instant'});
        }
      }
      if(resumedAt && !takenOver && rows.length && !missing.length && !loading &&
          !moving && now-resumedAt>900 && settled>600) {
        await send({type:'restore'});
        resumedAt=0;
      }
      const end=/没有更多(?:航班|了)|已显示全部航班/.test(text);
      if(rows.length && !moving && !loading && settled>(missing.length?7000:end?1600:4200)) break;
      if(!await send({type:'wait',scrolling:moving || !rows.length})) return;
    }
    await send({type:'done'});
  } finally {
    for(const name of controls) window.removeEventListener(name,handOver,true);
    badge.remove();
  }
})().catch(()=>chrome.runtime.sendMessage({type:'flights',status:'reader-error'}).catch(()=>{}));
