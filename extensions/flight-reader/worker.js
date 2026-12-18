importScripts('hotel-worker.js');
const sessions = chrome.storage.session;
const query = /^https:\/\/flights\.ctrip\.com\/online\/list\/oneway-[a-z]{3}-[a-z]{3}\?depdate=\d{4}-\d{2}-\d{2}$/;


const getJob = async tab => (await sessions.get(String(tab)))[tab];
// Edge can suspend rendering in a fully covered popup. Only raise a stalled
// query once, while its original planner is still active. Never focus another
// app or a tab the user has left, and never bring the planner back over them.
async function resume(tab,job) {
  const planner=await chrome.tabs.get(job.tab).catch(()=>null);
  if (!planner?.active || !(await chrome.windows.get(planner.windowId)).focused) return false;
  if (!await chrome.tabs.sendMessage(job.tab,{type:'can-resume',id:job.id}).catch(()=>false)) return false;
  const current=await getJob(tab);
  if(!current || current.keep || current.resumeWindow || current.id!==job.id) return false;
  await sessions.set({[tab]:{...current,resumeWindow:planner.windowId}});
  await chrome.windows.update(job.windowId,{focused:true});
  setTimeout(()=>restore(tab).catch(()=>{}),5500);
  return true;
}
async function restore(tab) {
  const job=await getJob(tab);
  if(!job?.resumeWindow || job.keep || job.restored) return;
  const planner=await chrome.tabs.get(job.tab).catch(()=>null);
  if(planner?.active && planner.windowId===job.resumeWindow &&
      (await chrome.windows.get(job.windowId)).focused) {
    await chrome.windows.update(job.resumeWindow,{focused:true});
  }
  if((await getJob(tab))?.id===job.id)await sessions.set({[tab]:{...job,restored:true}});
}
async function finish(tab, status) {
  await restore(tab).catch(()=>{});
  const job = await getJob(tab);
  if (!job) return;
  await sessions.remove(String(tab));
  if (status) await chrome.tabs.sendMessage(job.tab,{id:job.id,status}).catch(()=>{});
  // Once a person has taken over the page, leave it open.
  const current=await chrome.windows.get(job.windowId).catch(()=>null);
  if (!job.keep && current && !current.focused) {
    await chrome.tabs.remove(tab).catch(()=>{});
  }
}
async function cancel(owner, id) {
  const jobs=await sessions.get(null);
  await Promise.all(Object.entries(jobs).filter(([,j])=>j.tab===owner && (!id || id===j.id))
    .map(([key])=>finish(Number(key))));
}

async function handle(message, sender) {
  if(message.type?.startsWith('hotel-'))return hotelMessage(message,sender);
  if (!sender.tab || sender.frameId !== 0) return false;
  const {id:tab} = sender.tab;
  const url = new URL(sender.url);
  if (message.type==='open' || message.type==='cancel') {
    if (!['http://127.0.0.1:5173','http://localhost:5173','https://travelmap-scallion1108.onrender.com'].includes(url.origin)
        || !/^[a-f0-9-]{36}$/.test(message.id)) return false;
    if (message.type==='cancel') {await cancel(tab,message.id);return true;}
    if (!query.test(message.url)) return false;
    await cancel(tab);
    // Ctrip defers flight numbers in inactive tabs. Give the result its own
    // ordinary window without selecting it or navigating the planner.
    const popup=await chrome.windows.create({url:'about:blank',focused:false,type:'popup',width:1240,height:900});
    const target=popup.tabs?.[0]??(await chrome.tabs.query({windowId:popup.id}))[0];
    const until=Date.now()+25000;
    await sessions.set({[target.id]:{id:message.id,tab,windowId:popup.id,url:message.url,until}});
    setTimeout(()=>finish(target.id,'timeout'),25000);
    try {
      await chrome.tabs.update(target.id,{url:message.url});
      return true;
    } catch {await finish(target.id);return false;}
  }
  const job = await getJob(tab);
  if (!job || Date.now() >= job.until) return false;
  const expected = new URL(job.url);
  if (url.origin !== expected.origin || url.pathname.toLowerCase() !== expected.pathname ||
      url.searchParams.get('depdate') !== expected.searchParams.get('depdate')) return false;
  if (message.type === 'ready') return job.until;
  if (message.type === 'resume') return resume(tab,job);
  if (message.type === 'restore') {await restore(tab);return true;}
  if (message.type === 'interact') {
    await sessions.set({[tab]:{...job,keep:true}});
    return true;
  }
  // Pace the next pass from the extension, independent of page timers and
  // animation frames in a background window. Only one pass is in flight.
  if (message.type === 'wait') {
    await new Promise(resolve=>setTimeout(resolve,message.scrolling ? 280 : 550));
    return Date.now()<job.until && (await getJob(tab))?.id===job.id;
  }
  if (message.type === 'done') {await finish(tab,'done');return true;}
  if (message.type !== 'flights') return false;
  if (['blocked','verification','reader-error'].includes(message.status)) {
    await finish(tab,message.status);
    return false;
  }
  await chrome.tabs.sendMessage(job.tab,{id:job.id,status:message.status,rows:message.rows,calendar:message.calendar});
  return true;
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender).then(reply, () => reply(false));
  return true;
});
chrome.windows.onFocusChanged.addListener(async windowId=>{
  if(windowId===chrome.windows.WINDOW_ID_NONE)return;
  for(const [tabId,job] of Object.entries(await sessions.get(null))){
    if(job.windowId===windowId && (!job.resumeWindow || job.restored))
      await sessions.set({[tabId]:{...job,keep:true}});
  }
});
chrome.tabs.onRemoved.addListener(async tab=>{
  await clearHotel(tab);
  const job=await getJob(tab);
  if(job) {
    await sessions.remove(String(tab));
    await chrome.tabs.sendMessage(job.tab,{id:job.id,status:'closed'}).catch(()=>{});
  }
  await cancel(tab);
});
