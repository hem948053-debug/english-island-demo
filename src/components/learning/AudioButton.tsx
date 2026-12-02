import { Turtle, Volume2 } from 'lucide-react'
import type { AudioEvidence } from '../../types/learning'

export function AudioButton({ onClick, label, slow = false, compact = false, primary = false, status }: { onClick: () => void; label: string; slow?: boolean; compact?: boolean; primary?: boolean; status?: AudioEvidence['status'] }) {
  return <button type="button" data-playback-status={status} aria-busy={status === 'attempted' || status === 'started'} className={`lesson-audio-button ${compact ? 'compact' : ''} ${primary ? 'primary' : ''} ${slow ? 'slow' : ''}`} onClick={onClick} aria-label={label}>
    {slow ? <Turtle size={compact ? 19 : 23} /> : <Volume2 size={compact ? 19 : 23} />}<span>{label}</span>
  </button>
}
