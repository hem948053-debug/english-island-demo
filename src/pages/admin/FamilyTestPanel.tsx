import { useEffect, useState } from 'react'
import type { AppData, FamilyFeedback } from '../../types/app'
import { familyTestReport, familyTestWeek, saveFamilyFeedback } from '../../services/familyTestService'
import { localDate } from '../../services/dateService'
import { downloadText } from '../../services/downloadService'

const skillNames = { meaning: '图片与词义理解', listening: '听力', spelling: '拼写', sentence: '句子应用' }
export function FamilyTestPanel({ data, run }: { data: AppData; run: (operation: (data: AppData) => AppData, success?: string) => boolean }) {
  const [date, setDate] = useState(localDate())
  const [engagement, setEngagement] = useState<FamilyFeedback['engagement']>('okay')
  const [difficulty, setDifficulty] = useState<FamilyFeedback['difficulty']>('just-right')
  const [notes, setNotes] = useState('')
  const report = familyTestReport(data, date)
  const week = familyTestWeek(data, date)
  useEffect(() => { const saved = data.familyFeedback?.find(item => item.date === date); setEngagement(saved?.engagement ?? 'okay'); setDifficulty(saved?.difficulty ?? 'just-right'); setNotes(saved?.notes ?? '') }, [date, data.familyFeedback])
  const names = (ids: string[]) => ids.map(id => data.words.find(word => word.id === id)?.english).filter(Boolean).join('、')
  return <>
    <section className="admin-section"><h2>家长测试报告</h2><label>查看日期<input aria-label="测试报告日期" type="date" value={date} max={localDate()} onChange={event => { if (event.target.value) setDate(event.target.value) }} /></label>
      <p>学习 {report.sessionCount} 次 · 累计 {(report.studySeconds / 60).toFixed(1)} 分钟</p><p>新认识 {report.newWordIds.length} 词：{names(report.newWordIds) || '暂无'}</p><p>截至现在掌握 {report.masteredWordIds.length} 词</p><p>目前薄弱 {report.weakWordIds.length} 词：{names(report.weakWordIds) || '暂无'}</p>
      <h3>作答与受测证据</h3><p>原始作答 {report.answerEvidence.attempts} 次 · 有效受测 {report.answerEvidence.verifiedAttempts} 次 · 音频未验证 {report.answerEvidence.unverifiedAudioAttempts} 次 · 旧记录待核实 {report.answerEvidence.unknownEvidenceAttempts} 次</p>
      <p>有效受测不等于独立掌握，提示与重试仍按原学习规则降权。静音、播放失败或未完整播放不作为有效听力受测；旧记录缺少证据时不推定已听懂。</p>
      <h3>错误最多的词（原始记录）</h3>{report.wrongWords.length ? report.wrongWords.slice(0, 8).map(item => <div className="preview-row" key={item.wordId}><strong>{item.english}</strong><span>{item.chinese} · 原始错误 {item.errors} 次 · 有效受测错误 {item.verifiedErrors} 次</span><small>{item.skills.map(skill => skillNames[skill]).join('、')} · 音频未验证错误 {item.unverifiedAudioErrors} 次 · 待核实错误 {item.unknownEvidenceErrors} 次</small></div>) : <p>这一天没有已记录的错误。</p>}
      <h3>哪些练习比较困难</h3>{report.difficulties.map(item => <p key={item.skill}>{skillNames[item.skill]}：原始作答 {item.attempts} 次（错误 {item.errors} 次）；有效受测 {item.verifiedAttempts} 次（错误 {item.verifiedErrors} 次）；音频未验证 {item.unverifiedAudioAttempts} 次；旧记录待核实 {item.unknownEvidenceAttempts} 次</p>)}
      <div className="form-actions"><button onClick={() => { void downloadText(JSON.stringify({ report, week }, null, 2), `英语小岛-家庭测试-${date}.json`).catch(cause => window.alert(cause instanceof Error ? cause.message : '报告保存失败')) }}>导出测试报告</button></div>
    </section>
    <section className="admin-section"><h2>近 7 天学习记录</h2>{week.map(day => <div className="preview-row" key={day.date}><strong>{day.date}</strong><span>{day.sessionCount ? `${day.sessionCount} 次 · ${(day.studySeconds / 60).toFixed(1)} 分钟 · ${day.newWordIds.length} 新词` : '尚无学习记录'}</span></div>)}<p>已记录 {week.filter(day => day.sessionCount).length} / 7 天。按孩子实际使用情况填写反馈。</p></section>
    <section className="admin-section"><h2>记录妹妹的反馈</h2><form className="compact-form" onSubmit={event => { event.preventDefault(); run(current => saveFamilyFeedback(current, { date, engagement, difficulty, notes }), '家庭测试反馈已保存') }}>
      <label>学习意愿<select aria-label="学习意愿" value={engagement} onChange={event => setEngagement(event.target.value as FamilyFeedback['engagement'])}><option value="keen">愿意主动学习</option><option value="okay">提醒后愿意学习</option><option value="reluctant">不太愿意学习</option></select></label>
      <label>孩子觉得难不难<select aria-label="学习难度反馈" value={difficulty} onChange={event => setDifficulty(event.target.value as FamilyFeedback['difficulty'])}><option value="easy">比较轻松</option><option value="just-right">刚刚好</option><option value="hard">有些困难</option></select></label>
      <label>观察与建议<textarea aria-label="家庭测试备注" maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} rows={4} placeholder="例如：rabbit 拼写困难；下午更愿意学习；听力需要再慢一点。" /></label><button type="submit">保存测试反馈</button>
    </form></section>
  </>
}
