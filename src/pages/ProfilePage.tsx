import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Coins, Settings, Star } from 'lucide-react'
import { useGameStore } from '../store/useGameStore'
import { PetEgg, WhitePet } from '../components/rewards/PetArt'
import { BottomNav } from '../components/BottomNav'
import '../island.css'
import { studyAnalytics } from '../services/learningEngine/studyAnalytics'
import { STUDY_MODES, type StudyMinutes } from '../services/learningEngine/learningBudget'
import { localDate } from '../services/dateService'

export function ProfilePage() {
  const data = useGameStore(state => state.data)
  const updateData = useGameStore(state => state.updateData)
  const navigate = useNavigate()
  const today = localDate()
  const analytics = data ? studyAnalytics(data, today) : undefined
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [parentOpen, setParentOpen] = useState(false)
  const [settingError, setSettingError] = useState('')
  const changeSetting = (settings: { showPhonetic: boolean } | { soundEnabled: boolean } | { studyTargetMinutes: StudyMinutes }) => {
    try { updateData(current => ({ ...current, settings: { ...current.settings, ...settings } })); setSettingError('') }
    catch (cause) { setSettingError(cause instanceof Error ? cause.message : '设置无法保存') }
  }
  const startHold = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { timer.current = null; navigate('/admin') }, 2000)
  }
  const stopHold = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }

  const egg = data?.petState.egg
  return <main className="island-page island-profile voyage-profile">
    <header className="island-section-header"><button type="button" onClick={() => navigate('/')} aria-label="返回首页"><ChevronLeft size={24} /></button><h1>我的</h1></header>
    {analytics && <section className="voyage-profile-section" aria-labelledby="voyage-stats">
      <h2 id="voyage-stats">学习记录</h2>
      <dl className="voyage-learning-stats">
        <div><dt>今天</dt><dd>{data?.dailyStats[today]?.sessionsCompleted ?? 0} 次 · {Math.round(analytics.todayStudySeconds / 60)} 分钟</dd></div>
        <div><dt>累计</dt><dd>{analytics.completedSessions} 次 · {Math.round(analytics.studySeconds / 60)} 分钟</dd></div>
        <div><dt>已掌握</dt><dd>{analytics.masteredWordIds.length} 词</dd></div>
        <div><dt>待巩固</dt><dd>{analytics.weakWordIds.length} 词</dd></div>
      </dl>
    </section>}
    <section className="voyage-profile-section voyage-rewards" aria-label="小岛奖励">
      <div className="voyage-pet-art">{egg?.status === 'hatched' ? <WhitePet /> : <PetEgg progress={egg?.progress ?? 0} target={egg?.target ?? 7} />}</div>
      <div className="voyage-reward-info">
        <h2>{egg?.status === 'hatched' ? '小白' : '宠物蛋'}</h2>
        {egg?.status !== 'hatched' && <p>成长 {egg?.progress ?? 0} / {egg?.target ?? 7}</p>}
        <div className="voyage-currency">
          <span><Star size={17} aria-hidden="true" />{data?.userProgress.stars ?? 0} 星星</span>
          <span><Coins size={17} aria-hidden="true" />{data?.userProgress.coins ?? 0} 金币</span>
        </div>
      </div>
    </section>
    <section className="island-settings"><div className="island-settings-title"><Settings size={21} /><h2>学习设置</h2></div>
      <label className="island-setting-row"><span>每次学习</span><select className="voyage-select" value={data?.settings.studyTargetMinutes ?? 10} disabled={!!data?.activeSession} onChange={event => {
        const mode = STUDY_MODES.find(item => String(item.minutes) === event.target.value)
        if (mode) changeSetting({ studyTargetMinutes: mode.minutes })
      }}>{STUDY_MODES.map(mode => <option key={mode.minutes} value={mode.minutes}>{mode.minutes} 分钟</option>)}</select></label>
      <label className="island-setting-row"><span>显示音标</span><input type="checkbox" role="switch" checked={data?.settings.showPhonetic ?? false} onChange={event => changeSetting({ showPhonetic: event.target.checked })} /><i aria-hidden="true" /></label>
      <label className="island-setting-row"><span>播放声音</span><input type="checkbox" role="switch" checked={data?.settings.soundEnabled ?? true} onChange={event => changeSetting({ soundEnabled: event.target.checked })} /><i aria-hidden="true" /></label>
      {settingError && <p className="form-error" role="alert">{settingError}</p>}
      <button className="island-parent-entry" onClick={() => setParentOpen(true)}>家长设置 <ChevronRight size={19} /></button>
    </section>
    {parentOpen && <div className="dialog-backdrop" role="presentation"><div className="dialog" role="dialog" aria-modal="true" aria-label="家长设置"><h2>家长设置</h2><p>长按下方按钮 2 秒进入内容管理。</p><div className="dialog-actions"><button onClick={() => setParentOpen(false)}>返回</button><button className="accent" onPointerDown={startHold} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold} onKeyDown={event => { if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) startHold() }} onKeyUp={stopHold}>长按进入</button></div></div></div>}
    <BottomNav active="profile" />
  </main>
}
