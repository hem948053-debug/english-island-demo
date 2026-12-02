import type { AppData, FamilyFeedback } from '../types/app'
import { addLocalDays, isLocalDate, localDate } from './dateService'
import { studyAnalytics } from './learningEngine/studyAnalytics'
import { SKILLS } from './learningEngine/skillEvidence'
import type { Skill } from '../types/progress'
import type { AnswerRecord, LearningSession } from '../types/learning'
import { requiresAudioEvidence, validAudioEvidence } from './learningEngine/audioEvidence'

type ReportEvidence = 'verified' | 'unverified-audio' | 'unknown'
function reportEvidence(data: AppData, session: LearningSession, answer: AnswerRecord): ReportEvidence {
  if (answer.evidenceStatus === 'unverified-audio') return 'unverified-audio'
  const question = session.questionPlan.find(item => item.id === answer.questionId)
  // Older correct choices are still raw history, not newly attested hearing evidence.
  if (answer.evidenceSource === 'legacy' || answer.evidenceStatus !== 'verified' || !question) return 'unknown'
  if (requiresAudioEvidence(question)) {
    const text = question.audioText ?? data.words.find(word => word.id === question.wordId)?.english
    return validAudioEvidence(answer.audioEvidence, question.id, text, session.id) ? 'verified' : 'unverified-audio'
  }
  return 'verified'
}

function evidenceCounts(entries: { answer: AnswerRecord; evidence: ReportEvidence }[]) {
  return { attempts: entries.length, errors: entries.filter(item => !item.answer.correct).length,
    verifiedAttempts: entries.filter(item => item.evidence === 'verified').length,
    verifiedErrors: entries.filter(item => item.evidence === 'verified' && !item.answer.correct).length,
    unverifiedAudioAttempts: entries.filter(item => item.evidence === 'unverified-audio').length,
    unknownEvidenceAttempts: entries.filter(item => item.evidence === 'unknown').length }
}

export function familyTestReport(data: AppData, date: string) {
  if (!isLocalDate(date)) throw new Error('请选择有效日期')
  const history = [...data.sessionHistory, ...(data.activeSession ? [data.activeSession] : [])]
  const entries = [...new Map(history.flatMap(session => session.answers.filter(answer => localDate(new Date(answer.answeredAt)) === date)
    .map(answer => [answer.evidenceId, { answer, evidence: reportEvidence(data, session, answer) }] as const))).values()]
  const words = new Map(data.words.map(word => [word.id, word]))
  const wrongWords = new Map<string, { wordId: string; english: string; chinese: string; errors: number; verifiedErrors: number; unverifiedAudioErrors: number; unknownEvidenceErrors: number; skills: Skill[] }>()
  for (const { answer, evidence } of entries.filter(({ answer }) => !answer.correct && answer.wordId)) {
    const word = words.get(answer.wordId!)
    const item = wrongWords.get(answer.wordId!) ?? { wordId: answer.wordId!, english: word?.english ?? '已删除的词', chinese: word?.chinese ?? '', errors: 0, verifiedErrors: 0, unverifiedAudioErrors: 0, unknownEvidenceErrors: 0, skills: [] }
    item.errors++
    if (evidence === 'verified') item.verifiedErrors++
    else if (evidence === 'unverified-audio') item.unverifiedAudioErrors++
    else item.unknownEvidenceErrors++
    if (!item.skills.includes(answer.skill)) item.skills.push(answer.skill)
    wrongWords.set(item.wordId, item)
  }
  const difficulties = SKILLS.map(skill => ({ skill, ...evidenceCounts(entries.filter(item => item.answer.skill === skill)) }))
    .filter(item => item.attempts).sort((a, b) => b.errors / b.attempts - a.errors / a.attempts || b.errors - a.errors)
  const analytics = studyAnalytics(data, date)
  const sessions = history.filter(session => session.studySecondsByDate?.[date] !== undefined
    || localDate(new Date(session.completedAt ?? session.startedAt)) === date).map(session => ({ id: session.id, type: session.type,
      completed: session.status === 'completed', seconds: session.studySecondsByDate?.[date] ?? (session.studySeconds ?? Math.max(0, Math.round((Date.parse(session.completedAt ?? session.startedAt) - Date.parse(session.startedAt)) / 1000))),
      targetMinutes: session.targetMinutes ?? 10 }))
  return { date, sessions, sessionCount: Math.max(sessions.length, data.dailyStats[date]?.sessionsCompleted ?? 0),
    studySeconds: analytics.todayStudySeconds, newWordIds: data.words.filter(word => (data.wordProgress[word.id]?.firstSeenAt ?? data.wordProgress[word.id]?.firstLearnedAt) === date).map(word => word.id),
    masteredWordIds: analytics.masteredWordIds, weakWordIds: analytics.weakWordIds, wrongWords: [...wrongWords.values()].sort((a, b) => b.errors - a.errors || a.english.localeCompare(b.english)),
    difficulties, answerEvidence: evidenceCounts(entries), feedback: data.familyFeedback?.find(item => item.date === date) }
}

export function familyTestWeek(data: AppData, endDate: string) {
  return Array.from({ length: 7 }, (_, index) => familyTestReport(data, addLocalDays(endDate, index - 6)))
}

export function saveFamilyFeedback(data: AppData, input: Omit<FamilyFeedback, 'savedAt'>): AppData {
  if (!isLocalDate(input.date) || !['keen', 'okay', 'reluctant'].includes(input.engagement)
    || !['easy', 'just-right', 'hard'].includes(input.difficulty) || input.notes.length > 2000) throw new Error('测试反馈格式不正确')
  return { ...data, familyFeedback: [...(data.familyFeedback ?? []).filter(item => item.date !== input.date), { ...input, notes: input.notes.trim(), savedAt: new Date().toISOString() }] }
}
