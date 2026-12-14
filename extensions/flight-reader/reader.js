(async () => {
  const until = await chrome.runtime.sendMessage({type:'ready'});
  if (!until) return;
  const {readCards,readCalendar} = await import(chrome.runtime.getURL('parser.js'));
  const initial = new URL(location.href);
  let previous = '', timer, complete, lastScan = 0;
  const quotes=new Map(), seen=new WeakSet();
  let steps=0, takenOver=document.hasFocus();
  const handOver=()=>{takenOver=true;};
  window.addEventListener('focus',handOver);
  const observer = new MutationObserver(schedule);
  const badge = document.createElement('button');
  badge.style.cssText = 'position:fixed;bottom:22px;left:20px;z-index:2147483646;background:#146b59;color:white;border:0;border-radius:12px;padding:12px 16px;font:14px sans-serif;cursor:pointer';
  badge.title = '停止本次读取';
  badge.textContent = 'TravelMap · 等待航班显示   ×';
  badge.onclick = stop;
  document.body.append(badge);
  function stop() {
    window.removeEventListener('focus',handOver);
    observer.disconnect();
    clearTimeout(timer);
    clearTimeout(complete);
    badge.remove();
  }
  function schedule() {
    if (!timer) timer = setTimeout(scan, Math.max(750, lastScan+2000-Date.now()));
  }
  async function scan() {
    timer = undefined;
    lastScan = Date.now();
    const current = new URL(location.href);
    if (Date.now()>until || current.pathname!==initial.pathname ||
        current.searchParams.get('depdate')!==initial.searchParams.get('depdate')) return stop();
    let pending;
    const visible=readCards(document.body,el=>{if(!pending&&!seen.has(el))pending=el;});
    for(const row of visible)quotes.set(row.number+row.depart,row);
    const rows=[...quotes.values()];
    const text = document.body.innerText;
    const calendar=readCalendar(text,initial.searchParams.get('depdate'));
    const blocked = /whaleguard\s+blockId|访问被拒绝|访问受限/i.test(text);
    if (!rows.length && (blocked || /请完成安全验证|请拖动滑块|访问过于频繁|请先登录/.test(text))) {
      await chrome.runtime.sendMessage({type:'flights',status:blocked?'blocked':'verification'});
      return stop();
    }
    const status = rows.length?'ok':/[¥￥]\s*\d+\s*起/.test(text)?'unparsed':'empty';
    // Flight numbers below the fold are rendered lazily. Stop moving the
    // temporary result page as soon as the user interacts with its window.
    const advance=pending&&!takenOver&&steps<6&&Date.now()+3500<until;
    if(advance){
      seen.add(pending);steps++;
      clearTimeout(complete);
      pending.scrollIntoView({block:'center',behavior:'instant'});
      schedule();
    }
    const key = status+JSON.stringify([rows,calendar,!!advance]);
    if (previous === key) return;
    previous = key;
    clearTimeout(complete);
    const ok = await chrome.runtime.sendMessage({type:'flights',status,rows,calendar});
    if (!ok) return stop();
    if (rows.length&&!advance) complete = setTimeout(async ()=>{
      stop();
      await chrome.runtime.sendMessage({type:'done'});
    },4000);
    badge.textContent = rows.length ? 'TravelMap · 已同步 '+rows.length+' 条报价   ×' : 'TravelMap · 暂未识别直飞报价   ×';
  }
  observer.observe(document.body,{subtree:true,childList:true,characterData:true});
  setTimeout(stop,Math.max(0,until-Date.now()));
  schedule();
})().catch(()=>chrome.runtime.sendMessage({type:'flights',status:'reader-error'}).catch(()=>{}));
