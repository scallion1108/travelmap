// Only a clearly labelled room quote may be imported without an explicit choice.
export function selectedPrice(value) {
  const match=value.trim().match(/^(?:[¥￥]|CNY|人民币)?\s*([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,5}|0)(?:\.(\d{1,2}))?\s*(?:元)?(?:起)?$/i);
  if(!match)return;
  const cents=Number(match[1].replaceAll(',',''))*100+Number((match[2]||'').padEnd(2,'0'));
  return cents>0 && cents<=99999900 ? cents/100 : undefined;
}
export function parseHotelPrice(raw) {
  const text=raw.normalize('NFKC').replace(/\s+/g,'');
  if(!text || text.length>900 || /押金|订金|早餐费|加床费|优惠券|返现|补贴|已减|立减|税费另计|售罄|已订完|不可订|积分抵/.test(text))return;
  const prices=[...text.matchAll(/(?:¥|CNY|人民币)[\d,.]+|(?<![\d,.])[\d,.]+元/g)];
  if(prices.length!==1)return;
  const [price]=prices;
  const value=selectedPrice(price[0]);
  if(!value)return;
  const before=text.slice(0,price.index),after=text.slice(price.index+price[0].length);
  if(/(?:总计|总额|总价|合计|共计|应付|实付|每间每晚|每晚均价|每晚|每间夜|每房晚)[:：]?$/.test(before)){
    return {value,basis:/(?:总计|总额|总价|合计|共计|应付|实付):?$/.test(before)?'total':'night'};
  }
  if(/^(?:元)?(?:起)?(?:\/间(?:\/|·)?晚|\/晚|每间每晚|每晚|\/间夜)/.test(after))return {value,basis:'night'};
}
export function normalizeName(name) {
  return name.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
}


const visible=el=>el.getClientRects().length>0 && getComputedStyle(el).visibility!=='hidden';
const read=el=>el instanceof HTMLInputElement?el.value:el.innerText;
const city=s=>normalizeName(s).replace(/市$/,'');
const label=el=>el.getAttribute('aria-label')||'';
const textOf=el=>(el.innerText||'').trim();
const shown=(root,selector)=>Array.from(root.querySelectorAll(selector)).filter(visible);

function dateMatches(input,expected,urlDate){
  const match=read(input).match(/(?:(20\d{2})[年./-])?(\d{1,2})[月./-](\d{1,2})/);
  // Short dates on the desktop list omit the year. Require the URL to agree.
  return !!match && (match[1]?match[1]===expected.slice(0,4):urlDate===expected)
    && Number(match[2])===Number(expected.slice(5,7)) && Number(match[3])===Number(expected.slice(8));
}

export function hotelContext(root,job){
  const params=new URL(location.href).searchParams;
  const destination=shown(root,'input[placeholder*="目的地"],input[placeholder*="城市"],[class*="city-name"],input[aria-label="目的地"]');
  const cityOK=!!job.cityName && destination.some(el=>city(read(el))===city(job.cityName));
  const checkin=shown(root,'#checkInInput,input[placeholder*="入住"]')[0];
  const checkout=shown(root,'#checkOutInput,input[placeholder*="退房"],input[placeholder*="离店"]')[0];
  const dates=shown(root,'input[type="date"],[class*="date"],[class*="Date"]').filter(el=>read(el)?.length<80 && /\d+[月./-]\d+/.test(read(el)));
  const start=checkin??dates[0],end=checkout??dates[1];
  const dateOK=start && end && dateMatches(start,job.checkin,params.get('checkin')) &&
    dateMatches(end,job.checkout,params.get('checkout'));
  const counts=shown(root,'button,[role=button],[class*="room-count"],[class*="roomCount"],[class*="room-guest"]')
    .flatMap(el=>[textOf(el),label(el)]).map(s=>s.match(/^\s*(\d+)\s*间(?:房|[，,、\s]|$)/)).filter(Boolean);
  const roomsOK=counts.length>0 && counts.every(m=>Number(m[1])===job.rooms);
  return {cityOK,dateOK,roomsOK,valid:!!(cityOK && dateOK && roomsOK)};
}

const gallery='[aria-label^="Photo gallery for " i]';
const priceLabel='[aria-label^="Current price " i],[aria-label^="当前价格"],[aria-label^="现价"]';
const title='h1,h2,h3,[class*="hotel-name"],[class*="hotelName"],[class*="hotel_name"],[class*="hotel-title"],[class*="hotelTitle"]';

// A search field, recommendations, and the result card can all repeat the
// same name. Bind the quote to the gallery/title within one card.
export function matchingQuote(root,job,context=hotelContext(root,job)){
  if(!context.valid)return;
  const target=normalizeName(job.name);
  const galleries=shown(root,gallery);
  const matches=galleries.length?
    galleries.filter(el=>normalizeName(label(el).replace(/^Photo gallery for /i,''))===target):
    shown(root,title).filter(el=>normalizeName(textOf(el))===target);
  if(matches.length!==1)return;
  for(let el=matches[0].parentElement;el&&el!==root;el=el.parentElement){
    const text=textOf(el);
    if(text.length>1400 || el.querySelectorAll(galleries.length?gallery:title).length>1)break;
    if(!normalizeName(text).includes(target))continue;
    const prices=shown(el,priceLabel);
    if(prices.length>1 || /已订完|售罄|不可订|暂无报价/.test(text))return;
    if(prices.length===1){
      const node=prices[0];
      const amount=label(node).replace(/^(current price|当前价格|现价)\s*[:：]?\s*/i,'');
      const value=selectedPrice(amount);
      if(!value || !/^[¥￥]|^CNY/i.test(amount) || value!==selectedPrice(textOf(node)))return;
      const explicit=parseHotelPrice(textOf(node.parentElement));
      if(explicit?.value===value && (explicit.basis==='total'||job.rooms===1||/每间每晚|\/间晚/.test(text)))return explicit;
      // Ctrip's list displays a starting rate, even for a multi-night query.
      // Preserve the distinction between a budget estimate and a quoted total.
      const compact=text.replace(/\s/g,'');
      if(/总价|合计|总额|应付|实付|税费另计/.test(compact))return;
      if(compact.includes(textOf(node).replace(/\s/g,'')+'起') && /查看详情|查看房型|选择房间/.test(text))
        return {value,basis:'night',estimate:true};
      continue;
    }
    const quote=parseHotelPrice(text);
    if(quote && (job.rooms===1 || quote.basis==='total' || /每间每晚|\/间晚|每房晚/.test(text)))return quote;
  }
}

// Some versions of the site ignore the search filter on first navigation.
// Fill only the hotel keyword control, never the global or city search box.
export function keywordSearch(root,job){
  const input=shown(root,'input').find(el=>!el.disabled&&!el.readOnly&&/位置.*品牌.*酒店|酒店名称.*选填|酒店关键词/.test(el.placeholder||label(el)));
  if(!input || normalizeName(input.value)===normalizeName(job.name))return;
  for(let wrapper=input.parentElement;wrapper&&wrapper!==root;wrapper=wrapper.parentElement){
    const buttons=shown(wrapper,'button,[role=button]').filter(el=>!el.disabled&&normalizeName(textOf(el)||label(el))==='搜索');
    if(!buttons.length)continue;
    const button=buttons.at(-1);
    if(buttons.some(b=>!b.contains(button)))return;
    return async()=>{
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,job.name);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(r=>setTimeout(r,450));
      if(input.isConnected&&button.isConnected&&input.value===job.name&&!button.disabled)button.click();
    };
  }
}
