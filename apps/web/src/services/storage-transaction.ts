// A small write-ahead journal makes a multi-key import recoverable after a crash.
export const IMPORT_JOURNAL_KEY = 'travelmap-import-journal-v1';
export const storageKeys = ['travelmap-phase2-v1', 'travelmap-saved-places-v1', 'travelmap-route-library-v1', 'travelmap-route-strategy', 'travelmap-trips-v1'];
export let applyingImport = false;

export function recoverPendingImport() {
  const raw = localStorage.getItem(IMPORT_JOURNAL_KEY);
  if (!raw) return;
  const journal = JSON.parse(raw);
  const keys = journal.version === 1 ? storageKeys.slice(0, 4) : storageKeys;
  if (![1, 2].includes(journal.version) || !Array.isArray(journal.before) || journal.before.length !== keys.length ||
      !journal.before.every((entry: unknown, i: number) => Array.isArray(entry) && entry[0] === keys[i] && (entry[1] === null || typeof entry[1] === 'string'))) {
    throw new Error('上次导入的恢复记录无法读取，请先导出现有数据。');
  }
  for (const [key, value] of journal.before) {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
  }
  localStorage.removeItem(IMPORT_JOURNAL_KEY);
}

// Imported by the persisted stores, before any of them reads localStorage.
export const importRecoveryError = (() => {
  try { recoverPendingImport(); return ''; }
  catch { return '上次导入尚未恢复完成或本机存储不可用，请先导出备份，并检查浏览器存储。'; }
})();

export function commitImport(values: Record<string, string>, apply: () => void) {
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
  applyingImport = true;
  try { apply(); } finally { applyingImport = false; }
}
