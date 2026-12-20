// A small write-ahead journal makes a multi-key import recoverable after a crash.
export const IMPORT_JOURNAL_KEY = 'travelmap-import-journal-v1';
import {storageKeys} from './planner-db';
import {stagePlanner} from './planner-storage';
export {storageKeys};
export let applyingImport = false;

function readJournal() {
  const raw = localStorage.getItem(IMPORT_JOURNAL_KEY);
  if (!raw) return;
  const journal = JSON.parse(raw);
  const keys = journal.version === 1 ? storageKeys.slice(0, 4) : storageKeys;
  if (![1, 2].includes(journal.version) || !Array.isArray(journal.before) || journal.before.length !== keys.length ||
      !journal.before.every((entry: unknown, i: number) => Array.isArray(entry) && entry[0] === keys[i] && (entry[1] === null || typeof entry[1] === 'string'))) {
    throw new Error('上次导入的恢复记录无法读取，请先导出现有数据。');
  }
  return journal.before as [string,string|null][];
}

// Read an interrupted transaction's pre-write state without needing any
// additional localStorage space or modifying the user's legacy backup.
export function readLegacyPlanner() {
  const values = new Map(storageKeys.map(key => [key, localStorage.getItem(key)]));
  for (const [key, value] of readJournal() ?? []) values.set(key, value);
  // A failed legacy write can leave only the plan library. Recover its
  // selected trip instead of starting a new empty workspace over it.
  const trips = values.get(storageKeys[4]);
  if (!values.get(storageKeys[0]) && trips) {
    const raw = JSON.parse(trips);
    const active = raw?.plans?.find((plan:{trip?:{tripId?:string}}) => plan?.trip?.tripId === raw.activeTripId);
    if (active?.trip) values.set(storageKeys[0], JSON.stringify(active.trip));
  }
  return Object.fromEntries([...values].filter((pair): pair is [string,string] => pair[1] !== null));
}

export function recoverPendingImport() {
  const before = readJournal();
  if (!before) return;
  for (const [key, value] of before) {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
  }
  localStorage.removeItem(IMPORT_JOURNAL_KEY);
}

export function commitImport(values: Record<string, string>, apply: () => void) {
  if (!stagePlanner(values)) commitLegacy(values);
  applyingImport = true;
  try { apply(); } finally { applyingImport = false; }
}

function commitLegacy(values: Record<string, string>) {
  try {
    recoverPendingImport();
    const before = storageKeys.map(key => [key, localStorage.getItem(key)]);
    localStorage.setItem(IMPORT_JOURNAL_KEY, JSON.stringify({version: 2, before}));
    for (const key of storageKeys) if (Object.hasOwn(values, key)) localStorage.setItem(key, values[key]);
    localStorage.removeItem(IMPORT_JOURNAL_KEY);
  } catch {
    try { recoverPendingImport(); }
    catch { throw new Error('导入未完成，自动恢复暂时失败。请勿清除站点数据；恢复记录已保留，重新打开页面会再次尝试。'); }
    throw new Error('导入未保存，本机存储空间不足或不可用；原有数据已保留。');
  }
}
