import { BookOpen, House, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'

export function BottomNav({ active }: { active: 'home' | 'wordbook' | 'profile' }) {
  return <nav className="island-bottom-nav" aria-label="主导航">
    <Link to="/" aria-current={active === 'home' ? 'page' : undefined}><House size={23} /><span>首页</span></Link>
    <Link to="/wordbook" aria-current={active === 'wordbook' ? 'page' : undefined}><BookOpen size={23} /><span>单词本</span></Link>
    <Link to="/my" aria-current={active === 'profile' ? 'page' : undefined}><UserRound size={23} /><span>我的</span></Link>
  </nav>
}
