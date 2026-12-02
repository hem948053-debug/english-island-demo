import type { AppData } from '../types/app'
import { SCHEMA_VERSION } from '../types/app'
import { QUESTION_TYPES, SKILLS } from '../services/learningEngine/skillEvidence'
import { isLocalDate } from '../services/dateService'
import { checkTextbookUnit, validTextbookWord } from './textbookValidation'
import { policyMastery, requiredSkillsFor, validLearningPolicy } from '../services/learningEngine/learningPolicy'
import type { Word } from '../types/content'
import type { WordSkillProgress } from '../types/progress'

type RecordValue = Record<string, unknown>
const isObject = (value: unknown): value is RecordValue => typeof value === 'object' && value !== null && !Array.isArray(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isNonEmpty = (value: unknown): value is string => isString(value) && value.trim().length > 0
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isNonnegative = (value: unknown): value is number => isNumber(value) && value >= 0
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString)
const optionalString = (value: unknown): boolean => value === undefined || isString(value)
const oneOf = (value: unknown, options: readonly string[]): boolean => isString(value) && options.includes(value)
const unique = (values: string[]): boolean => new Set(values).size === values.length

function validCourse(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.title) && optionalString(value.description)
    && strings(value.unitIds) && unique(value.unitIds) && isBoolean(value.active)
    && isString(value.createdAt) && isString(value.updatedAt)
}

function validUnit(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.courseId) && isNonEmpty(value.title)
    && (value.contentAcknowledgements === undefined || strings(value.contentAcknowledgements))
    && isNonnegative(value.order) && oneOf(value.theme, ['home', 'school', 'animals', 'food', 'colors', 'forest', 'beach', 'travel', 'custom'])
    && strings(value.wordIds) && unique(value.wordIds) && strings(value.sentencePatternIds) && unique(value.sentencePatternIds)
    && oneOf(value.status, ['draft', 'ready']) && strings(value.learningObjectives)
}

function validWord(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.english) && isNonEmpty(value.chinese)
    && (value.learningPolicy === undefined || validLearningPolicy(value.learningPolicy))
    && (value.textbook === undefined || validTextbookWord(value.textbook))
    && ['phonetic', 'example', 'exampleChinese', 'imageMediaId', 'audioMediaId', 'category'].every(key => optionalString(value[key]))
    && (value.wordType === undefined || oneOf(value.wordType, ['noun', 'animal', 'food', 'person', 'school', 'color', 'number', 'verb', 'adjective', 'other']))
    && (value.exampleSource === undefined || oneOf(value.exampleSource, ['auto', 'manual']))
    && isNonEmpty(value.unitId) && isNonnegative(value.order) && isString(value.createdAt) && isString(value.updatedAt)
}

function validPattern(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.unitId) && isNonEmpty(value.template)
    && optionalString(value.chinese) && strings(value.examples) && isNonnegative(value.order)
    && strings(value.compatibleWordTypes) && value.compatibleWordTypes.every(type => ['noun', 'animal', 'food', 'person', 'school', 'color', 'number', 'verb', 'adjective', 'other'].includes(type))
    && isNumber(value.difficulty) && value.difficulty >= 1 && value.difficulty <= 5
}

function validQuestion(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && oneOf(value.type, QUESTION_TYPES)
    && (value.textbook === undefined || isObject(value.textbook) && isNonEmpty(value.textbook.exerciseId) && isNonEmpty(value.textbook.knowledgeId)
      && oneOf(value.textbook.skill, SKILLS) && isNonEmpty(value.textbook.explanation) && optionalString(value.textbook.answerAudioText))
    && (value.phase === undefined || oneOf(value.phase, ['understanding', 'listening', 'spelling', 'application', 'review']))
    && optionalString(value.wordId) && isString(value.prompt) && (value.optionIds === undefined || strings(value.optionIds))
    && isString(value.correctAnswer) && (value.variant === undefined || oneOf(value.variant, ['choice', 'blank', 'visual', 'text', 'listen', 'order']))
    && (value.attempts === undefined || isNonnegative(value.attempts)) && optionalString(value.audioText)
    && (value.slowAudioEnabled === undefined || isBoolean(value.slowAudioEnabled)) && optionalString(value.chineseClue)
    && (value.hintUsed === undefined || isBoolean(value.hintUsed))
    && (value.sentenceScaffold === undefined || oneOf(value.sentenceScaffold, ['bilingual', 'audio', 'context']))
}

function validAnswer(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.questionId) && isString(value.answer)
    && (value.audioEvidence === undefined || validAudio(value.audioEvidence))
    && (value.evidenceStatus === undefined || oneOf(value.evidenceStatus, ['verified', 'unverified-audio']))
    && isBoolean(value.correct) && isString(value.answeredAt) && optionalString(value.wordId)
    && oneOf(value.questionType, QUESTION_TYPES) && oneOf(value.skill, SKILLS)
    && isNumber(value.attemptNumber) && Number.isInteger(value.attemptNumber) && value.attemptNumber >= 1
    && isBoolean(value.hintUsed) && isNonEmpty(value.evidenceId)
    && (value.evidenceSource === undefined || oneOf(value.evidenceSource, ['legacy', 'recorded']))
    && (value.responseTimeMs === undefined || isNonnegative(value.responseTimeMs))
}

function validSession(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.date) && isNonEmpty(value.courseId) && isNonEmpty(value.unitId)
    && (value.audioEvidence === undefined || isObject(value.audioEvidence) && Object.entries(value.audioEvidence).every(([id, entries]) => Array.isArray(entries)
      && entries.length <= 9 && entries.every(entry => validAudio(entry) && isObject(entry) && entry.questionId === id && entry.sessionId === value.id)))
    && (value.textbookSection === undefined || oneOf(value.textbookSection, ['vocabulary', 'communication', 'letters']))
    && (value.targetMinutes === undefined || [5, 10, 15].includes(value.targetMinutes as number))
    && (value.studySeconds === undefined || isNonnegative(value.studySeconds))
    && (value.studySecondsByDate === undefined || isObject(value.studySecondsByDate)
      && Object.entries(value.studySecondsByDate).every(([day, seconds]) => isLocalDate(day) && isNonnegative(seconds))
      && isNumber(value.studySeconds) && Math.abs(Object.values(value.studySecondsByDate).reduce<number>((sum, seconds) => sum + (seconds as number), 0) - value.studySeconds) < 0.01)
    && (value.startingSkills === undefined || isObject(value.startingSkills) && Object.values(value.startingSkills).every(skills => isObject(skills) && SKILLS.every(skill => isNumber(skills[skill]) && skills[skill] >= 0 && skills[skill] <= 5)))
    && (value.skillGains === undefined || isObject(value.skillGains) && SKILLS.every(skill => isNonnegative((value.skillGains as RecordValue)[skill])))
    && (value.unavailableVisualWordIds === undefined || strings(value.unavailableVisualWordIds))
    && isString(value.startedAt) && optionalString(value.completedAt) && optionalString(value.lessonId)
    && oneOf(value.type, ['lesson', 'review', 'practice', 'unit-review']) && oneOf(value.status, ['active', 'completed', 'abandoned'])
    && isBoolean(value.firstTimeLessonCompletion)
    && (value.reward === undefined || isObject(value.reward) && ['stars', 'coins', 'eggGrowth'].every(key => isNonnegative((value.reward as RecordValue)[key])))
    && strings(value.newWordIds) && strings(value.reviewWordIds)
    && oneOf(value.stage, ['learn', 'listen', 'imageWord', 'spell', 'sentence', 'adventure', 'reward', 'hatch', 'completed'])
    && Array.isArray(value.questionPlan) && value.questionPlan.every(validQuestion)
    && isNonnegative(value.currentQuestionIndex) && optionalString(value.currentQuestionId) && Array.isArray(value.answers) && value.answers.every(validAnswer)
    && isNonnegative(value.correctCount) && isNonnegative(value.wrongCount) && isBoolean(value.rewardClaimed)
    && (value.learnIndex === undefined || isNonnegative(value.learnIndex))
    && (value.autoPlayedWordIds === undefined || strings(value.autoPlayedWordIds) && unique(value.autoPlayedWordIds))
    && (value.autoPlayedQuestionIds === undefined || strings(value.autoPlayedQuestionIds) && unique(value.autoPlayedQuestionIds))
    && (value.autoPlayedFeedbackIds === undefined || strings(value.autoPlayedFeedbackIds) && unique(value.autoPlayedFeedbackIds))
    && (value.selectedAnswer === undefined || typeof value.selectedAnswer === 'string')
    && (value.retryQueue === undefined || Array.isArray(value.retryQueue) && value.retryQueue.every((item: unknown) => isObject(item) && isString(item.wordId) && isString(item.sourceQuestionId) && isString(item.questionId) && isNonnegative(item.scheduledIndex) && Number.isInteger(item.scheduledIndex) && isBoolean(item.completed)
      && (item.generation === undefined || isNumber(item.generation) && Number.isInteger(item.generation) && item.generation >= 1)
      && (item.outcome === undefined || oneOf(item.outcome, ['pending', 'correct', 'wrong']))))
    && (value.retryAddedQuestionIds === undefined || strings(value.retryAddedQuestionIds) && unique(value.retryAddedQuestionIds))
    && (value.retryDeferrals === undefined || Array.isArray(value.retryDeferrals) && value.retryDeferrals.every(item => isObject(item) && isString(item.wordId) && isString(item.sourceQuestionId)
      && oneOf(item.reason, ['word-limit', 'session-limit', 'no-alternate-type', 'spacing-unavailable'])))
    && (value.questionFeedback === undefined || oneOf(value.questionFeedback, ['correct', 'retry', 'reveal']))
    && isString(value.createdAt) && isString(value.updatedAt)
}

function validAudio(value: unknown): boolean {
  return isObject(value) && isNonEmpty(value.id) && isNonEmpty(value.text) && isNumber(value.rate) && value.rate > 0
    && optionalString(value.questionId) && optionalString(value.sessionId)
    && oneOf(value.mode, ['auto', 'manual', 'slow']) && oneOf(value.status, ['attempted', 'started', 'completed', 'cancelled', 'failed', 'muted'])
    && isString(value.attemptedAt) && Number.isFinite(Date.parse(value.attemptedAt))
    && optionalString(value.startedAt) && optionalString(value.completedAt) && optionalString(value.reason)
    && (value.source === undefined || oneOf(value.source, ['tts', 'recording']))
    && (value.status !== 'completed' || isString(value.startedAt) && isString(value.completedAt)
      && Number.isFinite(Date.parse(value.startedAt)) && Date.parse(value.startedAt) >= Date.parse(value.attemptedAt) && Date.parse(value.completedAt) >= Date.parse(value.startedAt))
}

export function isAppData(value: unknown): value is AppData {
  if (!isObject(value) || value.schemaVersion !== SCHEMA_VERSION) return false
  if (value.storageRevision !== undefined && (!isNonnegative(value.storageRevision) || !Number.isSafeInteger(value.storageRevision))
    || !optionalString(value.recoveryGeneration)) return false
  if (value.familyFeedback !== undefined && (!Array.isArray(value.familyFeedback) || !value.familyFeedback.every(item => isObject(item)
    && isString(item.date) && isLocalDate(item.date) && oneOf(item.engagement, ['keen', 'okay', 'reluctant'])
    && oneOf(item.difficulty, ['easy', 'just-right', 'hard']) && isString(item.notes) && item.notes.length <= 2000 && isString(item.savedAt))
    || !unique(value.familyFeedback.map(item => (item as RecordValue).date as string)))) return false
  const { courses, units, words, sentencePatterns, wordProgress, userProgress, petState, settings, activeSession } = value
  if (!Array.isArray(courses) || !courses.every(validCourse)
    || !Array.isArray(units) || !units.every(validUnit)
    || !Array.isArray(words) || !words.every(validWord)
    || !Array.isArray(sentencePatterns) || !sentencePatterns.every(validPattern)
    || !isObject(wordProgress) || !isObject(userProgress) || !isObject(petState) || !isObject(settings)) return false
  try { for (const unit of units) if (unit.textbook !== undefined) checkTextbookUnit(unit.textbook, unit.wordIds) } catch { return false }
  if (!isNonnegative(userProgress.coins) || !isNonnegative(userProgress.stars)
    || !strings(userProgress.completedDays) || !strings(userProgress.completedLessonIds) || !strings(userProgress.completedUnitIds)
    || !optionalString(userProgress.activeCourseId) || !optionalString(userProgress.activeUnitId)) return false
  if (!isObject(petState.egg) || !isNonnegative(petState.egg.progress) || !isNonnegative(petState.egg.target)
    || !oneOf(petState.egg.status, ['growing', 'ready', 'hatched']) || !strings(petState.unlockedPetIds)
    || !optionalString(petState.activePetId)) return false
  if (!isBoolean(settings.showPhonetic) || !isBoolean(settings.soundEnabled)
    || settings.studyTargetMinutes !== undefined && ![5, 10, 15].includes(settings.studyTargetMinutes as number)
    || !isNumber(settings.ttsRate) || settings.ttsRate <= 0 || settings.difficultyProfile !== undefined && settings.difficultyProfile !== 'beginner-primary') return false
  if (activeSession !== undefined && !validSession(activeSession)) return false
  if (activeSession !== undefined && isObject(activeSession) && (activeSession.status !== 'active' || activeSession.rewardClaimed)) return false
  if (!Array.isArray(value.sessionHistory) || !value.sessionHistory.every(item => validSession(item) && isObject(item) && item.status !== 'active')
    || !unique(value.sessionHistory.map(item => (item as RecordValue).id as string))
    || isObject(activeSession) && value.sessionHistory.some(item => (item as RecordValue).id === activeSession.id)) return false
  if (!isObject(value.rewardLedger) || !['lessonIds', 'reviewKeys', 'eggDates'].every(key => strings((value.rewardLedger as RecordValue)[key]) && unique((value.rewardLedger as RecordValue)[key] as string[]))) return false
  if (!isObject(value.dailyStats) || !Object.entries(value.dailyStats).every(([date, stats]) => isObject(stats) && stats.date === date
    && (stats.studySeconds === undefined || isNonnegative(stats.studySeconds))
    && ['sessionsCompleted', 'newWordsLearned', 'reviewWordsCompleted', 'questionsCompleted', 'studyMinutes'].every(key => isNonnegative(stats[key])))) return false
  if (!Object.entries(wordProgress).every(([id, progress]) => isObject(progress) && progress.wordId === id
    && isNumber(progress.mastery) && progress.mastery >= 0 && progress.mastery <= 5
    && isNonnegative(progress.correctCount) && isNonnegative(progress.wrongCount)
    && optionalString(progress.lastReviewedAt) && optionalString(progress.nextReviewAt)
    && optionalString(progress.firstLearnedAt) && optionalString(progress.masteryChangeDate) && optionalString(progress.lastWrongAt)
    && (progress.masteryChangeAmount === undefined || isNumber(progress.masteryChangeAmount))
    && (progress.dailyGain === undefined || isNonnegative(progress.dailyGain))
    && (progress.dailyLoss === undefined || isNonnegative(progress.dailyLoss)) && validSkillProgress(progress, words.find(word => word.id === id) as unknown as Word))) return false

  const courseIds = courses.map((course: RecordValue) => course.id as string)
  const unitIds = units.map((unit: RecordValue) => unit.id as string)
  const wordIds = words.map((word: RecordValue) => word.id as string)
  const patternIds = sentencePatterns.map((pattern: RecordValue) => pattern.id as string)
  if (![courseIds, unitIds, wordIds, patternIds].every(unique)) return false
  const courseMap = new Map(courses.map((course: RecordValue) => [course.id, course]))
  const unitMap = new Map(units.map((unit: RecordValue) => [unit.id, unit]))
  const wordMap = new Map(words.map((word: RecordValue) => [word.id, word]))
  const patternMap = new Map(sentencePatterns.map((pattern: RecordValue) => [pattern.id, pattern]))
  if (!courses.every((course: RecordValue) => (course.unitIds as string[]).every(id => unitMap.get(id)?.courseId === course.id))) return false
  if (!units.every((unit: RecordValue) => courseMap.has(unit.courseId)
    && (unit.wordIds as string[]).every(id => wordMap.get(id)?.unitId === unit.id)
    && (unit.sentencePatternIds as string[]).every(id => patternMap.get(id)?.unitId === unit.id))) return false
  if (!words.every((word: RecordValue) => unitMap.has(word.unitId) && (unitMap.get(word.unitId)?.wordIds as string[]).includes(word.id as string))) return false
  if (!sentencePatterns.every((pattern: RecordValue) => unitMap.has(pattern.unitId)
    && (unitMap.get(pattern.unitId)?.sentencePatternIds as string[]).includes(pattern.id as string))) return false
  if (!Object.keys(wordProgress).every(id => wordMap.has(id))) return false
  if (userProgress.activeCourseId !== undefined && !courseMap.has(userProgress.activeCourseId)) return false
  if (userProgress.activeUnitId !== undefined && !unitMap.has(userProgress.activeUnitId)) return false
  if (activeSession !== undefined && isObject(activeSession)
    && (!courseMap.has(activeSession.courseId) || !unitMap.has(activeSession.unitId))) return false
  return true
}

function validSkillProgress(progress: RecordValue, word?: Word): boolean {
  if (progress.testedSkills !== undefined && (!strings(progress.testedSkills) || !unique(progress.testedSkills) || !progress.testedSkills.every(skill => SKILLS.includes(skill as typeof SKILLS[number])))) return false
  const schedule = progress.reviewSchedule
  if (schedule !== undefined && (!isObject(schedule) || !isNumber(schedule.intervalDays) || !Number.isInteger(schedule.intervalDays) || schedule.intervalDays < 1 || schedule.intervalDays > 30
    || !['successStreak', 'lapses'].every(key => isNonnegative(schedule[key]) && Number.isInteger(schedule[key]))
    || schedule.lastSuccessDate !== undefined && (!isString(schedule.lastSuccessDate) || !isLocalDate(schedule.lastSuccessDate)))) return false
  if (progress.mistakes !== undefined && (!isObject(progress.mistakes) || !Object.entries(progress.mistakes).every(([skill, error]) => SKILLS.includes(skill as typeof SKILLS[number])
    && isObject(error) && isNumber(error.errorCount) && Number.isInteger(error.errorCount) && error.errorCount >= 1
    && isString(error.lastWrongAt) && isLocalDate(error.lastWrongAt) && strings(error.successfulReviewDays) && unique(error.successfulReviewDays)
    && error.successfulReviewDays.every(day => isLocalDate(day) && day > (error.lastWrongAt as string)) && isBoolean(error.resolved)
    && (!error.resolved || error.successfulReviewDays.length >= 2)))) return false
  if (!SKILLS.every(skill => isNumber(progress[skill]) && progress[skill] >= 0 && progress[skill] <= 5)
    || !isNumber(progress.overallMastery) || Math.abs(progress.overallMastery - ((progress.meaning as number) * 0.3 + (progress.listening as number) * 0.3 + (progress.spelling as number) * 0.2 + (progress.sentence as number) * 0.2)) > 0.00011
    || !oneOf(progress.stage, ['introduced', 'recognizing', 'recalling', 'producing', 'mastered'])
    || !optionalString(progress.firstSeenAt) || !strings(progress.successfulDays) || !unique(progress.successfulDays) || !progress.successfulDays.every(isLocalDate)
    || !strings(progress.processedEvidenceIds) || !unique(progress.processedEvidenceIds)
    || progress.legacyMastery !== undefined && (!isNumber(progress.legacyMastery) || progress.legacyMastery < 0 || progress.legacyMastery > 5)
    || !Array.isArray(progress.recentErrors) || !progress.recentErrors.every(item => isObject(item) && isNonEmpty(item.evidenceId) && isNonEmpty(item.questionId)
      && oneOf(item.skill, SKILLS) && isString(item.date) && isLocalDate(item.date) && isNumber(item.attemptNumber) && Number.isInteger(item.attemptNumber) && item.attemptNumber >= 1 && isBoolean(item.hintUsed) && isString(item.answeredAt))
    || !isObject(progress.dailySkillEvidence)) return false
  if (progress.stage === 'mastered' && (policyMastery(progress as unknown as WordSkillProgress, word) < 4 || progress.successfulDays.length < 3 || !requiredSkillsFor(word).every(skill => (progress[skill] as number) >= 3))) return false
  return Object.entries(progress.dailySkillEvidence).every(([date, ledger]) => isLocalDate(date) && isObject(ledger)
    && isObject(ledger.gain) && isObject(ledger.loss) && SKILLS.every(skill => isNonnegative((ledger.gain as RecordValue)[skill]) && ((ledger.gain as RecordValue)[skill] as number) <= 1.5
      && isNonnegative((ledger.loss as RecordValue)[skill]) && ((ledger.loss as RecordValue)[skill] as number) <= 1)
    && strings(ledger.failedSkills) && unique(ledger.failedSkills) && ledger.failedSkills.every(skill => SKILLS.includes(skill as typeof SKILLS[number])))
}
