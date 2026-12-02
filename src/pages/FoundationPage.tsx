import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, CaseSensitive, Compass, MessagesSquare, RotateCcw } from 'lucide-react'
import { BottomNav } from '../components/BottomNav'
import { RestSuggestion } from '../components/learning/RestSuggestion'
import { TextbookPractice } from '../components/learning/TextbookPractice'
import { VoyageDialog } from '../components/learning/VoyageDialog'
import { localDate } from '../services/dateService'
import type { SessionRequest } from '../services/learningPlanner'
import { lessonContentBlockers } from '../services/learningEngine/contentValidator'
import { learningRecommendation } from '../services/learningEngine/recommendationEngine'
import { buildTextbookQuestions } from '../services/learningEngine/textbookQuestions'
import { prepareToday } from '../services/sessionService'
import { beginVerifiedSession } from '../services/verifiedSessionService'
import { useGameStore } from '../store/useGameStore'
import '../island.css'
import '../voyage.css'

const unitPrefix = /^Unit\s+(\d+)\s*/i

export function FoundationPage() {
  const { data, persisted, homeUnitId, selectHomeUnit, updateData } = useGameStore()
  const navigate = useNavigate()
  const [panel, setPanel] = useState<'review' | 'dialogue' | null>(null)
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState('')

  if (!data) return <main className="island-page"><p role="status">正在打开学习记录…</p><BottomNav active="home" /></main>

  const today = localDate()
  const session = data.activeSession
  const course = data.courses.find(item => item.id === data.userProgress.activeCourseId && item.active) ?? data.courses.find(item => item.active)
  const units = (course?.unitIds ?? []).flatMap(id => data.units.filter(unit => unit.id === id && unit.courseId === course?.id && unit.status === 'ready'))
  const selectedUnit = units.find(unit => unit.id === homeUnitId)
  const recommendation = learningRecommendation(data, today)
  const recommendedPlan = !session && !selectedUnit && recommendation.primary
    ? prepareToday(data, today, recommendation.primary.request) : null
  const unit = data.units.find(item => item.id === session?.unitId) ?? selectedUnit
    ?? units.find(item => item.id === recommendedPlan?.unitId)
    ?? units.find(item => item.id === data.userProgress.activeUnitId) ?? units[0]
  const unitId = unit?.id
  const quickReview: SessionRequest = { type: 'review' }
  const unitReview: SessionRequest = { type: 'unit-review', unitId }
  const freePractice: SessionRequest = { type: 'practice', unitId }
  const hasQuickReview = !session && !!prepareToday(data, today, quickReview)
  const hasUnitReview = !session && !!unitId && !!prepareToday(data, today, unitReview)
  const hasFreePractice = !session && !!unitId && !!prepareToday(data, today, freePractice)
  const sections = unit && unitId && unit.textbook ? (['vocabulary', 'communication', 'letters'] as const)
    .filter(section => buildTextbookQuestions(data, unitId, section).length) : []
  const hasDialogues = !!unit?.textbook?.dialogues.length
  const hasCommunicationPractice = sections.includes('communication')
  const communication: SessionRequest = { type: 'practice', unitId, textbookSection: 'communication' }
  const onUnitLesson: SessionRequest = { type: 'lesson', unitId, lessonScope: 'unit' }
  const unitPlan = selectedUnit && !session ? prepareToday(data, today, onUnitLesson) : null
  const unitNeedsReview = !!unitPlan && !!lessonContentBlockers(data, unitPlan.unitId, unitPlan.newWordIds).length
  const primary: { request: SessionRequest; label: string } | undefined = session ? { request: {}, label: '继续学习' }
    : selectedUnit ? (unitPlan && !unitNeedsReview ? { request: onUnitLesson, label: '开始学习' }
      : hasUnitReview ? { request: unitReview, label: '复习本单元' } : undefined)
    : recommendation.primary && { request: recommendation.primary.request,
      label: recommendation.primary.kind === 'continue-new' ? '开始学习' : recommendation.primary.label }
  const nextNew = !selectedUnit && !session ? recommendation.alternatives.find(item => item.kind === 'continue-new') : undefined
  const hasVocabularyPractice = sections.includes('vocabulary')
  const showQuickReview = hasQuickReview && primary?.request.type !== 'review'
  const showUnitReview = hasUnitReview && !(primary?.request.type === 'unit-review' && primary.request.unitId === unitId)
  const showFreePractice = hasFreePractice && !(primary?.request.type === 'practice' && primary.request.unitId === unitId)
  const showReview = !session && (showQuickReview || showUnitReview || showFreePractice || hasVocabularyPractice || !!nextNew)
  const unitNumber = unit?.title.match(unitPrefix)?.[1]

  async function start(request: SessionRequest = {}) {
    const current = useGameStore.getState().data
    if (!current || starting) return
    setStarting(true)
    setStartError('')
    try {
      const next = await beginVerifiedSession(current, today, request)
      if (useGameStore.getState().data !== current) return
      if (!next.activeSession) { setStartError('暂时没有可用练习。'); return }
      updateData(() => next)
      navigate('/study')
    } catch (cause) { setStartError(cause instanceof Error ? cause.message : '无法保存学习进度') }
    finally { setStarting(false) }
  }

  function pickUnit(id: string) {
    selectHomeUnit(id)
    setPanel(null)
    setStartError('')
  }

  return <main className="island-page island-home voyage-home">
    <header className="voyage-header">
      <div className="voyage-brand"><span className="voyage-brand-icon"><Compass size={19} aria-hidden="true" /></span><span>英语小岛</span></div>
      {showReview && <button className="voyage-text-button" type="button" onClick={() => { setStartError(''); setPanel('review') }}><RotateCcw size={17} aria-hidden="true" />复习</button>}
    </header>

    {units.length > 0 && <div className={`voyage-route${units.length > 3 ? ' voyage-route-list' : ''}`}>
      {units.length > 3 ? <label className="voyage-picker">选择学习单元<select value={unitId ?? ''} disabled={!!session || starting} onChange={event => pickUnit(event.target.value)}>
        {units.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label> : <div className="voyage-stations" role="group" aria-label="选择学习单元" style={{ gridTemplateColumns: `repeat(${units.length}, minmax(0, 1fr))` }}>
        {units.map(item => {
          const current = item.id === unitId
          const number = item.title.match(unitPrefix)?.[1] ?? item.order + 1
          return <button key={item.id} className="voyage-station" type="button" aria-label={item.title} aria-pressed={current} disabled={starting || !!session && !current} onClick={() => pickUnit(item.id)}>
            <span className="voyage-station-number">{number}</span><span className="voyage-station-label">{`第 ${number} 单元`}</span>
          </button>
        })}
      </div>}
    </div>}

    <section className="voyage-learning" aria-labelledby="voyage-title">
      {unitNumber && <div className="voyage-unit-label">Unit {unitNumber}</div>}
      <h1 id="voyage-title">{unit ? unit.title.replace(unitPrefix, '').trim() || unit.title : '学习课程'}</h1>
      {primary ? recommendation.restSuggested && !session
        ? <RestSuggestion busy={starting} onContinue={() => start(primary.request)} />
        : <button className="island-primary voyage-start" type="button" disabled={starting} onClick={() => start(primary.request)}>{starting ? '准备中…' : primary.label}<ArrowRight size={20} aria-hidden="true" /></button>
        : <p className="voyage-empty">{unitNeedsReview || recommendation.needsContentReview && !selectedUnit
          ? '请家长检查本单元教材。' : unit ? '本单元暂无可用练习。' : '请在家长设置中准备课程。'}</p>}
      {startError && !panel && <p className="storage-warning" role="alert">{startError}</p>}
    </section>

    {unit && <div className="voyage-shortcuts" role="group" aria-label="本单元教材">
      <Link to={`/wordbook?${new URLSearchParams({ unit: unit.id })}`}><BookOpen size={20} aria-hidden="true" />词汇</Link>
      {(hasDialogues || hasCommunicationPractice) && <button type="button" disabled={starting || !!session && !hasDialogues}
        onClick={() => {
          if (hasDialogues) { setStartError(''); setPanel('dialogue') }
          else void start(communication)
        }}><MessagesSquare size={20} aria-hidden="true" />对话</button>}
      {sections.includes('letters') && <button type="button" disabled={!!session || starting} onClick={() => start({ type: 'practice', unitId, textbookSection: 'letters' })}><CaseSensitive size={22} aria-hidden="true" />字母</button>}
    </div>}

    {panel === 'review' && <VoyageDialog title="复习" onClose={() => setPanel(null)}>
      <div className="session-next-actions">
        {showQuickReview && <button type="button" className="session-secondary" disabled={starting} onClick={() => start(quickReview)}>快速复习</button>}
        {showUnitReview && <button type="button" className="session-secondary" disabled={starting} onClick={() => start(unitReview)}>本单元复习</button>}
        {showFreePractice && <button type="button" className="session-secondary" disabled={starting} onClick={() => start(freePractice)}>自由练习</button>}
        {hasVocabularyPractice && <button type="button" className="session-secondary" disabled={starting} onClick={() => start({ type: 'practice', unitId, textbookSection: 'vocabulary' })}>词汇听辨</button>}
        {nextNew && <button type="button" className="session-secondary" disabled={starting} onClick={() => start(nextNew.request)}>{nextNew.label}</button>}
      </div>
      {startError && <p role="alert" className="storage-warning">{startError}</p>}
    </VoyageDialog>}
    {panel === 'dialogue' && unit && hasDialogues && <TextbookPractice key={unit.id} unit={unit} settings={data.settings} onClose={() => setPanel(null)}
      onPractice={!session && hasCommunicationPractice ? () => start(communication) : undefined}
      busy={starting} startError={startError} />}
    {!persisted && <p className="storage-warning" role="status">当前无法保存进度。</p>}
    <BottomNav active="home" />
  </main>
}
