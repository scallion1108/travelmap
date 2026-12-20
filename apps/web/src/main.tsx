import {initializePlanner} from './services/planner-storage';
import {readLegacyPlanner} from './services/storage-transaction';

// Persisted stores read their initial state when their modules are evaluated.
void initializePlanner(readLegacyPlanner).then(() => import('./bootstrap'));
