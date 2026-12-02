import type { Word } from '../../types/content'
import { WordVisual } from './WordVisual'
import { AudioButton } from './AudioButton'

export function WordCard({ word, sentence, sentenceChinese, showPhonetic, onWordAudio, onSentenceAudio, onSlowAudio }: {
  word: Word; sentence: string; sentenceChinese: string; showPhonetic: boolean;
  onWordAudio: () => void; onSentenceAudio: () => void; onSlowAudio: () => void
}) {
  const normalized = word.english.trim()
  const index = sentence.toLowerCase().indexOf(normalized.toLowerCase())
  const highlighted = index >= 0 && normalized ? <>{sentence.slice(0, index)}<strong>{sentence.slice(index, index + normalized.length)}</strong>{sentence.slice(index + normalized.length)}</> : sentence
  return <article className="lesson-word-card" key={word.id}>
    <WordVisual word={word} className="lesson-word-image" hideIfMissing />
    <h1>{word.english}</h1>
    {showPhonetic && word.phonetic && <p className="lesson-phonetic">{word.phonetic}</p>}
    <p className="lesson-meaning">{word.chinese}</p>
    <AudioButton onClick={onWordAudio} label="听单词" />
    <section className="lesson-sentence-card" aria-label="例句">
      <span className="lesson-sentence-heading">例句</span>
      <p className="lesson-sentence-english">{highlighted}</p>
      {sentenceChinese && <p className="lesson-sentence-chinese">{sentenceChinese}</p>}
      <div className="lesson-sentence-actions"><AudioButton onClick={onSentenceAudio} label="听句子" compact /><AudioButton onClick={onSlowAudio} label="慢速" slow compact /></div>
    </section>
    {word.textbook && <details className="lesson-word-source"><summary>教材提示 · 第 {word.textbook.page} 页</summary><p>{word.textbook.core ? word.textbook.kind === 'expression' ? '核心表达' : '核心词汇' : '非核心词汇 *'} · {word.textbook.hint}</p></details>}
  </article>
}
