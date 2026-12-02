export function PetEgg({ progress, target, large = false }: { progress: number; target: number; large?: boolean }) {
  const cracking = progress >= target - 1
  return <svg className={`pet-egg-art ${large ? 'large' : ''} ${cracking ? 'cracking' : ''}`} viewBox="0 0 140 170" role="img" aria-label={cracking ? '有明显裂纹的宠物蛋' : '正在成长的宠物蛋'}>
    <defs><linearGradient id="eggFill" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fffefa"/><stop offset="1" stopColor="#dcb5f6"/></linearGradient></defs>
    <ellipse cx="70" cy="151" rx="48" ry="10" fill="#7abb8066"/>
    <path d="M70 12C37 12 17 55 17 99c0 40 22 60 53 60s53-20 53-60C123 55 103 12 70 12Z" fill="url(#eggFill)" stroke="#9869c7" strokeWidth="5"/>
    <path d="M32 89c13-13 21-10 29 3 5 9 18 9 24-1 10-14 22-12 38 0" fill="none" stroke="#bd84e1" strokeWidth="9" opacity=".55"/>
    <ellipse cx="45" cy="68" rx="13" ry="20" fill="#dba8ed" transform="rotate(-24 45 68)"/><ellipse cx="94" cy="111" rx="14" ry="22" fill="#c999e9" transform="rotate(20 94 111)"/>
    {cracking && <path d="M72 17 58 42 72 55 52 77 67 91 46 115 61 139" fill="none" stroke="#765191" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>}
    <path d="M32 45c4-8 8-13 12-17" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".8"/>
  </svg>
}

export function WhitePet({ large = false }: { large?: boolean }) {
  return <svg className={`white-pet-art ${large ? 'large' : ''}`} viewBox="0 0 180 170" role="img" aria-label="白色小狗小白">
    <ellipse cx="90" cy="153" rx="63" ry="11" fill="#74bd8370"/>
    <path d="M40 62C11 45 14 108 47 112M140 62c29-17 26 46-7 50" fill="#d9d4ef" stroke="#b7a7d1" strokeWidth="5"/>
    <ellipse cx="90" cy="102" rx="55" ry="49" fill="#fffefc" stroke="#c6bbdc" strokeWidth="5"/>
    <circle cx="90" cy="68" r="54" fill="#fffefa" stroke="#c6bbdc" strokeWidth="5"/>
    <path d="M42 43C12 18 9 82 44 82M138 43c30-25 33 39-2 39" fill="#d9d3ef" stroke="#b7a7d1" strokeWidth="5"/>
    <ellipse cx="66" cy="70" rx="7" ry="9" fill="#343145"/><ellipse cx="113" cy="70" rx="7" ry="9" fill="#343145"/>
    <ellipse cx="90" cy="91" rx="9" ry="6" fill="#4a4149"/><path d="M90 96q-11 15-21 2m21-2q11 15 21 2" fill="none" stroke="#715866" strokeWidth="4" strokeLinecap="round"/>
    <ellipse cx="49" cy="91" rx="12" ry="7" fill="#f5afc0" opacity=".65"/><ellipse cx="131" cy="91" rx="12" ry="7" fill="#f5afc0" opacity=".65"/>
    <ellipse cx="65" cy="142" rx="20" ry="12" fill="#fffefa" stroke="#c6bbdc" strokeWidth="4"/><ellipse cx="115" cy="142" rx="20" ry="12" fill="#fffefa" stroke="#c6bbdc" strokeWidth="4"/>
  </svg>
}
