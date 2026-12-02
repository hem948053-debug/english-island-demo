import { Check, RotateCcw } from 'lucide-react'
import type { AudioEvidence, Question } from '../../types/learning'
import type { Word } from '../../types/content'
import { WordVisual } from './WordVisual'
import { AudioButton } from './AudioButton'
import { sentenceSupports, sentenceTargetForm } from '../../services/learningEngine/sentenceEngine'

export type AnswerState = 'default' | 'selected' | 'correct' | 'wrong' | 'disabled'

export function answerState(option: string, selected: string | null, correctAnswer: string, feedback?: 'correct' | 'retry' | 'reveal'): AnswerState {
  if (feedback === 'correct' || feedback === 'reveal') {
    if (option === correctAnswer) return 'correct'
    if (option === selected) return 'wrong'
    return 'disabled'
  }
  if (feedback === 'retry') return option === selected ? 'wrong' : 'default'
  return option === selected ? 'selected' : 'default'
}

export function AnswerCard({ question, words, selected, feedback, onSelect, onAudio, onSlowAudio, audioStatus, hidePromptAudio }: {
  question: Question; words: Word[]; selected: string | null; feedback?: 'correct' | 'retry' | 'reveal'; onSelect: (value: string) => void;
  onAudio: () => void; onSlowAudio: () => void; audioStatus?: AudioEvidence['status']; hidePromptAudio?: boolean
}) {
  const target = words.find(item => item.id === question.wordId)
  const letterOrder = question.type === 'letter-order' || question.type === 'textbook-order'
  const spellingQuestion = ['spell', 'missing-letter', 'missing-letters', 'letter-order', 'full-spelling'].includes(question.type)
  const visualAnswers = question.type === 'listen-image' || question.type === 'adventure' && question.variant === 'visual'
  const audioQuestion = question.type === 'listen-image' || question.type === 'listen-word' || question.type === 'sentence' && question.variant === 'listen' || question.type === 'adventure' && question.variant === 'visual' || !!question.textbook && question.variant === 'listen'
  const imageQuestion = question.type === 'image-word' || spellingQuestion || question.type === 'sentence' && (question.variant === 'blank' || question.variant === 'order') || question.type === 'adventure' && question.variant === 'blank'
  let ordered: string[] = []
  if (question.variant === 'order' && selected) {
    try { const parsed: unknown = JSON.parse(selected); if (Array.isArray(parsed) && parsed.every(item => typeof item === 'string')) ordered = parsed }
    catch { /* Old or incomplete selections start empty. */ }
  }
  const sentenceBlank = question.type === 'sentence' && question.variant === 'blank'
  const supports = sentenceSupports(question, feedback)
  const orderQuestion = question.variant === 'order'
  const targetForm = target && question.audioText ? sentenceTargetForm(question.audioText, target) : undefined
  const options = (question.optionIds ?? []).map(id => {
    const word = words.find(item => item.id === id)
    return { id, word, label: word?.english ?? id }
  })
  const sentenceAnswers = question.type === 'sentence' && question.variant === 'listen' || options.some(option => option.label.length > 18)
  const shortAnswers = !sentenceAnswers && options.length >= 3 && options.every(option => option.label.length <= 10)
  const threeLetters = shortAnswers && options.length === 3 && options.every(option => /^[a-z]$/i.test(option.label))
  return <section className="lesson-question" data-question-type={question.type} data-variant={question.variant} key={question.id}>
    <h1>{spellingQuestion ? question.prompt.split('：')[0] : sentenceBlank ? '选出缺少的单词' : question.prompt}</h1>
    {audioQuestion && !hidePromptAudio && <div className="lesson-question-audio"><AudioButton onClick={onAudio} status={audioStatus} label="再听一次" primary /><AudioButton onClick={onSlowAudio} status={audioStatus} label="慢速" slow /></div>}
    {audioQuestion && question.variant !== 'listen' && ((question.attempts ?? 0) > 0 || feedback === 'retry') && target && <p className="lesson-order-clue">提示：{target.chinese}</p>}
    {imageQuestion && target && (!orderQuestion || question.sentenceScaffold !== 'audio' || !!feedback) && <WordVisual word={target} className={`lesson-question-image ${question.type === 'sentence' ? 'sentence-visual' : ''}`} />}
    {sentenceBlank && <p className="lesson-sentence-prompt">{question.prompt.split('：').slice(1).join('：')}</p>}
    {['spell', 'missing-letter', 'missing-letters'].includes(question.type) && target && <p className="lesson-spelling-hint">{question.prompt.split('：')[1]}</p>}
    {spellingQuestion && !letterOrder && !hidePromptAudio && <div className="lesson-question-audio"><AudioButton onClick={onAudio} label="听单词" /><AudioButton onClick={onSlowAudio} label="慢速" slow /></div>}
    {question.variant === 'order' ? <>
      {!letterOrder && supports.chinese && <p className="lesson-order-clue">{question.chineseClue ?? target?.chinese}</p>}
      <div className="lesson-order-audio">{supports.audio && !hidePromptAudio && <><AudioButton onClick={onAudio} label={question.type === 'textbook-order' ? '听字母' : letterOrder ? '听单词' : '听完整句子'} /><AudioButton onClick={onSlowAudio} label="慢速" slow /></>}{!feedback && <button type="button" className="lesson-order-reset" disabled={!ordered.length} onClick={() => onSelect('[]')}>重置</button>}</div>
      <div className={`lesson-order-answer ${feedback === 'correct' ? 'correct' : feedback === 'reveal' || feedback === 'retry' ? 'wrong' : ''}`} aria-label={question.type === 'textbook-order' ? '已排列的字母' : '已拼出的句子'}>
        {feedback === 'correct' ? <strong className="lesson-natural-sentence">{letterOrder ? ordered.join(question.type === 'textbook-order' ? ' ' : '') : ordered.map((chunk, index) => <span key={index}>{index > 0 && ' '}{targetForm && chunk.replace(/[.!?,]+$/, '').toLowerCase() === targetForm.toLowerCase() ? <mark className="lesson-target-highlight">{chunk}</mark> : chunk}</span>)}</strong> : ordered.length ? ordered.map((chunk, index) => <button type="button" key={`${chunk}:${index}`} disabled={!!feedback} onClick={() => onSelect(JSON.stringify(ordered.filter((_, position) => position !== index)))}>{chunk}</button>) : <span>{question.type === 'textbook-order' ? '点下面的字母，按顺序排列' : letterOrder ? '点下面的字母，拼出单词' : '点下面的词块，拼出句子'}</span>}
      </div>
      {feedback !== 'correct' && <div className="lesson-chunks" role="group" aria-label="选择词块">{(question.optionIds ?? []).map((chunk, index, chunks) => <button type="button" key={`${chunk}:${index}`} disabled={!!feedback || ordered.filter(item => item === chunk).length >= chunks.slice(0, index + 1).filter(item => item === chunk).length} onClick={() => onSelect(JSON.stringify([...ordered, chunk]))}>{chunk}</button>)}</div>}
    </> : question.type === 'full-spelling' ? <label className="lesson-typing"><input aria-label="英文单词" placeholder="输入英文单词" value={selected ?? ''} disabled={!!feedback} onChange={event => onSelect(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} className={feedback === 'correct' ? 'correct' : feedback ? 'wrong' : ''} /></label> : <div className={`lesson-answers ${visualAnswers ? 'picture-answers' : sentenceAnswers ? 'sentence-answers' : shortAnswers ? 'short-answers' : ''}${threeLetters ? ' three-letter-answers' : ''}`} role="group" aria-label="选择答案">
      {options.map(({ id: option, word: optionWord, label }, index) => {
        const state = answerState(option, selected, question.correctAnswer, feedback)
        return <button type="button" key={`${option}:${index}`} className={`lesson-answer ${state}`} aria-pressed={state === 'selected'} aria-label={visualAnswers && optionWord ? optionWord.chinese : undefined} disabled={!!feedback} onClick={() => onSelect(option)}>
          {visualAnswers && optionWord ? <WordVisual word={optionWord} /> : <span className="lesson-option-copy">{label}</span>}
          {state === 'correct' && <Check className="lesson-answer-mark" size={20} strokeWidth={3} aria-hidden="true" />}
          {state === 'wrong' && <RotateCcw className="lesson-answer-mark" size={17} strokeWidth={2.5} aria-hidden="true" />}
        </button>
      })}
    </div>}
  </section>
}
