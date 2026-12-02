import { useEffect, useState } from 'react'
import type { AppData } from '../../types/app'
import { useGameStore } from '../../store/useGameStore'
import { applyTextbookImport, previewTextbookTable, TEXTBOOK_COLUMNS } from '../../services/textbookImportService'
import { mediaLibrary, removeUnusedMedia } from '../../services/mediaLibraryService'
import { textbookPreviewSummary, textbookQuality } from '../../services/textbookQualityService'
import { downloadTextbookTemplate } from '../../services/downloadService'
import { helloTable } from '../../data/helloCourse'

type Run = (operation: (data: AppData) => AppData, success?: string) => boolean
export function TextbookTableImporter({ run, data }: { run: Run; data: AppData }) {
  const [raw, setRaw] = useState('')
  const [preview, setPreview] = useState<ReturnType<typeof previewTextbookTable>>()
  const [error, setError] = useState('')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [courseId, setCourseId] = useState('')
  const [importedUnits, setImportedUnits] = useState<string[]>([])
  const summary = preview ? textbookPreviewSummary(preview) : []
  return <section className="admin-section"><h2>教材表格导入</h2><p>第 {step} 步 / 3 · {step === 1 ? '选择教材' : step === 2 ? '粘贴与检查' : '预览并确认'}</p>
    <button onClick={() => { void downloadTextbookTemplate().catch(cause => setError(cause instanceof Error ? cause.message : '模板下载失败')) }}>下载教材录入模板</button>
    {step === 1 && <><p>请按照模板填写教材内容，一次可以导入一个单元。先预览，再确认保存。</p><label>导入去向<select aria-label="教材导入去向" value={courseId} onChange={event => setCourseId(event.target.value)}><option value="">创建新教材</option>{data.courses.map(course => <option key={course.id} value={course.id}>添加单元 · {course.title}</option>)}</select></label><div className="form-actions"><button onClick={() => { setStep(2); setError('') }}>导入新教材</button><button className="secondary" onClick={() => { setRaw(helloTable()); setCourseId(''); setStep(2); setPreview(undefined); setError('') }}>使用 Hello 示例教材</button></div></>}
    {step === 2 && <><p>复制 Excel 中的表头和已填写行，粘贴到这里。可以修改内容后重新检查。</p><pre className="example-code">{TEXTBOOK_COLUMNS.join('\t')}</pre>
    <textarea rows={7} aria-label="教材表格" value={raw} onChange={event => { setRaw(event.target.value); setPreview(undefined); setError('') }} />
    <button onClick={() => { try { const result = previewTextbookTable(raw); setPreview(result); setError(''); if (!result.issues.length && result.wordCount) setStep(3) } catch (cause) { setError(cause instanceof Error ? cause.message : '表格格式错误') } }}>预览教材表格</button><button className="secondary" onClick={() => setStep(1)}>上一步</button>
    {preview?.issues.map((issue, index) => <p className="form-error" key={index}>第 {issue.row} 行：{issue.message}</p>)}</>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {step === 3 && preview && <div className="import-preview"><p>{preview.courses.length} 个课程 · {preview.wordCount} 个单词</p>{summary.map((course, index) => <div key={index}><h3>教材名称：{course.title}</h3>{course.units.map((unit, unitIndex) => <div key={unitIndex}><p>单元：{unit.title}</p><p>单词：{unit.wordCount} 个 · 句型：{unit.patternCount} 个</p><p>图片：待补充 {unit.missingImages} 个</p>{unit.missingExamples.map(item => <p key={item.english}>{item.english} 暂无教材例句，系统建议：{item.suggestion}</p>)}{unit.complexExamples.map(english => <p className="form-error" key={english}>{english} 的例句可能过长或复杂，建议返回修改。</p>)}</div>)}</div>)}<div className="form-actions"><button onClick={() => { let ids: string[] = []; if (run(current => { const next = applyTextbookImport(current, preview, courseId || undefined); ids = next.units.filter(unit => !current.units.some(old => old.id === unit.id)).map(unit => unit.id); return next }, '教材表格已导入')) { setImportedUnits(ids); setRaw(''); setPreview(undefined); setStep(1) } }}>确认导入教材</button><button className="secondary" onClick={() => setStep(2)}>返回修改</button></div></div>}
    {importedUnits.length > 0 && <div className="import-preview"><h3>导入完成 · 教材质量检查</h3>{importedUnits.map(id => <div key={id}><strong>{data.units.find(unit => unit.id === id)?.title}</strong>{textbookQuality(data, id).map((issue, index) => <p key={index}>{issue.english}：{issue.message}</p>)}</div>)}<p>可到“教材编辑”中补充图片和例句；缺图不会阻止学习。</p></div>}
  </section>
}

export function TextbookMediaLibrary({ data }: { data: AppData }) {
  const [items, setItems] = useState<Awaited<ReturnType<typeof mediaLibrary>>>([])
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => { let active = true; mediaLibrary(data).then(result => { if (active) setItems(result) }).catch(() => { if (active) setError('图片库暂时无法读取') }); return () => { active = false } }, [data.words, refresh])
  async function remove(id: string) {
    if (!window.confirm('删除这张未使用的图片？')) return
    try { const current = useGameStore.getState().data; if (!current) return; await removeUnusedMedia(current, id); setRefresh(value => value + 1); setError('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : '删除失败') }
  }
  return <section className="admin-section"><h2>教材图片库</h2><p>在单词编辑中上传或复用图片。已被教材引用的图片不能直接删除。</p><p>{items.length} 个文件 · 未使用 {items.filter(item => !item.wordIds.length).length} 个</p>
    {items.map(item => <div className="item-row" key={item.id}><div className="item-main"><strong>{item.wordIds.map(id => data.words.find(word => word.id === id)?.english).join('、') || '未使用的素材'}</strong><small>{item.id.slice(0, 8)} · {Math.ceil(item.bytes / 1024)} KB</small></div><button disabled={!!item.wordIds.length} onClick={() => remove(item.id)}>删除</button></div>)}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>
}
