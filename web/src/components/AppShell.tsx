import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useSession } from '../services/session'
import appIconUrl from '../../../entry/src/main/resources/base/media/startIcon.png'
import './AppShell.css'

const links = [
  ['/', '首页'], ['/identify', 'AI 识鸟'], ['/observations', '观察记录'], ['/dashboard', '数据看板'], ['/about', '关于项目'],
]

export function AppShell() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [progress, setProgress] = useState(0)
  const { session, logoutLocal } = useSession()
  const location = useLocation()
  const menuButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const existing = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')
    const favicon = existing ?? document.createElement('link')
    favicon.rel = 'icon'
    favicon.type = 'image/png'
    favicon.href = appIconUrl
    if (!existing) document.head.appendChild(favicon)
  }, [])

  useEffect(() => {
    const update = () => {
      const distance = document.documentElement.scrollHeight - window.innerHeight
      setScrolled(window.scrollY > 24)
      setProgress(distance > 0 ? Math.min(1, window.scrollY / distance) : 0)
    }
    update(); window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    const elements = [...document.querySelectorAll<HTMLElement>('[data-reveal]')]
    if (!('IntersectionObserver' in window)) { elements.forEach(element => element.classList.add('is-visible')); return }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target) }
    }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    elements.forEach(element => observer.observe(element))
    return () => observer.disconnect()
  }, [location.pathname])

  return <div className="app-shell">
    <header className={`topbar ${scrolled ? 'scrolled' : ''}`} onKeyDown={event => {
      if (event.key === 'Escape' && open && menuButton.current?.offsetWidth) {
        setOpen(false)
        menuButton.current.focus()
      }
    }}>
      <Link className="brand" to="/" aria-label="Birdfolio 首页" onClick={() => setOpen(false)}><span className="brand-mark"><img src={appIconUrl} alt=""/></span><span className="brand-copy"><span>Birdfolio <b>Cloud</b></span><small>观鸟手账 · 云端体验</small></span></Link>
      <button className="menu-button" type="button" ref={menuButton} aria-label="切换导航" aria-expanded={open} aria-controls="primary-navigation" onClick={() => setOpen(value => !value)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
      <nav id="primary-navigation" className={open ? 'nav open' : 'nav'} aria-label="主导航">
        {links.map(([path, label]) => <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)}>{label}</NavLink>)}
        <div className="session-chip" title={session ? '临时会话已连接' : '尚未进入演示会话'}>
          <span className={session ? 'status-dot online' : 'status-dot'} aria-hidden="true"/>
          {session ? <button type="button" onClick={() => {
            logoutLocal()
            if (open && menuButton.current?.offsetWidth) menuButton.current.focus()
          }}>演示账号 · 退出</button> : <span>访客演示</span>}
        </div>
      </nav>
      <span className="scroll-progress" style={{ transform: `scaleX(${progress})` }}/>
    </header>
    <main key={location.pathname} className="route-stage"><Outlet /></main>
    <footer>
      <div><span className="brand compact"><span className="brand-mark"><img src={appIconUrl} alt=""/></span>Birdfolio Cloud</span><p>让每一次与鸟类的相遇，都被认真识别与记录。</p></div>
      <nav className="footer-meta" aria-label="页脚导航">
        <Link to="/about">关于项目</Link>
        <Link to="/about#photo-privacy">照片与隐私</Link>
      </nav>
    </footer>
  </div>
}
