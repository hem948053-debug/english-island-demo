import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, Search, Star, Volume2 } from 'lucide-react'
import { WordVisual } from '../components/learning/WordVisual'
import { BottomNav } from '../components/BottomNav'
import { cancelSpeech, playWord } from '../services/audioService'
import { localDate } from '../services/dateService'
import { useGameStore } from '../store/useGameStore'
import { wordStars } from '../services/learningEngine/sessionSummary'
import { quickReviewWordIds } from '../services/learningEngine/sessionPlanner'
import { beginVerifiedSession } from '../services/verifiedSessionService'
import type { AppData } from '../types/app'
import type { Unit } from '../types/content'
import '../island.css'

export function WordbookPage() {
  const data = useGameStore(state => state.data)
  const [search] = useSearchParams()
  if (!data) return <main className="island-page"><p role="status">正在打开单词本…</p></main>
  const activeCourse = data.courses.find(item => item.id === data.userProgress.activeCourseId && item.active) ?? data.courses.find(item => item.active)
  const unitIds = new Set(activeCourse?.unitIds ?? [])
  const unit = data.units.find(item => item.id === search.get('unit') && unitIds.has(item.id) && item.courseId === activeCourse?.id && item.status === 'ready')
  return <WordbookContent key={unit?.id ?? ''} data={data} unit={unit} unitIds={unitIds} />
}

function WordbookContent({ data, unit, unitIds }: { data: AppData; unit?: Unit; unitIds: Set<string> }) {
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'all' | 'learned' | 'review'>(unit ? 'all' : 'review')
  const [query, setQuery] = useState('')
  const [audioError, setAudioError] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [starting, setStarting] = useState(false)
  useEffect(() => () => cancelSpeech(), [])
  const date = localDate()
  const pool = data.words.filter(word => unit ? word.unitId === unit.id : unitIds.has(word.unitId))
  const reviewIds = new Set(quickReviewWordIds(data, date, pool))
  const term = query.trim().toLocaleLowerCase()
  const words = pool.filter(word => (filter === 'all' ? true : filter === 'learned' ? Boolean(data.wordProgress[word.id]?.firstSeenAt || data.wordProgress[word.id]?.firstLearnedAt) : reviewIds.has(word.id)) && `${word.english} ${word.chinese}`.toLocaleLowerCase().includes(term))
  const learnedIds = words.filter(word => data.wordProgress[word.id]?.firstSeenAt || data.wordProgress[word.id]?.firstLearnedAt).map(word => word.id)
  async function reviewWords() {
    if (starting) return
    setStarting(true)
    setReviewError('')
    try {
      const next = await beginVerifiedSession(data, date, { type: 'review', unitId: unit?.id, wordIds: learnedIds })
      if (useGameStore.getState().data !== data) return
      if (!next.activeSession) throw new Error('这些词暂时没有可用练习，请家长检查教材。')
      useGameStore.getState().updateData(() => next)
      navigate('/study')
    } catch (cause) { setReviewError(cause instanceof Error ? cause.message : '暂时无法开始复习') }
    finally { setStarting(false) }
  }
  async function speak(word: typeof words[number]) {
    setAudioError('')
    try {
      const result = await playWord(word, data.settings)
      if (result.status === 'muted') setAudioError('声音已关闭。可在「我的」中打开。')
    } catch (cause) { setAudioError(cause instanceof Error ? cause.message : '暂时无法播放声音') }
  }
  return <main className="island-page island-wordbook voyage-wordbook">
    <header className="island-section-header"><button type="button" onClick={() => navigate('/')} aria-label="返回首页"><ChevronLeft size={24} /></button><h1>{unit ? '本单元词汇' : '单词本'}</h1></header>
    {unit && <p className="voyage-wordbook-unit">{unit.title}</p>}
    <label className="wordbook-search"><Search size={19} aria-hidden="true" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="查找单词或表达" placeholder="找单词或表达" /></label>
    <div className="island-wordbook-filters" role="group" aria-label="筛选单词">
      {([['all', '全部'], ['learned', '学过的'], ['review', '待复习']] as const).map(([value, label]) =>
        <button type="button" key={value} className={filter === value ? 'active' : ''} aria-pressed={filter === value} onClick={() => { setReviewError(''); setFilter(value) }}>{label}</button>)}
    </div>
    {(learnedIds.length > 0 || data.activeSession) && <button type="button" className="wordbook-review-button" disabled={starting} onClick={reviewWords}>{starting ? '准备中…' : data.activeSession ? '继续这次学习' : '复习学过的词'}</button>}
    {reviewError && <p role="alert" className="storage-warning">{reviewError}</p>}
    {audioError && <p role="status" className="lesson-audio-error">{audioError}</p>}
    <div className="island-wordbook-list">{words.map(word => {
      const learned = Boolean(data.wordProgress[word.id]?.firstLearnedAt)
      const stars = wordStars(data, word.id, date)
      return <div className="island-wordbook-item" key={word.id}><WordVisual word={word} hideIfMissing /><div className="island-wordbook-copy"><strong>{word.english}</strong>{data.settings.showPhonetic && word.phonetic && <small>{word.phonetic}</small>}<span>{word.chinese}</span>{learned && <div className="island-mastery" aria-label={`掌握程度 ${stars} 颗星`}>{Array.from({ length: 5 }, (_, index) => <Star key={index} size={13} fill={index < stars ? 'currentColor' : 'none'} aria-hidden="true" />)}</div>}</div><button type="button" className="island-wordbook-speak" aria-label={`播放 ${word.english}`} onClick={() => void speak(word)}><Volume2 size={20} aria-hidden="true" /></button></div>
    })}{words.length === 0 && <div className="island-empty"><p>{term ? '没有找到匹配的词。' : filter === 'review' ? '暂时没有待复习的词。' : filter === 'learned' ? '还没有学过的词。' : '这里还没有单词。'}</p></div>}</div>
    <BottomNav active="wordbook" />
  </main>
}
