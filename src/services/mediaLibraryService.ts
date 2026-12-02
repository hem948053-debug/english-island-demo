import type { AppData } from '../types/app'
import { mediaService } from './mediaService'

export async function mediaLibrary(data: AppData, list = mediaService.list, read = mediaService.get) {
  return Promise.all((await list()).map(async id => {
    const blob = await read(id)
    return { id, type: blob?.type ?? '', bytes: blob?.size ?? 0,
      wordIds: data.words.filter(word => word.imageMediaId === id || word.audioMediaId === id).map(word => word.id) }
  }))
}

export async function removeUnusedMedia(data: AppData, id: string, remove = mediaService.remove): Promise<void> {
  if (data.words.some(word => word.imageMediaId === id || word.audioMediaId === id)) throw new Error('这张图片仍被教材使用，请先在单词编辑中移除或更换')
  await remove(id)
}
