import {localNamespace} from '../account/auth';
// Persist only the planning workspace. Photo files have their own database.
export const storageKeys = ['travelmap-phase2-v1', 'travelmap-saved-places-v1', 'travelmap-route-library-v1', 'travelmap-route-strategy', 'travelmap-trips-v1'];
type Records = Record<string, string>;
type Roads = Map<string, string>; // exact serialized daily route -> stable key
type Packed = {records: Records; roads: Roads};
export class StaleWorkspace extends Error {}

function transformCaches(records: Records, transform: (value: unknown) => unknown) {
  const result = {...records};
  for (const key of [storageKeys[2], storageKeys[4]]) {
    if (!result[key]) continue;
    const doc = JSON.parse(result[key]);
    const snapshots = key === storageKeys[4] ? doc.plans :
      [doc.backup, ...[...(doc.favorites ?? []), ...(doc.bookmarks ?? [])].map(item => item?.snapshot)];
    for (const snapshot of snapshots) {
      if (!snapshot?.cache) continue;
      for (const day of Object.keys(snapshot.cache)) {
        snapshot.cache[day] = transform(snapshot.cache[day]);
      }
    }
    result[key] = JSON.stringify(doc);
  }
  return result;
}

// Reuse a road only on exact equality. Never merge different versions merely
// because the itinerary, day or endpoints happen to match.
export function packPlanner(values: Records, previous: Roads): Packed {
  const roads: Roads = new Map();
  const records = transformCaches(values, entry => {
    const json = JSON.stringify(entry);
    const id = roads.get(json) ?? previous.get(json) ?? crypto.randomUUID();
    roads.set(json, id);
    return id;
  });
  return {records, roads};
}

export function unpackPlanner({records, roads}: Packed): Records {
  const lookup = new Map([...roads].map(([json, id]) => [id, json]));
  return transformCaches(records, id => {
    const value = typeof id === 'string' && lookup.get(id);
    if (!value) throw new Error('道路记录不完整');
    return JSON.parse(value);
  });
}

const guestDatabase = 'travelmap-planning';
export function openPlanner() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(localNamespace(guestDatabase), 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records');
      req.result.createObjectStore('roads');
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('数据库升级被阻止'));
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

// Read the original, unscoped database without changing the active planner.
// Abort creation on browsers where guest data still only exists in localStorage.
export async function readGuestPlanner() {
  const db = await new Promise<IDBDatabase | null>((resolve,reject)=>{
    const req = indexedDB.open(guestDatabase);
    req.onupgradeneeded = () => {req.transaction!.abort();resolve(null);};
    req.onerror = event => {event.preventDefault();reject(req.error);};
    req.onsuccess = () => resolve(req.result);
  });
  if (!db) return null;
  try {
    const {revision,packed}=await readPlanner(db);
    return revision ? {revision,records:unpackPlanner(packed)} : null;
  } finally { db.close(); }
}

export function readPlanner(db: IDBDatabase) {
  return new Promise<{revision: number; packed: Packed}>((resolve, reject) => {
    const tx = db.transaction(['records', 'roads']);
    const store = tx.objectStore('records');
    const revision = store.get('revision');
    const entries = storageKeys.map(key => store.get(key));
    const roads = tx.objectStore('roads');
    const keys = roads.getAllKeys(), data = roads.getAll();
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      const records: Records = {};
      entries.forEach(({result}, i) => { if (result !== undefined) records[storageKeys[i]] = result; });
      const routes: Roads = new Map(data.result.map((json, i) => [json, String(keys.result[i])]));
      resolve({revision: revision.result ?? 0, packed: {records, roads: routes}});
    };
  });
}

export function writePlanner(db: IDBDatabase, revision: number, previous: Packed, next: Packed) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['records', 'roads'], 'readwrite');
    const store = tx.objectStore('records'), roads = tx.objectStore('roads');
    const check = store.get('revision');
    let stale = false;
    tx.onabort = () => reject(stale ? new StaleWorkspace() : tx.error);
    tx.oncomplete = () => resolve();
    check.onsuccess = () => {
      if ((check.result ?? 0) !== revision) {
        stale = true;
        tx.abort();
        return;
      }
      for (const [key, value] of Object.entries(next.records)) {
        if (previous.records[key] !== value) store.put(value, key);
      }
      for (const [json, id] of next.roads) if (!previous.roads.has(json)) roads.put(json, id);
      // The transaction contains all plans, drafts, bookmarks and the return
      // workspace. Only collect roads that lost their last reference.
      for (const [json, id] of previous.roads) if (!next.roads.has(json)) roads.delete(id);
      store.put(revision + 1, 'revision');
    };
  });
}
