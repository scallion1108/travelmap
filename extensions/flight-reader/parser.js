// Parse only the rendered text of an individual flight card. No network or account data.
const flight = /(?<![A-Z0-9])(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\s?\d{3,4}(?!\d)/g;
const fare = /[¥￥]\s*([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,4})(?![\d.,])/g;
const clock = /(?<!\d)(?:[01]?\d|2[0-3])[:：][0-5]\d(?!\d)/g;

// Resolve MM-DD against the actual departure date, including Dec/Jan.
export function readCalendar(text, departure) {
  const base = Date.parse(departure+'T00:00:00Z');
  if (!Number.isFinite(base)) return [];
  const days = new Map();
  for(let i=-3;i<=3;i++){
    const date=new Date(base+i*86400000).toISOString().slice(0,10);
    days.set(date.slice(5),date);
  }
  const found=new Map();
  const cell=/(?<![\d-])(\d{1,2})\s*[-/月]\s*(\d{1,2})日?\s*(?:周[一二三四五六日天]|星期[一二三四五六日天]|[一-龥]{2,5})\s*[¥￥]\s*(\d{1,3}(?:,\d{3})+|\d{1,5})(?![\d.,])/g;
  for(const [,m,d,amount] of text.replace(/\uFFFC/g,' ').matchAll(cell)){
    const date=days.get(m.padStart(2,'0')+'-'+d.padStart(2,'0'));
    const price=Number(amount.replaceAll(',',''));
    if(date&&price>0&&price<100000)found.set(date,price);
  }
  return [...found].sort().map(([date,price])=>({date,price}));
}

export function parseCard(text) {
  // Remove only complete promotion labels directly preceding a separate
  // starting fare. Keep ambiguous coupons and multiple real fares rejected.
  text = text.replace(/[\uFFFC\u00a0]/g,' ').replace(/[\u200b\u200e\u200f]/g,'')
    .replace(/(?:接送机\s*最高\s*\d{1,4}\s*元\s*满减券|赠?\s*(?:接送机|景点玩乐)\s*\d{1,2}(?:\.\d)?\s*折\s*(?:优惠|立减)券)(?=\s*[¥￥]\s*[\d,]+\s*起)/g,' ')
    .replace(/已减\s*[¥￥]\s*\d{1,4}(?=\s*[¥￥]\s*[\d,]+\s*起)/g,' ');
  if (text.length > 1800 || /中转|转机|经停|换乘|自转|转场/.test(text)) return null;
  const numbers = [...new Set((text.match(flight) || []).map(s => s.replace(' ','')))];
  const times = text.match(clock);
  const prices = [...text.matchAll(fare)];
  if (numbers.length !== 1 || times?.length !== 2 || prices.length !== 1) return null;
  const p = prices[0];
  if (/(?:减|立省|补贴|优惠|返|券|税费|基建|燃油|行李|服务费|保险|红包|抵扣|加购)\s*$/.test(text.slice(0,p.index))
      || /^\s*(?:券|红包|优惠券)/.test(text.slice(p.index+p[0].length))) return null;
  const [depart,arrive] = times.map(t=>t.replace('：',':').padStart(5,'0'));
  const overnight = /[+＋]\s*1(?:\s*天|(?!\d))|次日/.test(text);
  if (arrive < depart && !overnight) return null;
  const minutes = s => Number(s.slice(0,2))*60+Number(s.slice(3));
  const duration = minutes(arrive)-minutes(depart)+(overnight?1440:0);
  if (duration <= 0 || duration > 720) return null;
  const airports = (text.match(/[\u4e00-\u9fff]{2,12}机场(?:\s*T\d[A-Z]?)?/g) || []).map(s=>s.replace(/\s+/g,''));
  const airline=text.match(/[\u4e00-\u9fff]{1,10}航空(?=\s*[A-Z0-9]{2}\s?\d{3,4})/)?.[0];
  return {number:numbers[0],depart,arrive,overnight,price:Number(p[1].replaceAll(',','')),...(airline?{airline}:{}),
    from:airports[0] || '',to:airports[1] || ''};
}

export function parseList(text) {
  // Fallback for copied cards. Do not pair an unpriced flight with the next fare.
  const starts = [...text.matchAll(flight)].map(m=>m.index);
  return starts.slice(0,200).flatMap((n,i) => {
    const row = parseCard(text.slice(n,starts[i+1]).split('订票')[0]);
    return row ? [row] : [];
  });
}

export function readCards(root, onCard) {
  const results = new Map();
  const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const visited = new Set();
  let node;
  while ((node=walker.nextNode()) && results.size < 200) {
    if (!/[¥￥]/.test(node.nodeValue)) continue;
    let el = node.parentElement;
    if (!el?.getClientRects().length) continue;
    let incomplete;
    for (let depth=0; el && el!==root && depth<12; depth++,el=el.parentElement) {
      if (visited.has(el)) break;
      visited.add(el);
      const text = el.innerText;
      if (!text || text.length>1800) break;
      if (text.match(clock)?.length!==2) continue;
      const row = parseCard(text);
      if (!row) {
        if(onCard && text.includes('机场') && !/中转|转机|经停|换乘|自转|转场/.test(text)
          && /[¥￥]/.test(text) && !text.match(flight)) incomplete??=el;
        continue;
      }
      onCard?.(el,false);
      incomplete=undefined;
      results.set(row.number + row.depart,row);
      break;
    }
    if (incomplete) onCard(incomplete,true);
  }
  return [...results.values()];
}
