import {useEffect, useRef, useState} from 'react';
import {Download, Upload, X} from 'lucide-react';
import {backupJson, importBackup, previewImport, storageFingerprint, type ImportOptions} from '../../services/travel-backup';
import {MAX_BACKUP_BYTES, parseBackup, type BackupPreview} from '../../services/backup-format';
import {StorageSummary} from './StorageStatus';
import {flushPlanner,usePlannerStatus} from '../../services/planner-storage';
import {account} from '../../account/auth';
import {useCloudSync} from '../../account/planner-sync';

export function BackupDialog({onClose}: {onClose: () => void}) {
  const sync=useCloudSync(s=>s.phase);
  const dialog = useRef<HTMLDialogElement>(null), revision = useRef(0), fingerprint = useRef('');
  const [preview, setPreview] = useState<BackupPreview | null>(null), [filename, setFilename] = useState('');
  const [options, setOptions] = useState<ImportOptions>({duplicates: 'keep', restoreWorkspace: false});
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); return () => { revision.current++; }; }, []);
  let summary: ReturnType<typeof previewImport> | undefined, previewError = '';
  if (preview) try { summary = previewImport(preview.data, options); } catch (e) { previewError = (e as Error).message; }
  async function choose(file?: File) {
    const current = ++revision.current;
    setPreview(null); setError(''); setMessage(''); setFilename(file?.name ?? '');
    if (!file) { setBusy(false); return; }
    setBusy(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件不能超过 64 MB。');
      const parsed = parseBackup(await file.text());
      if (current !== revision.current) return;
      fingerprint.current = storageFingerprint();
      setPreview(parsed); setOptions({duplicates: 'keep', restoreWorkspace: false});
    } catch (e) { if (current === revision.current) setError(e instanceof Error ? e.message : '文件读取失败。'); }
    finally { if (current === revision.current) setBusy(false); }
  }
  function download() {
    setError(''); setMessage('');
    try {
      const url = URL.createObjectURL(new Blob([backupJson()], {type: 'application/json'}));
      const link = document.createElement('a');
      link.href = url; link.download = `TravelMap-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMessage('备份下载已开始，请妥善保存文件。');
    } catch (e) { setError(e instanceof Error ? e.message : '备份导出失败。'); }
  }
  async function restore() {
    if (!preview || busy) return;
    try {
      setBusy(true);
      importBackup(preview.data, options, fingerprint.current);
      await flushPlanner();
      if(usePlannerStatus.getState().phase !== 'saved') throw new Error('导入内容暂未写入本机，请先备份并检查保存状态。');
      setPreview(null); setError(''); setMessage(options.restoreWorkspace ? '导入完成，行程已恢复并打开路线总览。' : '导入完成，收藏已合并；当前行程保持不变。');
    } catch (e) { setError(e instanceof Error ? e.message : '导入失败，原有数据未修改。'); } finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="backup-dialog" aria-labelledby="backup-title" onCancel={onClose}>
    <header><h2 id="backup-title">备份与恢复</h2><button autoFocus aria-label="关闭备份与恢复" onClick={onClose}><X size={20}/></button></header>
    <StorageSummary/>
    <section><h3>导出备份</h3><p>包含全部旅行计划、地点收藏、路线收藏、草稿及道路快照，同时保留当前计划和返回行程。文件包含地点坐标和备注，不包含 API 密钥。</p><button className="backup-primary" onClick={download}><Download size={16}/>下载完整备份</button></section>
    <section><h3>导入恢复</h3><label className="backup-file"><Upload size={16}/>选择备份文件<input aria-label="选择备份文件" type="file" accept=".json,application/json" onChange={e => {void choose(e.target.files?.[0]); e.target.value = '';}}/></label><small>支持 TravelMap 备份文件，最大 64 MB。选择文件不会立即写入数据。</small>
      {busy && <p role="status">正在校验备份…</p>}
      {preview && <div className="backup-preview" aria-label="导入预览"><h3>导入预览</h3><p className="backup-filename">{filename}</p><p>备份时间：{new Date(preview.data.exportedAt).toLocaleString('zh-CN')}</p>
        <dl><dt>全部旅行</dt><dd>{preview.data.plans.length} 份计划</dd><dt>当前计划</dt><dd>{preview.data.workspace.draft.trip.tripName}</dd><dt>行程规模</dt><dd>{preview.data.workspace.draft.trip.days.length} 天 · {preview.data.workspace.draft.trip.stops.length} 个目的地安排</dd><dt>地点收藏</dt><dd>{preview.data.favoritePlaces.length} 个</dd><dt>路线草稿</dt><dd>{preview.data.favoriteRoutes.length} 条</dd><dt>路线收藏</dt><dd>{preview.data.bookmarks?.length??0} 条</dd></dl>
        {preview.data.workspace.returnTrip && <p>同时包含返回行程：{preview.data.workspace.returnTrip.trip.tripName}</p>}
        {preview.warnings.map(w => <p className="backup-warning" key={w}>{w}</p>)}
        <label>遇到重复项目<select aria-label="重复收藏处理" value={options.duplicates} onChange={e => setOptions({...options, duplicates: e.target.value as ImportOptions['duplicates']})}><option value="keep">保留本机版本</option><option value="replace">采用备份版本</option></select></label>
        {summary && <p>将新增 {summary.places.added} 个地点收藏、{summary.routes.added} 条路线草稿、{summary.bookmarks.added} 条路线收藏。{summary.places.duplicates + summary.routes.duplicates + summary.bookmarks.duplicates} 条重复记录将{options.duplicates === 'keep' ? '保留本机版本' : '采用备份版本'}。其他记录保留。{options.restoreWorkspace && `将新增 ${summary.plans.added} 份旅行计划，${summary.plans.duplicates} 份重复计划按上述设置处理。`}</p>}
        <label className="backup-checkbox"><input type="checkbox" checked={options.restoreWorkspace} onChange={e => setOptions({...options, restoreWorkspace: e.target.checked})}/>同时恢复备份中的旅行计划</label>
        <p>{options.restoreWorkspace ? '确认后合并全部备份计划，并打开备份中的当前计划。重复计划按上述设置处理，其他本机计划保留。' : '只合并收藏和草稿，不替换当前旅行计划。'}</p>
        {account.user&&sync!=='paused'&&<p className="backup-warning">导入的数据将参与当前账号的云同步。</p>}
        <div className="backup-actions"><button className="backup-primary" disabled={!!previewError || busy} onClick={restore}>确认导入</button><button onClick={() => {setPreview(null); setError('');}}>取消导入</button></div>
      </div>}
    </section>
    {(error || previewError) && <p className="backup-error" role="alert">{error || previewError}</p>}
    {message && <p className="backup-message" role="status">{message}</p>}
  </dialog>;
}
