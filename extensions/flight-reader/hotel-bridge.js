if(['http://127.0.0.1:5173','http://localhost:5173','https://travelmap-scallion1108.onrender.com'].includes(location.origin)){
  const mark=()=>{
    document.documentElement.dataset.travelmapHotels='1';
    document.documentElement.dataset.travelmapHotelVersion=chrome.runtime.getManifest().version;
  };
  if(document.documentElement)mark();else document.addEventListener('DOMContentLoaded',mark,{once:true});
  let active='';
  const report=data=>window.postMessage({...data,type:'travelmap:hotel-price'},location.origin);
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-hotel-query]');
    if(!button||button.disabled||!e.isTrusted||e.button!==0)return;
    const id=crypto.randomUUID();
    active=id;
    button.dataset.hotelRequest=id;
    const fail=()=>report({id,failed:true});
    try{
      chrome.runtime.sendMessage({type:'hotel-open',id,query:JSON.parse(button.dataset.hotelQuery)})
        .then(ok=>{if(!ok)fail();},fail);
    }catch{fail();}
  },true);
  window.addEventListener('travelmap:cancel-hotel',e=>{
    if(!active || active!==e.detail)return;
    chrome.runtime.sendMessage({type:'hotel-cancel',id:active}).catch(()=>{});
    active='';
  });
  chrome.runtime.onMessage.addListener((data,_sender,reply)=>{
    if(data.type!=='hotel-price')return;
    if(!active||data.id!==active){reply(false);return;}
    report(data);reply(true);
  });
}
