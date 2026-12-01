import { useQuery } from '@tanstack/react-query'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { get } from '../api/client'
import type { Role } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { ThemeToggle } from '../theme/ThemeToggle'
import { Badge, Reveal } from './ui'

const NAV: Record<Role, { to: string; label: string; end?: boolean }[]> = {
  user: [
    { to: '/', label: 'Home', end: true },
    { to: '/movies', label: 'Catalog' },
    { to: '/recommendations', label: 'For you' },
    { to: '/history', label: 'My ratings' },
  ],
  admin: [
    { to: '/admin', label: 'Overview', end: true },
    { to: '/admin/users', label: 'Accounts' },
    { to: '/admin/movies', label: 'Catalog admin' },
    { to: '/movies', label: 'Browse as user' },
  ],
  data_scientist: [
    { to: '/ds', label: 'Data', end: true },
    { to: '/ds/train', label: 'Training' },
    { to: '/ds/models', label: 'Model versions' },
    { to: '/ds/evaluation', label: 'Evaluation' },
  ],
}
const ROLE_LABEL: Record<Role, string> = { user: 'User', admin: 'Admin', data_scientist: 'Data scientist' }

export function Wordmark() {
  return <span className="text-[1.35rem] font-medium leading-none tracking-[-0.01em] text-strong">KNN Rec</span>
}

function Footer() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => get<{ model_loaded: boolean; model_version: string | null }>('/health'), staleTime: 60000 })
  return (
    <footer className="mt-28 border-t border-line">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-8 text-[13px] text-muted">
        <span>Built on MovieLens 100K (collected 1997 to 1998). Intelligent Systems, HK261.</span>
        <span className="meta">{health.data?.model_version ?? (health.data ? 'No model loaded' : '')}</span>
      </div>
    </footer>
  )
}

export function Layout() {
  const { user, logout } = useAuth()
  const nav = useNavigate()
  if (!user) return null
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-2 px-6 py-3.5">
          <Wordmark />
          <nav aria-label="Main navigation" className="order-3 -mx-2 flex w-full flex-wrap gap-1 sm:order-none sm:mx-0 sm:w-auto">
            {NAV[user.role].map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) => `rounded-md px-3 py-1.5 text-[14px] transition-colors ${isActive ? 'bg-bone font-medium text-strong' : 'text-muted hover:text-strong'}`}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-[13.5px]">
            <ThemeToggle />
            <span className="hidden text-muted sm:inline">{user.username}</span>
            <Badge>{ROLE_LABEL[user.role]}</Badge>
            <button
              className="btn btn-sm"
              onClick={() => {
                logout()
                nav('/login')
              }}
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-8 pt-16">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <Reveal className="mb-14 max-w-3xl">
      <h1 className="title-xl">{title}</h1>
      {subtitle && <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-muted">{subtitle}</p>}
    </Reveal>
  )
}
