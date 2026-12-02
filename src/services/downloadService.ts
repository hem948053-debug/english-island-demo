import { TEXTBOOK_COLUMNS } from './textbookImportService'
import { appPlatform, type FileSaveResult } from './appPlatform'
export async function downloadBlob(blob: Blob, filename: string): Promise<FileSaveResult> {
  const saver = appPlatform().saveFile
  if (saver) return saver(blob, filename)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'requested'
}
export function downloadText(text: string, filename: string, type = 'application/json') {
  return downloadBlob(new Blob([text], { type }), filename)
}

export function downloadTextbookTemplate() {
  const header = TEXTBOOK_COLUMNS.join('\t')
  const template = new Blob(['\uFEFF', header, '\n'], { type: 'text/tab-separated-values;charset=utf-8' })
  return downloadBlob(template, '英语小岛-教材录入模板.tsv')
}
