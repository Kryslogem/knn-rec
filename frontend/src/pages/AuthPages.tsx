import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { HOME_BY_ROLE, useAuth } from '../auth/AuthContext'
import { Wordmark } from '../components/Layout'
import { ThemeToggle } from '../theme/ThemeToggle'
import { Button, Reveal } from '../components/ui'

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/

function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />

  const isRegister = mode === 'register'
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const name = username.trim().toLowerCase()
    if (isRegister && !USERNAME_RE.test(name)) return setError('Use 3 to 32 characters: lowercase letters, digits, underscore, dot or hyphen.')
    if (isRegister && password.length < 8) return setError('Your password needs at least 8 characters.')
    setError(null)
    setBusy(true)
    try {
      const u = await (isRegister ? register : login)(name, password)
      const from = (loc.state as { from?: string } | null)?.from
      nav(isRegister ? '/onboarding' : from && from !== '/login' ? from : HOME_BY_ROLE[u.role], { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="fixed right-5 top-5 z-20">
        <ThemeToggle />
      </div>
      <Reveal className="w-full max-w-md">
        <div className="mb-10 text-center">
          <Wordmark />
          <h1 className="title-xl mt-8">
            Films that fit
            <br />
            your taste
          </h1>
          <p className="mx-auto mt-5 max-w-sm text-[16px] leading-relaxed text-muted">
            Rate what you have seen. We find viewers who rate like you and suggest what they loved.
          </p>
        </div>

        <form onSubmit={submit} className="card space-y-5 p-8" noValidate>
          <h2 className="text-[15px] font-semibold text-strong">{isRegister ? 'Create your account' : 'Sign in'}</h2>
          <label className="block">
            <span className="text-[13px] text-muted">Username</span>
            <input className="field mt-1.5" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
            {isRegister && <span className="mt-1.5 block text-[12.5px] text-muted">Use a pseudonym. No real name or email is needed.</span>}
          </label>
          <label className="block">
            <span className="text-[13px] text-muted">Password</span>
            <input className="field mt-1.5" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} required />
          </label>
          {error && (
            <p role="alert" className="rounded-lg bg-red-soft px-3 py-2 text-[13.5px] text-red-ink">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !username || !password} className="w-full !py-2.5">
            {busy ? 'Working…' : isRegister ? 'Create account' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-[13.5px] text-muted">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <Link to="/login" className="text-strong underline underline-offset-4">
                Sign in
              </Link>
            </>
          ) : (
            <>
              New here?{' '}
              <Link to="/register" className="text-strong underline underline-offset-4">
                Create an account
              </Link>
            </>
          )}
        </p>
      </Reveal>
    </div>
  )
}

export const LoginPage = () => <AuthForm mode="login" />
export const RegisterPage = () => <AuthForm mode="register" />
