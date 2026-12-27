import {account,initializeAccount} from './account/auth';
import {initializePlanner} from './services/planner-storage';
import {readLegacyPlanner} from './services/storage-transaction';

// Persisted stores read their initial state when their modules are evaluated.
void initializeAccount()
  .then(()=>initializePlanner(account.user ? ()=>({}) : readLegacyPlanner))
  .then(()=>import('./bootstrap'))
  .then(()=>{
    if(import.meta.env.PROD&&'serviceWorker' in navigator){
      void navigator.serviceWorker.register('/startup-worker.js').catch(()=>{ /* Optional recovery for later visits. */ });
    }
  })
  .catch(()=>{
    const launch=document.getElementById('launch');
    if(!launch)return;
    launch.querySelector('progress')!.hidden=true;
    launch.querySelector('div')!.textContent='未能打开旅行地图，请重试。';
    launch.querySelector('button')!.hidden=false;
  });
