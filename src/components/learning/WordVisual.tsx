import { useEffect, useState } from 'react'
import type { Word } from '../../types/content'
import { mediaService } from '../../services/mediaService'
import { demoAnimal } from '../../services/visualService'
import { AnimalIllustration } from './AnimalIllustration'

export function WordVisual({ word, className = '', hideIfMissing = false }: { word: Word; className?: string; hideIfMissing?: boolean }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    setUrl(undefined)
    if (word.imageMediaId) {
      mediaService.get(word.imageMediaId).then(blob => {
        if (blob && active) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl) }
      }).catch(() => { if (active) setUrl(undefined) })
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [word.imageMediaId])
  const animal = demoAnimal(word)
  if (!url && !animal && hideIfMissing) return null
  return <div className={`word-visual ${className}`} role="img" aria-label={word.chinese}>
    {url ? <img src={url} alt={word.chinese} onError={() => setUrl(undefined)} /> : animal ? <AnimalIllustration animal={animal} /> : <span className="word-visual-fallback">{word.chinese}</span>}
  </div>
}
