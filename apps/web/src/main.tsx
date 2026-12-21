import {account,initializeAccount} from './account/auth';
import {initializePlanner} from './services/planner-storage';
import {readLegacyPlanner} from './services/storage-transaction';

// Persisted stores read their initial state when their modules are evaluated.
void initializeAccount()
  .then(()=>initializePlanner(account.user ? ()=>({}) : readLegacyPlanner))
  .then(()=>import('./bootstrap'));
