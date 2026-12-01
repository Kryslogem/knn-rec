import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { get } from '../api/client'
import type { User } from '../api/types'
import { PageTitle } from '../components/Layout'
import { Button } from '../components/ui'
import { PopularGrid } from './HomePage'

const GOAL = 5

export function OnboardingPage() {
  const me = useQuery({ queryKey: ['me'], queryFn: () => get<User>('/auth/me') })
  const n = me.data?.n_ratings ?? 0
  const done = n >= GOAL
  return (
    <div className="space-y-10">
      <PageTitle title="Tell us what you like" subtitle={`Rate at least ${GOAL} films you have seen to unlock personalized recommendations. Skip anything you have not watched.`} />
      <div className="card sticky top-[4.5rem] z-10 bg-surface/95 p-5 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p>
            <span className="numeral text-[1.8rem]">{Math.min(n, GOAL)}</span>
            <span className="text-muted"> of {GOAL} rated</span>
          </p>
          <Link to="/recommendations">
            <Button disabled={!done}>{done ? 'See my recommendations' : `${GOAL - n} more to go`}</Button>
          </Link>
        </div>
        <div className="bar mt-4" role="progressbar" aria-valuenow={Math.min(n, GOAL)} aria-valuemin={0} aria-valuemax={GOAL}>
          <span style={{ width: `${Math.min(100, (n / GOAL) * 100)}%`, transition: 'width 400ms cubic-bezier(0.16, 1, 0.3, 1)' }} />
        </div>
      </div>
      <PopularGrid n={15} />
      <p className="text-[13.5px] text-muted">
        Cannot find a film you know? Search the{' '}
        <Link to="/movies" className="text-strong underline underline-offset-4">
          catalog
        </Link>{' '}
        by title.
      </p>
    </div>
  )
}
