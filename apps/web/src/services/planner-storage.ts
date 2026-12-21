import {create} from 'zustand';
import {openPlanner, readPlanner, writePlanner, packPlanner, unpackPlanner, storageKeys, StaleWorkspace} from './planner-db';

type Values = Record<string, string>;
type Status = {
  phase: 'saving' | 'saved' | 'failed' | 'conflict' | 'unavailable';
  dataBytes: number;
  roadBytes: number;
};
export const usePlannerStatus = create<Status>(() => ({phase:'saving', dataBytes:0, roadBytes:0}));
let db: IDBDatabase | undefined;
let records: Values | undefined;
let revision = 0;
let packed: ReturnType<typeof packPlanner> = {records:{}, roads:new Map()};
let pending: Promise<void> | undefined;
let dirty = false;

function measure() {
  usePlannerStatus.setState({
    dataBytes: new Blob(Object.values(packed.records)).size,
    roadBytes: new Blob([...packed.roads.keys()]).size,
  });
}

// Zustand reads synchronously. Bootstrap the entire workspace before importing
// stores, then group changes made by subscriptions in the same tick.
export const plannerStorage = {
  getItem(key: string) {
    return records ? records[key] ?? null : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (!records) return localStorage.setItem(key, value);
    stagePlanner({[key]:value});
  },
};

export function stagePlanner(changes: Values) {
  if (!records) return false;
  if (!db || usePlannerStatus.getState().phase === 'conflict') throw new Error('无法保存，请先下载备份。');
  if (Object.keys(changes).some(key => records![key] !== changes[key])) {
    records = {...records, ...changes};
    dirty = true;
    void flushPlanner();
  }
  return true;
}

export function flushPlanner(): Promise<void> {
  if (pending) return pending;
  if (!dirty || !db || usePlannerStatus.getState().phase === 'conflict') return Promise.resolve();
  usePlannerStatus.setState({phase:'saving'});
  pending = Promise.resolve().then(async () => {
    try {
      while (dirty) {
        const next = packPlanner(records!, packed.roads);
        dirty = false;
        await writePlanner(db!, revision, packed, next);
        revision++;
        packed = next;
      }
      measure();
      usePlannerStatus.setState({phase:'saved'});
    } catch (error) {
      dirty = true;
      usePlannerStatus.setState({phase:error instanceof StaleWorkspace ? 'conflict' : 'failed'});
    } finally {
      pending = undefined;
    }
  });
  return pending;
}

export function hasPlannerDatabase() { return !!db; }
export function savedRevision() {
  return db && !dirty && !pending && usePlannerStatus.getState().phase==='saved' ? revision : undefined;
}

// Sync metadata lives alongside this account's planner, outside exported
// records. A stale tab must not adopt another tab's cloud checkpoint.
export type SyncCheckpoint = {revision:string; hash:string; updated_at:string};
export type SyncMeta = {base?:SyncCheckpoint; fallback?:string; paused?:boolean};
export function syncMetadata(next?:SyncMeta) {
  return new Promise<SyncMeta>((resolve,reject)=>{
    if(!db || dirty || pending || usePlannerStatus.getState().phase!=='saved'){
      reject(new StaleWorkspace());return;
    }
    const tx=db.transaction('records',next?'readwrite':'readonly');
    const store=tx.objectStore('records');
    const check=store.get('revision'), current=store.get('cloud-sync');
    const expected=revision;
    check.onsuccess=()=>{
      if(check.result!==expected){tx.abort();return;}
      if(next)store.put(next,'cloud-sync');
    };
    tx.onabort=()=>reject(tx.error??new StaleWorkspace());
    tx.oncomplete=()=>resolve(next??current.result??{});
  });
}

export async function initializePlanner(readLegacy: () => Values) {
  // Never open an empty writable workspace over unreadable data.
  try {
    const connection = await openPlanner();
    const stored = await readPlanner(connection);
    revision = stored.revision;
    packed = stored.packed;
    records = revision ? unpackPlanner(packed) : readLegacy();
    if (!revision) {
      const trips = JSON.parse(records[storageKeys[4]] ?? 'null');
      const library = JSON.parse(records[storageKeys[2]] ?? 'null');
      if (trips && (trips.version !== 1 || !Array.isArray(trips.plans))) throw new Error('计划库无法读取');
      if (library && !Array.isArray(library.favorites)) throw new Error('草稿库无法读取');
      for (const key of [storageKeys[0], storageKeys[1]]) if (records[key]) JSON.parse(records[key]);
    }
    db = connection;
    if (revision) {
      measure();
      usePlannerStatus.setState({phase:'saved'});
    } else {
      // No migration flag outside this transaction. If it aborts, the next
      // visit can safely re-read the untouched legacy data.
      dirty = true;
      await flushPlanner();
    }
  } catch {
    db = undefined;
    if (!records) {
      try { records = readLegacy(); } catch { records = {}; }
    }
    usePlannerStatus.setState({phase:'unavailable'});
  }
  window.addEventListener('beforeunload', event => {
    if (dirty || pending) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
}
