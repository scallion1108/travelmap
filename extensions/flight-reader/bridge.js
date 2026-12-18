if (location.port === '5173' || location.origin === 'https://travelmap-scallion1108.onrender.com') {
  function mark() {
    // The deployed 0.4 site checks the exact bridge protocol, not a version range.
    document.documentElement.dataset.travelmapFlightVersion = chrome.runtime.getManifest().version;
    document.documentElement.dataset.travelmapFlights = '0.4.0';
  }
  if (document.documentElement) mark();
  else document.addEventListener('DOMContentLoaded', mark, {once:true});

  function report(data) {
    window.postMessage({type:'travelmap:flights', ...data}, location.origin);
  }
  function send(data) {
    const failed = () => report({id:data.id,status:'failed'});
    try {
      chrome.runtime.sendMessage(data).then(ok => {if (!ok) failed();}, failed);
    } catch {failed();}
  }
  // Open only from an explicit user gesture. The button itself never navigates.
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-flight-query]');
    if (!event.isTrusted || !button || button.disabled || event.button !== 0) return;
    const id = crypto.randomUUID();
    button.dataset.request = id;
    send({type:'open',url:button.dataset.flightQuery,id});
  },true);
  window.addEventListener('travelmap:cancel-flight', event => {
    send({type:'cancel',id:event.detail});
  });
  chrome.runtime.onMessage.addListener((data,_sender,reply)=>{
    if(data.type==='hotel-price')return;
    if(data.type==='can-resume'){
      const button=document.querySelector('button[data-request="'+data.id+'"]');
      reply(!!button && document.visibilityState==='visible' &&
        !document.activeElement?.matches('input,textarea,select,[contenteditable=true]'));
      return;
    }
    report(data);
  });
}
