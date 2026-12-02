import { Check, Gift, Home, LockKeyhole, Star } from 'lucide-react'
import { useEffect, useState } from 'react'

export interface MapLessonNode { id: string; label: string; status: 'completed' | 'current' | 'locked'; onClick: () => void }

export function IslandMap({ progress = 0, nodes = [] }: { progress?: number; nodes?: MapLessonNode[] }) {
  const current = Math.max(0, nodes.findIndex(node => node.status === 'current'))
  const [offset, setOffset] = useState(0)
  useEffect(() => { setOffset(nodes.length <= 4 ? 0 : Math.max(0, current - 1)) }, [current, nodes.length])
  const visible = nodes.slice(offset, offset + 4)
  return <div className="island-map" role="group" aria-label="小岛课程路径">
    <svg viewBox="0 0 350 300" fill="none" aria-hidden="true">
      <defs><linearGradient id="sea" x1="0" x2="0" y1="0" y2="300"><stop stopColor="#B6EDF3"/><stop offset="1" stopColor="#58BFD5"/></linearGradient><linearGradient id="land" x1="50" x2="260" y1="40" y2="240"><stop stopColor="#C4E7A6"/><stop offset="1" stopColor="#79C594"/></linearGradient></defs>
      <rect width="350" height="300" rx="29" fill="url(#sea)" />
      <path d="M38 201c-5-58 29-119 89-137 53-16 131-17 173 31 41 46 24 115-23 145-58 37-170 30-219 3-11-6-17-19-20-42Z" fill="#EED99C" />
      <path d="M45 184c-2-55 32-103 83-120 53-17 126-12 163 32 34 41 21 101-25 128-55 32-158 27-202 1-13-7-18-20-19-41Z" fill="url(#land)" />
      <path d="M94 215c29-2 41-42 76-40 39 3 36-39 68-48 25-7 28-35 27-48" stroke="#E9DDB3" strokeWidth="18" strokeLinecap="round" strokeDasharray="1 0" />
      <path d="M94 215c29-2 41-42 76-40 39 3 36-39 68-48 25-7 28-35 27-48" stroke="#B79770" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 11" />
      <path d="M57 124c-6-26-11-44 1-55m1 55c7-22 17-36 32-42m-32 42c-20-16-35-16-46-9" stroke="#4E9470" strokeWidth="12" strokeLinecap="round" />
      <path d="M289 178c1-22 8-37 19-43m-19 43c-8-20-18-29-32-31m32 31c16-14 31-16 40-13" stroke="#4E9470" strokeWidth="12" strokeLinecap="round" />
      <path d="M28 260c43 12 79 10 113 2m103 0c36 8 63 7 89-4" stroke="#DEF7F1" strokeWidth="5" strokeLinecap="round" opacity=".7" />
    </svg>
    <div className="island-map-house"><Home size={23} strokeWidth={2.6} /></div>
    {visible.map((node, index) => <button className={`island-lesson-node ${node.status}`} key={node.id} style={{ left: `${24 + index * 16}%`, top: `${68 - index * 15}%` }} onClick={node.onClick} disabled={node.status === 'locked'} aria-label={node.label} title={node.label}>{node.status === 'locked' ? <LockKeyhole size={19} /> : node.status === 'completed' ? <Check size={20} /> : <Star size={20} />}<span>{node.label}</span></button>)}
    <div className="island-map-chest"><Gift size={29} strokeWidth={2.5} /></div>
    <div className="island-map-child" style={{ left: `${Math.min(74, 22 + progress * 13)}%`, bottom: `${Math.min(58, 22 + progress * 9)}%` }}><span className="island-map-face" /><span className="island-map-body" /></div>
    {nodes.length > 4 && <div className="island-map-pages"><button aria-label="前面的小站" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 4))}>‹</button><button aria-label="后面的小站" disabled={offset + 4 >= nodes.length} onClick={() => setOffset(Math.min(nodes.length - 4, offset + 4))}>›</button></div>}
  </div>
}
