type Animal = 'cat' | 'dog' | 'bird' | 'fish' | 'rabbit'

const ink = '#354D59'
const stroke = { stroke: ink, strokeWidth: 3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

export function AnimalIllustration({ animal }: { animal: Animal }) {
  return <svg className="animal-illustration" viewBox="0 0 200 180" fill="none" aria-hidden="true">
    <ellipse cx="100" cy="155" rx="62" ry="9" fill="#D9E9DF" />
    {animal === 'cat' && <>
      <path d="M60 114C48 104 45 85 54 79c10-7 18 8 17 20" fill="#E79D72" {...stroke} />
      <path d="M64 97c-4 34 8 55 37 55 30 0 43-23 37-55" fill="#F4B98B" {...stroke} />
      <path d="M72 55 65 28 89 42c9-4 22-4 31 0l22-14-6 30c12 14 14 33 4 48-9 13-24 20-40 20-17 0-34-8-42-22-9-16-5-34 14-49Z" fill="#F6C197" {...stroke} />
      <path d="m74 52-4-15 15 9m45 6 5-15-15 9" fill="#F7A9A5" />
      <path d="M81 75c-4 6-4 11 0 16m38-16c4 6 4 11 0 16" {...stroke} />
      <path d="m94 97 6 5 6-5-6-3-6 3Z" fill="#D88484" {...stroke} />
      <path d="M100 102v7m0 0c-5 5-10 5-13 1m13-1c5 5 10 5 13 1M72 100l-17-3m18 10-18 3m73-10 17-3m-18 10 18 3" {...stroke} />
      <path d="M82 146v8m36-8v8" {...stroke} />
    </>}
    {animal === 'dog' && <>
      <path d="M64 100c-4 32 9 53 36 53s40-21 36-53" fill="#D9A875" {...stroke} />
      <path d="M61 61C42 57 39 75 50 95c7 13 17 10 20-4m69-30c19-4 22 14 11 34-7 13-17 10-20-4" fill="#AA744D" {...stroke} />
      <path d="M64 63c5-22 25-31 36-31s31 9 36 31c8 29-2 56-36 59-34-3-44-30-36-59Z" fill="#E5BA86" {...stroke} />
      <path d="M80 70c-4 5-4 11 0 15m40-15c4 5 4 11 0 15" {...stroke} />
      <ellipse cx="100" cy="99" rx="19" ry="15" fill="#F8E3C7" />
      <path d="M93 96c0-5 14-5 14 0l-7 7-7-7Z" fill="#4A5052" {...stroke} />
      <path d="M100 103v7m0 0c-5 5-10 5-14 1m14-1c5 5 10 5 14 1" {...stroke} />
      <path d="M82 149v6m36-6v6m18-37c14-5 22 0 22 10" {...stroke} />
    </>}
    {animal === 'bird' && <>
      <path d="M100 139v17m-14-2h14m0 2h14" {...stroke} />
      <path d="M60 94c0-31 17-51 42-51 29 0 46 21 43 50-2 30-20 52-45 52S60 122 60 94Z" fill="#7BC5CF" {...stroke} />
      <path d="M64 90C45 74 40 98 57 116c7 7 15 9 22 7m64-33c18-16 23 8 7 26-7 7-15 9-22 7" fill="#5EACBD" {...stroke} />
      <path d="M82 83c-3 4-3 8 0 12m37-12c3 4 3 8 0 12" {...stroke} />
      <path d="m92 104 8 10 8-10-8-4-8 4Z" fill="#F5B766" {...stroke} />
      <path d="M85 121c8 7 22 7 30 0" {...stroke} />
      <path d="M77 51 70 34l18 11m35 6 7-17-18 11" fill="#7BC5CF" {...stroke} />
    </>}
    {animal === 'fish' && <>
      <path d="m132 90 40-30v62l-40-30" fill="#65B8BC" {...stroke} />
      <path d="M28 91c20-33 55-48 89-35 19 8 30 20 36 35-6 15-17 27-36 35-34 13-69-2-89-35Z" fill="#77C9CA" {...stroke} />
      <path d="M83 55 99 29l22 27m-38 70 16 25 22-25" fill="#53AEB6" {...stroke} />
      <path d="M50 91c10-17 20-25 32-28m-32 28c10 17 20 25 32 28" {...stroke} />
      <circle cx="105" cy="83" r="4" fill={ink} />
      <path d="M113 99c5 4 11 4 16 0" {...stroke} />
      <path d="M76 84c5-5 11-5 16 0m-16 18c5 5 11 5 16 0" stroke="#A8E0D8" strokeWidth="4" strokeLinecap="round" />
      <circle cx="28" cy="50" r="6" stroke="#B8DDE1" strokeWidth="3" /><circle cx="42" cy="35" r="4" stroke="#B8DDE1" strokeWidth="3" />
    </>}
    {animal === 'rabbit' && <>
      <path d="M74 91 65 21c-1-10 13-13 17-2l18 57m26 15 9-70c1-10-13-13-17-2l-18 57" fill="#F4EEE5" {...stroke} />
      <path d="m77 79-8-56m54 56 8-56" stroke="#E5A8A8" strokeWidth="9" strokeLinecap="round" />
      <path d="M66 111c-3 29 10 44 34 44s37-15 34-44" fill="#F5F0E9" {...stroke} />
      <path d="M100 69c27 0 43 17 43 42s-17 39-43 39-43-14-43-39 16-42 43-42Z" fill="#FAF6EF" {...stroke} />
      <path d="M81 101c-3 5-3 10 0 14m38-14c3 5 3 10 0 14" {...stroke} />
      <path d="m94 123 6 5 6-5-6-3-6 3Z" fill="#E7A4AA" {...stroke} />
      <path d="M100 128v7m0 0c-4 4-8 4-11 1m11-1c4 4 8 4 11 1" {...stroke} />
      <circle cx="70" cy="124" r="7" fill="#F4D7D0" /><circle cx="130" cy="124" r="7" fill="#F4D7D0" />
    </>}
  </svg>
}
