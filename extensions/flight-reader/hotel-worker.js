// A hotel lookup is a user-visible tab. Do not close a tab used for comparison
// or login. Only the explicitly opened tab and its direct hotel-detail child
// can return a price, and the binding expires even if TravelMap is left open.
const hotelKey=id=>'hotel:'+id;
const hotelOrigin='https://hotels.ctrip.com';
async function clearHotel(owner,id){
  const jobs=await chrome.storage.session.get(null);
  const keys=Object.keys(jobs).filter(k=>k.startsWith('hotel:') &&
    (jobs[k].until<=Date.now() || (jobs[k].owner===owner&&(!id||jobs[k].id===id))));
  if(keys.length)await chrome.storage.session.remove(keys);
}
async function hotelMessage(message,sender){
  const {tab,url}=sender;
  if(!tab||sender.frameId!==0)return false;
  if(message.type==='hotel-open'||message.type==='hotel-cancel'){
    if(!['http://127.0.0.1:5173','http://localhost:5173','https://travelmap-scallion1108.onrender.com'].includes(new URL(url).origin)
        ||!/^[a-f0-9-]{36}$/.test(message.id))return false;
    if(message.type==='hotel-cancel'){await clearHotel(tab.id,message.id);return true;}
    const {name,city,cityName,rooms,checkin,checkout}=message.query;
    if(typeof name!=='string'||!name.trim()||name.length>160||typeof cityName!=='string'||cityName.length>24||
       !Number.isInteger(city)||city<0||city>9999999||!Number.isInteger(rooms)||rooms<1||rooms>99||
       ![checkin,checkout].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d))||checkout<=checkin)return false;
    await clearHotel(tab.id);
    // Ctrip's list search uses searchWord with a text filter. keyword alone
    // opens the whole city. Always build the destination on the fixed origin.
    const dest=new URL('/hotels/list',hotelOrigin);
    dest.search=new URLSearchParams({...(city?{cityId:String(city)}:{}),cityName,destName:cityName,
      searchWord:name,checkin,checkout,crn:String(rooms),curr:'CNY',locale:'zh-CN',
      directSearch:'1',flexType:'1',fixedDate:'0',searchType:'',listFilters:'29~1*29*1~1*2',old:'1'});
    const result=await chrome.tabs.create({url:'about:blank',active:true,windowId:tab.windowId,openerTabId:tab.id});
    const job={owner:tab.id,id:message.id,until:Date.now()+300000,name,city,cityName,rooms,checkin,checkout};
    await chrome.storage.session.set({[hotelKey(result.id)]:job});
    await chrome.tabs.update(result.id,{url:dest.href});
    return true;
  }
  const page=new URL(url);
  if(page.origin!==hotelOrigin||!/^\/(?:hotels?\/(?:list|detail|\d+\.html)(?:\/)?|hotels?\/?)?$/.test(page.pathname))return false;
  const keys=[hotelKey(tab.id),hotelKey(tab.openerTabId)];
  const entries=await chrome.storage.session.get(keys);
  const job=entries[keys[0]]??entries[keys[1]];
  if(!job||job.until<=Date.now())return false;
  if(message.type==='hotel-ready')return {...job,primary:!!entries[keys[0]]};
  if(job.id!==message.id)return false;
  if(message.type==='hotel-search' && entries[keys[0]] && !job.searched){
    await chrome.storage.session.set({[keys[0]]:{...job,searched:true}});
    return true;
  }
  if(message.type==='hotel-status'){
    return chrome.tabs.sendMessage(job.owner,{type:'hotel-price',id:job.id,status:message.status});
  }
  if(message.type!=='hotel-quote')return false;
  const {basis,value}=message;
  if(!['night','total'].includes(basis)||!Number.isFinite(value)||value<=0||value>999999)return false;
  const owner=await chrome.tabs.get(job.owner);
  if(!await chrome.tabs.sendMessage(job.owner,{type:'hotel-price',id:job.id,basis,value,manual:message.manual,estimate:!!message.estimate}))return false;
  await clearHotel(job.owner,job.id);
  if(message.manual || (entries[keys[0]] && !message.interacted)){
    const current=await chrome.tabs.get(tab.id);
    if(current.active && current.windowId===owner.windowId && (await chrome.windows.get(owner.windowId)).focused)
      await chrome.tabs.update(job.owner,{active:true});
  }
  return true;
}
