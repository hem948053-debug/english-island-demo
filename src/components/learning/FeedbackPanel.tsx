import { Check, RotateCcw } from 'lucide-react'
import type { Question, QuestionType } from '../../types/learning'
import { AudioButton } from './AudioButton'
import { retryHint } from '../../services/learningEngine/retryEngine'
import { exerciseType } from '../../services/learningEngine/questionFactory'

export function getRetryMessage(type: QuestionType, variant?: Question['variant']): string {
  return retryHint({ type, variant })
}

export function hasRetryPlayback(type: QuestionType, variant?: Question['variant'], textbookAudio = false): boolean {
  return textbookAudio || ['listen-image', 'listen-word', 'sentence-listening', 'sentence-order'].includes(exerciseType({ type, variant }))
}

export function FeedbackPanel({ feedback, questionType, questionVariant, english, chinese, sentence, onContinue, onWordAudio, onSentenceAudio, onRetryAudio, onSlowRetryAudio, textbook, answerText, textbookAudio }: {
  feedback: 'correct' | 'retry' | 'reveal'; questionType: QuestionType; english: string; chinese: string; sentence: string;
  questionVariant?: Question['variant']; onContinue: () => void; onWordAudio: () => void; onSentenceAudio: () => void;
  onRetryAudio?: () => void; onSlowRetryAudio?: () => void
  textbook?: Question['textbook']; answerText?: string; textbookAudio?: boolean
}) {
  const type = exerciseType({ type: questionType, variant: questionVariant })
  const reinforceSentence = type === 'sentence-fill' || type === 'sentence-listening' || type === 'sentence-order' || feedback === 'reveal'
  return <div className={`lesson-feedback ${feedback}`} role="status">
    <div className="lesson-feedback-title">{feedback === 'correct' ? <Check size={23} aria-hidden="true" /> : <RotateCcw size={21} aria-hidden="true" />}<strong>{feedback === 'correct' ? '答对了' : feedback === 'retry' ? '再想一想' : '正确答案'}</strong></div>
    {feedback === 'retry' ? <>
      {(!textbook || !textbookAudio) && <p className="lesson-feedback-tip">{textbook ? '再看看题目。' : getRetryMessage(questionType, questionVariant)}</p>}
      {onRetryAudio && hasRetryPlayback(questionType, questionVariant, textbookAudio) && <div className="lesson-feedback-replay">
        <AudioButton onClick={onRetryAudio} label="再听一次" compact />
        {onSlowRetryAudio && <AudioButton onClick={onSlowRetryAudio} label="慢速" slow compact />}
      </div>}
    </> : textbook ? <div className="lesson-feedback-learning">
      <div className="lesson-feedback-word"><strong>{answerText}</strong>{(textbook.answerAudioText || textbookAudio) && <AudioButton onClick={onSentenceAudio} label="听正确表达" compact />}</div>
      {textbook.explanation && <details className="lesson-feedback-detail"><summary>看解析</summary><p>{textbook.explanation}</p></details>}
    </div> : <div className="lesson-feedback-learning">
      <div className="lesson-feedback-word"><strong>{english}</strong><span>{chinese}</span><AudioButton onClick={onWordAudio} label="听单词" compact /></div>
      {sentence && reinforceSentence && <div className="lesson-feedback-sentence"><span>{sentence}</span>{feedback === 'reveal' && <AudioButton onClick={onSentenceAudio} label="听句子" compact />}</div>}
    </div>}
    <button type="button" className="lesson-continue" onClick={onContinue}>{feedback === 'retry' ? '再试一次' : '继续'}</button>
  </div>
}
