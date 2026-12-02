import type { AppData } from '../types/app'
import { demoAnimal } from './visualService'
import { mediaService } from './mediaService'
import { beginSession } from './sessionService'
import type { SessionRequest } from './learningEngine/sessionPlanner'
import { planSession } from './learningEngine/sessionPlanner'

async function mediaWithinDeadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([operation, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('图片读取超时')), 6000) })]) }
  finally { clearTimeout(timer) }
}

async function decodableImage(blob: Blob): Promise<boolean> {
  if (!blob.type.startsWith('image/')) return false
  if (typeof createImageBitmap === 'function') {
    try { const image = await createImageBitmap(blob); image.close(); return true }
    catch { /* Some browsers cannot decode SVG through createImageBitmap. Try the image element. */ }
  }
  try {
    const url = URL.createObjectURL(blob)
    try { const image = new Image(); image.src = url; await image.decode(); return true }
    finally { URL.revokeObjectURL(url) }
  } catch { return false }
}

/** Verify actual media before creating a new plan. Original textbook references are never changed. */
export async function beginVerifiedSession(data: AppData, date: string, request: SessionRequest = {},
  readMedia = mediaService.get, decode = decodableImage): Promise<AppData> {
  if (data.activeSession) return data
  const plan = planSession(data, date, request)
  if (!plan) return data
  const scope = new Set(data.units.filter(unit => unit.courseId === plan.courseId && unit.status === 'ready').map(unit => unit.id))
  const mediaIds = [...new Set(data.words.flatMap(word => scope.has(word.unitId) && word.imageMediaId ? [word.imageMediaId] : []))]
  const results = await Promise.all(mediaIds.map(async id => {
    try { const available = await mediaWithinDeadline((async () => { const blob = await readMedia(id); return !!blob && await decode(blob) })()); return [id, available] as const }
    catch { return [id, false] as const }
  }))
  const mediaAvailable = new Map(results)
  const unavailable = data.words.filter(word => word.imageMediaId && !mediaAvailable.get(word.imageMediaId) && !demoAnimal(word)).map(word => word.id)
  return beginSession(data, date, request, unavailable)
}
