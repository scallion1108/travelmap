if (location.port === '5173' || location.origin === 'https://travelmap-scallion1108.onrender.com') {
  function mark() {
    document.documentElement.dataset.travelmapFlights = chrome.runtime.getManifest().version;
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
  chrome.runtime.onMessage.addListener(report);
}
