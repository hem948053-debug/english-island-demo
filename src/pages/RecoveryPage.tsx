import { useState, type ChangeEvent } from 'react'
import { parseBackup, restoreBackup } from '../services/backupService'
import { useGameStore } from '../store/useGameStore'

export function RecoveryPage() {
  const storageError = useGameStore(state => state.storageError)
  const restoreDefaults = useGameStore(state => state.restoreDefaults)
  const hydrate = useGameStore(state => state.hydrate)
  const [candidate, setCandidate] = useState<ReturnType<typeof parseBackup> | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    setCandidate(null); setError('')
    const file = event.target.files?.[0]
    if (!file) return
    try { setCandidate(parseBackup(await file.text())) }
    catch (cause) { setError(cause instanceof Error ? cause.message : '备份无法读取') }
  }

  async function restore() {
    if (!candidate || !window.confirm('这将替换全部教材、会话、进度、奖励、宠物和设置，原版本保留供回退。继续？')) return
    setBusy(true)
    try { await restoreBackup(candidate, value => setPhase(value)); hydrate() }
    catch (cause) { setError(cause instanceof Error ? cause.message : '恢复失败') }
    finally { setBusy(false) }
  }

  return <main className="simple-shell"><section className="simple-card recovery-card" role="alert"><div className="recovery-icon">🛟</div><h1>学习数据出现问题</h1><p>本地数据暂时无法读取：{storageError}。原始数据仍保留在浏览器里。</p>
    <h2>从备份恢复</h2><input type="file" accept="application/json,.json" onChange={choose} aria-label="选择英语小岛备份" />
    {candidate && <div className="import-preview"><p>备份日期：{new Date(candidate.exportedAt).toLocaleString('zh-CN')}</p><p>{candidate.appData.courses.length} 门课程 · {candidate.appData.words.length} 个单词</p><button disabled={busy} onClick={restore}>确认恢复备份</button></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {phase && <p role="status">恢复状态：{phase}。未完成切换时原数据保持保留。</p>}
    <h2>重新开始</h2><p>恢复默认数据会覆盖当前损坏的数据，请先尝试导入备份。</p><button className="recovery-reset" onClick={() => { if (window.confirm('确认覆盖当前损坏的数据并恢复示范课程？')) restoreDefaults() }}>恢复默认数据</button>
  </section></main>
}
