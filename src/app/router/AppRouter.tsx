import { useEffect, useState, useSyncExternalStore } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { FoundationPage } from '../../pages/FoundationPage'
import { ProfilePage } from '../../pages/ProfilePage'
import { StudyPage } from '../../pages/StudyPage'
import { WordbookPage } from '../../pages/WordbookPage'
import { RecoveryPage } from '../../pages/RecoveryPage'
import { ContentManagerPage } from '../../pages/admin/ContentManagerPage'
import { useGameStore } from '../../store/useGameStore'
import { writerCoordinator } from '../../services/writerCoordinator'
import { browserRecoveryStatus } from '../../services/backupService'
import { downloadText } from '../../services/downloadService'

function SaveStatus() {
  const writer = useSyncExternalStore(writerCoordinator.subscribe, writerCoordinator.getState)
  const { saveError, pendingData, retrySave } = useGameStore()
  const recovery = browserRecoveryStatus()
  if (writer === 'writer' && !saveError && (!recovery || recovery.committed || recovery.journal.phase === 'rolled-back')) return null
  const downloadPending = async () => {
    if (!pendingData) return
    try { await downloadText(JSON.stringify(pendingData, null, 2), 'English-Island-unsaved-structure.json') }
    catch (cause) { window.alert(cause instanceof Error ? cause.message : '副本保存失败，未保存内容仍保留') }
  }
  return <aside className="save-status" role="alert">
    {writer !== 'writer' && <p>{writer === 'unsupported' ? '此浏览器无法提供安全写入锁，当前只读。请使用新版浏览器并通过 HTTPS 打开。' : '另一页面正在使用英语小岛，当前只读。关闭另一页面后再重载。'}</p>}
    {saveError && <p>尚未保存：{saveError}。未保存更改保留在本页内存，刷新会丢失。</p>}
    {recovery && !recovery.committed && recovery.journal.phase !== 'rolled-back' && <p>上次恢复未完成，当前仍使用恢复前版本。可在家长设置重新选择备份。</p>}
    {writer === 'writer' && saveError && <button onClick={retrySave}>重试保存</button>}
    {pendingData && <button onClick={downloadPending}>保存未提交副本（不含媒体）</button>}
    <button onClick={() => { if (!pendingData || window.confirm('确认放弃本页未保存更改并重新载入？')) location.reload() }}>重新载入</button>
  </aside>
}

function BootApp() {
  const hydrate = useGameStore(state => state.hydrate)
  const storageError = useGameStore(state => state.storageError)
  const [ready, setReady] = useState(false)
  useEffect(() => { let active = true; void writerCoordinator.acquire().then(() => { if (active) { hydrate(); setReady(true) } }); return () => { active = false } }, [hydrate])
  if (!ready) return <p role="status">正在安全打开学习记录…</p>
  if (storageError) return <><SaveStatus /><RecoveryPage /></>
  return <><SaveStatus /><Routes>
    <Route path="/" element={<FoundationPage />} />
    <Route path="/my" element={<ProfilePage />} />
    <Route path="/wordbook" element={<WordbookPage />} />
    <Route path="/study" element={<StudyPage />} />
    <Route path="/admin" element={<ContentManagerPage />} />
    <Route path="*" element={<FoundationPage />} />
  </Routes></>
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <BootApp />
    </BrowserRouter>
  )
}
